<script setup>
import AllocationPeak from "./AllocationPeak.vue";
import AllocationRuler from "./AllocationRuler.vue";
import AllocationLevel from "./AllocationLevel.vue";
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { formatNumber, formatPercent, numeric, signed } from "../format.js";
import { Activity, ChartPie, Grip, Ruler } from "../icons.js";
import { usePrivacy } from "../usePrivacy.js";
import { useCurrency } from "../useCurrency.js";

const { numbersHidden, displayNumber } = usePrivacy();
const { formatMoney } = useCurrency();

const gaugeKey = 'totalview.allocationStyle';
const gauges = [
  { id: 'peak', name: 'allocationPeak', icon: Activity, component: AllocationPeak },
  { id: 'ruler', name: 'allocationRuler', icon: Ruler, component: AllocationRuler },
  { id: 'level', name: 'allocationLevel', icon: Grip, component: AllocationLevel }
];
const gauge = shallowRef(gauges[0]);
try {
  const saved = localStorage.getItem(gaugeKey);
  gauge.value = gauges.find(option => option.id === saved) ?? gauges[0];
} catch {}

const nextGauge = computed(() => gauges[(gauges.indexOf(gauge.value) + 1) % gauges.length]);
const gaugeTitle = computed(() => `${t('allocationStyle')}：${t(gauge.value.name)} → ${t(nextGauge.value.name)}`);

function cycleGauge() {
  gauge.value = nextGauge.value;
  try { localStorage.setItem(gaugeKey, gauge.value.id); } catch {}
}

const props = defineProps({
  holdings: { type: Array, default: () => [] },
  cashBalances: { type: Array, default: () => [] }
});
const positions = computed(() => {
  const usd = props.cashBalances.find(cash => cash.currencyPrimary === "USD");
  const items = props.holdings.map(holding => {
    const value = numeric(holding.positionValue);
    const cost = numeric(holding.costBasisMoney);
    const profit = numeric(holding.fifoPnlUnrealized) ?? (value !== null && cost !== null ? value - cost : null);
    return {
      symbol: holding.symbol, quantity: holding.quantity, value: value ?? 0, profit,
      costBasisPrice: holding.costBasisPrice, markPrice: holding.markPrice,
      returnRate: profit !== null && cost ? profit / Math.abs(cost) : null,
      tone: !profit ? 'neutral' : profit > 0 ? 'up' : 'down'
    };
  }).sort((a, b) => b.value - a.value);
  items.push({ symbol: 'USD', isCash: true, value: Number(usd?.netCashBalanceSLB) || 0, tone: 'cash-position' });
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return items.map(item => ({ ...item, weight: total > 0 ? item.value / total : 0 }));
});
const track = ref(null);
const touching = ref(false);
const hovering = ref(false);
const looping = ref(positions.value.length > 2);
const cards = computed(() => {
  const items = positions.value.map(holding => ({
    ...holding,
    allocation: displayNumber(formatPercent(holding.weight)),
    gaugeFill: Math.min(1, Math.max(0, holding.weight))
  }));
  return looping.value ? [...items, ...items] : items;
});
let frame;
let lastTime;
let offset = 0;
let observer;
let resizeObserver;
let visible = false;
let motion;
let dragPointer = null;
let dragStartX = 0;
let dragStartScroll = 0;
let dragX = 0;
let cycle = 0;
let stride = 0;
let pendingScroll = null;
let touchCount = 0;
let touchId = null;
let touchStartY = 0;
let touchAxis = null;

// Measure only when layout/data changes, never in the pointermove/frame path.
function measureTrack() {
  const element = track.value;
  if (!element) return;
  const [first, second] = element.children;
  const rect = first.getBoundingClientRect();
  stride = second ? second.getBoundingClientRect().left - rect.left : 0;
  const width = (positions.value.length - 1) * stride + rect.width;
  looping.value = width > element.clientWidth + 1;
  cycle = looping.value ? positions.value.length * stride : 0;
  offset = loopOffset(pendingScroll ?? offset);
  pendingScroll = offset;
  if (!frame) frame = requestAnimationFrame(animate);
  if (dragPointer !== null || touchId !== null) {
    dragStartX = dragX;
    dragStartScroll = offset;
  }
}

function loopOffset(value) {
  return cycle > 0 ? ((value % cycle) + cycle) % cycle : 0;
}

function moveCard(direction) {
  pendingScroll = loopOffset((pendingScroll ?? offset) + stride * direction);
}

function animate(time) {
  const elapsed = lastTime ? Math.min(time - lastTime, 50) : 0;
  lastTime = time;
  const element = track.value;
  if (element && pendingScroll !== null) {
    offset = pendingScroll;
    pendingScroll = null;
    element.scrollLeft = offset;
  } else if (element && looping.value && !touching.value && !hovering.value && visible &&
      !motion.matches && !document.hidden && !document.querySelector('dialog[open]') &&
      !element.matches(":focus-visible")) {
    offset = loopOffset(offset + elapsed * 0.018);
    element.scrollLeft = offset;
  }
  frame = looping.value ? requestAnimationFrame(animate) : null;
}

