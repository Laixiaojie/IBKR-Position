<script setup>
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { formatNumber, formatPercent, numeric, signed } from "../format.js";
import { ChartPie, ChevronLeft, ChevronRight } from "../icons.js";
import { usePrivacy } from "../usePrivacy.js";
import { useCurrency } from "../useCurrency.js";

const { numbersHidden, displayNumber } = usePrivacy();
const { formatMoney } = useCurrency();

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
      returnRate: profit !== null && cost ? profit / Math.abs(cost) : null,
      tone: !profit ? 'neutral' : profit > 0 ? 'up' : 'down'
    };
  }).sort((a, b) => b.value - a.value);
  items.push({ symbol: 'USD', isCash: true, value: Number(usd?.netCashBalanceSLB) || 0, tone: 'cash-position' });
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return items.map(item => {
    const weight = total > 0 ? item.value / total : 0;
    return { ...item, allocation: formatPercent(weight), fill: `${Math.max(0, Math.min(1, weight)) * 100}%` };
  });
});
const track = ref(null);
const touching = ref(false);
const hovering = ref(false);
const looping = ref(positions.value.length > 2);
const cards = computed(() => looping.value ? [...positions.value, ...positions.value] : positions.value);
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
    <div v-if="looping" class="controls" @pointerenter="hovering = true" @pointerleave="hovering = false">
      <button type="button" class="icon-button" :aria-label="t('previousPosition')" :title="t('previousPosition')" @click="moveCard(-1)"><ChevronLeft aria-hidden="true" /></button>
      <button type="button" class="icon-button" :aria-label="t('nextPosition')" :title="t('nextPosition')" @click="moveCard(1)"><ChevronRight aria-hidden="true" /></button>
    </div>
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
      :style="{ '--weight': holding.fill }"
      :aria-hidden="index >= positions.length ? true : undefined"
      role="group"
      :aria-roledescription="t('slide')"
      :aria-label="numbersHidden ? holding.symbol : `${index % positions.length + 1} / ${positions.length} · ${holding.symbol}`"
    >
      <div class="allocation-fill" aria-hidden="true"></div>
      <div class="allocation-ticks" aria-hidden="true"></div>
      <div class="holding-content">
        <h3 class="stock-symbol" :class="{ 'long-symbol': holding.symbol.length > 4 }">{{ holding.symbol }}</h3>
        <div v-if="holding.isCash" class="stock-price">{{ t('cash') }}</div>
        <div v-else class="holding-quantity">{{ displayNumber(formatNumber(holding.quantity)) }} {{ t('shares') }}</div>
      </div>
      <div class="holding-totals">
        <div v-if="!holding.isCash" class="holding-change" :aria-label="t('pnlPercent')">{{ displayNumber(signed(holding.returnRate, formatPercent)) }}</div>
        <div class="holding-value" :aria-label="holding.isCash ? t('cash') : t('pnl')">{{ displayNumber(holding.isCash ? formatMoney(holding.value) : signed(holding.profit, formatMoney)) }}</div>
      </div>
      <span class="allocation-label" :aria-label="`${t('allocation')} ${displayNumber(holding.allocation)}`">{{ displayNumber(holding.allocation) }}</span>
    </article>
  </section>
</template>

<style scoped>
.controls { display: flex; margin-right: -12px; }
.position-carousel {
  --slots: 5;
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
  --ink: var(--text);
  --change: var(--ink);
  --paper: var(--panel);
  --scale-inset: 7px;
  --label-bottom: clamp(0px, var(--weight), calc(100% - 21px));
  position: relative;
  flex: 1 0 calc((100% + 12px) / var(--slots) - 12px);
  min-width: 0;
  min-height: 194px;
  overflow: hidden;
  isolation: isolate;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 18px;
  background: var(--paper);
  color: var(--ink);
  border-radius: 16px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--change) 16%, transparent);
}
.up { --change: var(--gain); --paper: var(--holding-gain-surface); }
.down { --change: var(--loss); --paper: var(--holding-loss-surface); }
.cash-position { --ink: var(--gold-ink); --paper: var(--gold-surface); }
.cash-position::before {
  content: '';
  position: absolute;
  inset: 4px;
  border: 1px solid color-mix(in srgb, var(--ink) 18%, transparent);
  border-radius: 12px;
  background: repeating-linear-gradient(0deg, #fff8d711 0 1px, transparent 1px 3px);
  z-index: -2;
}
.allocation-ticks {
  position: absolute;
  inset: 0 var(--scale-inset) 0 auto;
  width: 7px;
  background: repeating-linear-gradient(to top, transparent 0 9px, currentColor 9px 10px);
  opacity: .3;
  mask-image: linear-gradient(to top, #000 calc(var(--label-bottom) - 2px), transparent calc(var(--label-bottom) - 2px), transparent calc(var(--label-bottom) + 22px), #000 calc(var(--label-bottom) + 22px));
  z-index: -1;
}
.allocation-fill {
  position: absolute;
  inset: auto 0 0;
  height: var(--weight);
  background: color-mix(in srgb, var(--change) 9%, transparent);
  mask-image: linear-gradient(to right, #0006, #000 82%);
  z-index: -1;
}
.allocation-fill::before {
  content: '';
  display: block;
  height: 1px;
  background: linear-gradient(to right, transparent 60%, var(--change));
  opacity: .32;
}
.allocation-label {
  position: absolute;
  bottom: var(--label-bottom);
  right: var(--scale-inset);
  font: 600 12px/20px var(--data-font);
}
.holding-content, .holding-totals {
  padding: 18px 52px 0 17px;
  overflow-wrap: anywhere;
}
.stock-symbol { font: 700 26px/1.15 var(--title-font); }
.stock-symbol.long-symbol { font-size: 21px; }
.stock-price, .holding-quantity { margin-top: 6px; font-size: 13px; opacity: .8; }
.holding-totals { padding-block: 0 18px; color: var(--change); font: 600 20px/1.3 var(--data-font); }
.holding-change { margin-bottom: 4px; font-size: 14px; }
@container (max-width: 192px) {
  .holding-content, .holding-totals { padding-inline: 13px 42px; }
  .stock-symbol { font-size: 21px; }
  .stock-symbol.long-symbol { font-size: 17px; }
  .stock-price, .holding-quantity { font-size: 12px; }
  .holding-value { font-size: 16px; }
  .holding-change { font-size: 13px; }
  .allocation-label { font-size: 10px; }
}
@container (max-width: 148px) {
  .holding-content, .holding-totals { padding-inline: 10px 39px; }
  .stock-symbol { font-size: 18px; }
  .stock-symbol.long-symbol { font-size: 15px; }
  .holding-value { font-size: 13px; }
}
@media (min-width: 921px) and (max-height: 800px) { .holding { min-height: 164px; } }
@media (max-width: 1020px) { .position-carousel { --slots: 4; } }
@media (max-width: 820px) { .position-carousel { --slots: 3.5; } }
@media (max-width: 650px) { .position-carousel { --slots: 3; } }
@media (max-width: 540px) {
  .position-carousel { --slots: 2.5; }
  .holding { min-height: 183px; }
}
@media (max-width: 374px) { .position-carousel { --slots: 2.15; } }
</style>
