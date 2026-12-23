<script setup>
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { formatNumber, formatPercent, numeric, signed } from "../format.js";
import { ChartPie } from "../icons.js";
import { usePrivacy } from "../usePrivacy.js";
import { useCurrency } from "../useCurrency.js";

const { numbersHidden, displayNumber } = usePrivacy();
const { formatMoney } = useCurrency();

const props = defineProps({
  holdings: { type: Array, default: () => [] },
  cashBalances: { type: Array, default: () => [] }
});
// Five rows per glyph, with one blank column between characters.
const glyphs = {
  0: '111/101/101/101/111', 1: '010/110/010/010/111',
  2: '111/001/111/100/111', 3: '111/001/111/001/111',
  4: '101/101/111/001/001', 5: '111/100/111/001/111',
  6: '111/100/111/101/111', 7: '111/001/010/010/010',
  8: '111/101/111/101/111', 9: '111/101/111/001/111',
  '.': '0/0/0/0/1', '%': '10001/00010/00100/01000/10001', '-': '000/000/111/000/000'
};

function dotLabel(text) {
  let path = '', offset = 0;
  for (const char of text) {
    if (!glyphs[char]) return null;
    const rows = glyphs[char].split('/');
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '1') path += `M${offset + x + .5} ${y + .5}h.001`;
      }
    });
    offset += rows[0].length + 1;
  }
  return { path, viewBox: `0 0 ${offset - 1} 5` };
}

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
  return items.map(item => {
    const weight = total > 0 ? item.value / total : 0;
    const allocation = formatPercent(weight);
    return { ...item, allocation, dots: dotLabel(allocation), fill: `${Math.max(0, Math.min(1, weight)) * 100}%` };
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
      <div class="allocation-ticks" aria-hidden="true"></div>
      <div class="holding-content">
        <h3 class="stock-symbol" :class="{ 'long-symbol': holding.symbol.length > 4 }">{{ holding.symbol }}</h3>
        <div v-if="holding.isCash" class="stock-price">{{ t('cash') }}</div>
        <span v-else class="holding-quantity">{{ displayNumber(formatNumber(holding.quantity)) }}</span>
      </div>
      <div v-if="!holding.isCash" class="holding-prices">
        <span>{{ t('costPrice') }}</span><span>{{ displayNumber(formatMoney(holding.costBasisPrice)) }}</span>
        <span>{{ t('closePrice') }}</span><strong>{{ displayNumber(formatMoney(holding.markPrice)) }}</strong>
      </div>
      <div class="holding-totals">
        <div v-if="!holding.isCash" class="holding-change" :aria-label="t('pnlPercent')">{{ displayNumber(signed(holding.returnRate, formatPercent)) }}</div>
        <div class="holding-value" :aria-label="holding.isCash ? t('cash') : t('pnl')">{{ displayNumber(holding.isCash ? formatMoney(holding.value) : signed(holding.profit, formatMoney)) }}</div>
      </div>
      <span class="allocation-label" role="img" :aria-label="`${t('allocation')} ${displayNumber(holding.allocation)}`">
        <svg v-if="!numbersHidden && holding.dots" :viewBox="holding.dots.viewBox" aria-hidden="true">
          <path :d="holding.dots.path" stroke="currentColor" stroke-width=".83" stroke-linecap="round" />
        </svg>
        <template v-else>{{ displayNumber(holding.allocation) }}</template>
      </span>
    </article>
  </section>
</template>

<style scoped>
.position-carousel {
  --slots: 7;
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
  --scale-inset: 4px;
  --peak: clamp(14px, calc(100% - var(--weight)), calc(100% - 14px));
  position: relative;
  flex: 0 0 clamp(128px, calc((100% + 12px) / var(--slots) - 12px), 156px);
  min-width: 0;
  aspect-ratio: 0.618 / 0.85;
  overflow: hidden;
  isolation: isolate;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  background: var(--paper);
  color: var(--ink);
  border-radius: 14px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--change) 16%, transparent);
}
.up { --change: var(--gain); --paper: var(--holding-gain-surface); }
.down { --change: var(--loss); --paper: var(--holding-loss-surface); }
.cash-position { --ink: var(--gold-ink); --paper: var(--gold-surface); }
.allocation-ticks {
  position: absolute;
  inset: 0 0 0 auto;
  width: 34px;
  color: var(--change);
  opacity: .54;
  z-index: -1;
}
/* Each arc spans the space between the percentage and its own card edge. */
.allocation-ticks::before, .allocation-ticks::after {
  content: '';
  position: absolute;
  inset: 0 0 calc(100% - var(--peak) + 10px);
  background: radial-gradient(circle at 3px 2px, currentColor .85px, transparent 1.25px) right bottom / 4px 4px;
  mask-image: radial-gradient(ellipse 32px 100% at left top, transparent 92%, #000 102%);
}
.allocation-ticks::after {
  inset: calc(var(--peak) + 10px) 0 0;
  transform: scaleY(-1);
}
.allocation-label {
  position: absolute;
  top: var(--peak);
  right: var(--scale-inset);
  transform: translateY(-50%);
  font: 600 11px/1 var(--data-font);
}
.allocation-label svg { display: block; height: 10px; max-width: 40px; }
@media (max-resolution: 1.5dppx) {
  .allocation-label path { stroke-width: 1; }
}
.holding-content, .holding-totals {
  padding: 14px 50px 0 15px;
  overflow-wrap: anywhere;
}
.stock-symbol { font: 700 22px/1.15 var(--title-font); }
.stock-symbol.long-symbol { font-size: 19px; }
.stock-price { margin-top: 4px; font-size: 12px; opacity: .75; }
.holding:not(.cash-position) .holding-content {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 5px;
  padding-right: 22px;
}
.holding-quantity { font: 500 10px/1.3 var(--data-font); opacity: .72; }
.holding-prices {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 5px 4px;
  margin: 0 44px 0 13px;
  font: 500 12px/1.25 var(--data-font);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.holding-prices span { opacity: .72; }
.holding-prices :nth-child(even) { text-align: right; }
.holding-totals { padding-block: 0 14px; color: var(--change); font: 700 20px/1.2 var(--data-font); font-variant-numeric: tabular-nums; }
.holding-change { margin-bottom: 3px; font-size: 13px; font-weight: 600; }
.holding-value { font-size: clamp(13px, calc((100cqi - 65px) / 7.5), 20px); }
@container (max-width: 192px) {
  .holding-content, .holding-totals { padding-inline: 13px 42px; }
  .stock-symbol { font-size: 21px; }
  .stock-symbol.long-symbol { font-size: 17px; }
  .holding-value { font-size: clamp(12px, calc((100cqi - 55px) / 7.5), 17px); }
}
@container (max-width: 148px) {
  .holding-prices { margin-left: 10px; font-size: 11px; }
  .holding-content, .holding-totals { padding-inline: 10px 39px; }
  .stock-symbol { font-size: 18px; }
  .stock-symbol.long-symbol { font-size: 15px; }
}
@media (max-width: 1020px) { .position-carousel { --slots: 6; } }
@media (max-width: 890px) { .position-carousel { --slots: 5; } }
@media (max-width: 740px) { .position-carousel { --slots: 4; } }
@media (max-width: 600px) { .position-carousel { --slots: 3; } }
@media (max-width: 470px) { .position-carousel { --slots: 2.5; } }
</style>