watch(positions, () => {
  resetInteraction();
  offset = 0;
  pendingScroll = 0;
  measureTrack();
}, { flush: 'post' });
onMounted(() => {
  motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  resizeObserver = new ResizeObserver(measureTrack);
  observer.observe(track.value);
  resizeObserver.observe(track.value);
  resizeObserver.observe(track.value.firstElementChild);
  measureTrack();
  window.addEventListener("pointerup", releaseTouch);
  window.addEventListener("pointercancel", releaseTouch);
  window.addEventListener("touchend", updateTouches, { passive: true });
  window.addEventListener("touchcancel", updateTouches, { passive: true });
  window.addEventListener("blur", resetInteraction);
  document.addEventListener("visibilitychange", visibilityChanged);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  observer.disconnect();
  resizeObserver.disconnect();
  window.removeEventListener("pointerup", releaseTouch);
  window.removeEventListener("pointercancel", releaseTouch);
  window.removeEventListener("touchend", updateTouches);
  window.removeEventListener("touchcancel", updateTouches);
  window.removeEventListener("blur", resetInteraction);
  document.removeEventListener("visibilitychange", visibilityChanged);
  resetInteraction();
});
function startDrag(event) {
  // Touch has its own lifecycle below. Mixing both event streams can cancel
  // or duplicate a finger drag when the browser takes over pointer delivery.
  if (!looping.value || event.pointerType === "touch" || touchCount > 0 || !event.isPrimary || event.button !== 0) return;
  dragPointer = event.pointerId;
  dragStartX = dragX = event.clientX;
  dragStartScroll = pendingScroll ?? track.value.scrollLeft;
  touching.value = true;
  track.value.setPointerCapture(event.pointerId);
}

function drag(event) {
  if (event.pointerId !== dragPointer) return;
  dragX = event.clientX;
  // Coalesce high-frequency input into one write per animation frame. Wrap
  // before writing so dragging right across zero never hits the scroll clamp.
  pendingScroll = loopOffset(dragStartScroll + dragStartX - dragX);
}

function releaseTouch(event) {
  if (event && event.pointerId !== dragPointer) return;
  const element = track.value;
  const pointer = dragPointer;
  dragPointer = null;
  if (event && event.type !== "pointerup") pendingScroll = null;
  if (element && pointer !== null && element.hasPointerCapture(pointer)) {
    element.releasePointerCapture(pointer);
  }
  touching.value = touchCount > 0;
  lastTime = undefined;
}

function updateTouches(event) {
  if (!looping.value && !touchCount) return;
  if (event.type !== "touchstart" && touchCount === 0) return;
  const previousCount = touchCount;
  touchCount = event.touches.length;
  if (event.type === "touchstart" && previousCount === 0 && touchCount === 1) {
    releaseTouch();
    const touch = event.touches[0];
    touchId = touch.identifier;
    touchStartY = touch.clientY;
    touchAxis = null;
    dragStartX = dragX = touch.clientX;
    dragStartScroll = pendingScroll ?? track.value.scrollLeft;
  } else if (touchCount !== 1 || event.type === "touchcancel") {
    touchId = null;
    touchAxis = null;
    if (touchCount > 1 || event.type === "touchcancel") pendingScroll = null;
  }
  touching.value = touchCount > 0 || dragPointer !== null;
  lastTime = undefined;
}

function moveTouch(event) {
  if (touchId === null || event.touches.length !== 1) return;
  const touch = event.touches[0];
  if (touch.identifier !== touchId) return;
  const dx = touch.clientX - dragStartX;
  const dy = touch.clientY - touchStartY;
  if (touchAxis === null) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
    touchAxis = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
  }
  if (touchAxis !== "horizontal") return;
  // Only horizontal movement is consumed. Vertical scrolling and pinch zoom
  // stay native. This element's touchmove listener must NOT be passive.
  if (!event.cancelable) {
    touchId = null;
    pendingScroll = null;
    return;
  }
  event.preventDefault();
  dragX = touch.clientX;
  pendingScroll = loopOffset(dragStartScroll - dx);
}

function resetInteraction() {
  touchCount = 0;
  touchId = null;
  touchAxis = null;
  pendingScroll = null;
  releaseTouch();
  hovering.value = false;
}

function visibilityChanged() {
  if (document.hidden) resetInteraction();
}

function trackScroll() {
  // Allow native keyboard/wheel scrolling without feeding rounded scrollLeft
  // values back into an active drag or the fractional autoplay accumulator.
  if (dragPointer !== null || touchId !== null || pendingScroll !== null) return;
  const actual = track.value.scrollLeft;
  if (Math.abs(actual - offset) > 1) offset = actual;
}

</script>

<template>
  <div class="section-head">
    <h2><ChartPie aria-hidden="true" />{{ t('holdings') }}<span v-if="!numbersHidden" class="count">{{ positions.length }}</span></h2>
    <button type="button" class="icon-button" :aria-label="gaugeTitle" :title="gaugeTitle" @click="cycleGauge">
      <component :is="gauge.icon" aria-hidden="true" />
    </button>
  </div>

  <section ref="track" class="position-carousel" :aria-label="t('carousel')"
    :aria-roledescription="t('carousel')" :tabindex="looping ? 0 : undefined"
    @keydown.left.prevent="moveCard(-1)" @keydown.right.prevent="moveCard(1)"
    @pointerenter="hovering = $event.pointerType === 'mouse'"
    @pointerleave="hovering = false"
    :class="{ dragging: touching, looping }"
    @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="releaseTouch"
    @touchstart.passive="updateTouches" @touchmove="moveTouch"
    @scroll.passive="trackScroll">
    <article
      v-for="(holding, index) in cards"
      :key="index"
      class="holding"
      :class="holding.tone"
      :aria-hidden="index >= positions.length ? true : undefined"
      role="group"
      :aria-roledescription="t('slide')"
      :aria-label="numbersHidden ? holding.symbol : `${index % positions.length + 1} / ${positions.length} · ${holding.symbol}`"
    >
      <div class="holding-content">
        <h3 class="stock-symbol" :class="{ 'long-symbol': holding.symbol.length > 4 }">{{ holding.symbol }}</h3>
        <span v-if="!holding.isCash" class="holding-quantity">× {{ displayNumber(formatNumber(holding.quantity)) }}</span>
      </div>
      <div class="holding-totals">
        <div class="holding-label">{{ t(holding.isCash ? 'cash' : 'positionPnl') }}</div>
        <div class="holding-value">{{ displayNumber(holding.isCash ? formatMoney(holding.value) : signed(holding.profit, formatMoney)) }}</div>
        <div v-if="!holding.isCash" class="holding-change" :aria-label="t('pnlPercent')">{{ displayNumber(signed(holding.returnRate, formatPercent)) }}</div>
      </div>
      <div v-if="!holding.isCash" class="holding-prices">
        <span>{{ t('costPrice') }} {{ displayNumber(formatMoney(holding.costBasisPrice)) }}</span>
        <span>{{ t('closePrice') }} {{ displayNumber(formatMoney(holding.markPrice)) }}</span>
      </div>
      <svg class="allocation-gauge" viewBox="0 0 48 173" preserveAspectRatio="none" role="img"
        :aria-label="`${t('allocation')} ${holding.allocation}`">
        <component :is="gauge.component" :weight="holding.gaugeFill" :label="holding.allocation" />
      </svg>
    </article>
  </section>
</template>

<style scoped>
.allocation-gauge {
  position: absolute;
  inset: 0 0 0 auto;
  width: 48px;
  height: 100%;
  pointer-events: none;
  color: var(--change);
  fill: currentColor;
  text-anchor: middle;
  font: 600 12.5px/1 var(--data-font);
}
.position-carousel {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  touch-action: pan-y pinch-zoom;
  -webkit-user-select: none;
  user-select: none;
}
.position-carousel.looping { cursor: grab; }
.position-carousel.looping.dragging { cursor: grabbing; }
.position-carousel::-webkit-scrollbar { display: none; }
.holding {
  --change: var(--text);
  --paper: var(--panel);
  position: relative;
  flex: 0 0 clamp(198px, calc((100% - 48px) / 5), 212px);
  min-width: 0;
  min-height: 173px;
  padding: 15px 48px 15px 15px;
  overflow: hidden;
  overflow-wrap: anywhere;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  background: var(--paper);
  color: var(--text);
  font-variant-numeric: tabular-nums;
  border-radius: 14px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 9%, transparent);
}
.up { --change: var(--gain); }
.down { --change: var(--loss); }
.cash-position { --change: var(--gold-ink); --paper: var(--gold-surface); color: var(--gold-ink); }
.cash-position .holding-totals { margin-block: auto; }
.holding-content, .holding-prices {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 3px 6px;
}
.holding-content { min-height: 22px; justify-content: flex-start; }
.holding-quantity { position: relative; top: 2px; }
.stock-symbol { font: 700 19px/1.15 Consolas, ui-monospace, monospace; }
.stock-symbol.long-symbol { font-size: 16px; }
.holding-quantity, .holding-label, .holding-prices { font-size: 11px; line-height: 1.35; opacity: .76; }
.holding-totals { display: grid; gap: 3px; }
.holding-value { font: 600 22px/1.2 var(--data-font); }
.holding-change { font: 600 14px/1.2 var(--data-font); color: var(--change); }
.holding-prices { font-family: var(--data-font); min-height: 33px; align-content: end; }
</style>
