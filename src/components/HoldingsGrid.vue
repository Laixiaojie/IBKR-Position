<script setup>
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { formatNumber, formatPercent } from "../format.js";
import { usePrivacy } from "../usePrivacy.js";
const { numbersHidden, displayNumber } = usePrivacy();
import { useCurrency } from "../useCurrency.js";
const { currency, formatMoney } = useCurrency();

const props = defineProps({
  holdings: { type: Array, default: () => [] },
  cashBalances: { type: Array, default: () => [] }
});
const positions = computed(() => {
  const usd = props.cashBalances.find(cash => cash.currencyPrimary === "USD");
  const items = [...props.holdings, {
    symbol: "USD",
    isCash: true,
    positionValue: Number(usd?.netCashBalanceSLB) || 0
  }];
  const total = items.reduce((sum, item) => sum + (Number(item.positionValue) || 0), 0);
  return items.map(item => ({
    ...item,
    weight: total > 0 ? (Number(item.positionValue) || 0) / total : 0
  }));
});
const track = ref(null);
const touching = ref(false);
const hovering = ref(false);
const looping = computed(() => positions.value.length > 2);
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
let maxScroll = 0;
let pendingScroll = null;
let touchCount = 0;
let touchId = null;
let touchStartY = 0;
let touchAxis = null;

// Measure only when layout/data changes, never in the pointermove/frame path.
function measureTrack() {
  const element = track.value;
  if (!element) return;
  const first = element.children[0];
  const repeat = element.children[positions.value.length];
  cycle = looping.value && first && repeat
    ? repeat.getBoundingClientRect().left - first.getBoundingClientRect().left : 0;
  maxScroll = Math.max(0, element.scrollWidth - element.clientWidth);
  offset = loopOffset(pendingScroll ?? offset);
  pendingScroll = offset;
  if (dragPointer !== null || touchId !== null) {
    dragStartX = dragX;
    dragStartScroll = offset;
  }
}

function loopOffset(value) {
  return cycle > 0 ? ((value % cycle) + cycle) % cycle : Math.max(0, Math.min(value, maxScroll));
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
  frame = requestAnimationFrame(animate);
}

watch(track, (element, previous) => {
  if (!observer) return;
  if (previous) observer.unobserve(previous);
  resizeObserver.disconnect();
  if (element) {
    observer.observe(element);
    resizeObserver.observe(element);
    if (element.firstElementChild) resizeObserver.observe(element.firstElementChild);
    measureTrack();
  }
}, { flush: 'post' });
watch(positions, () => {
  touchId = null;
  releaseTouch();
  offset = 0;
  pendingScroll = 0;
  measureTrack();
}, { flush: 'post' });
onMounted(() => {
  motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  resizeObserver = new ResizeObserver(measureTrack);
  if (track.value) {
    observer.observe(track.value);
    resizeObserver.observe(track.value);
    if (track.value.firstElementChild) resizeObserver.observe(track.value.firstElementChild);
    measureTrack();
  }
  window.addEventListener("pointerup", releaseTouch);
  window.addEventListener("pointercancel", releaseTouch);
  window.addEventListener("touchend", updateTouches, { passive: true });
  window.addEventListener("touchcancel", updateTouches, { passive: true });
  window.addEventListener("blur", resetInteraction);
  document.addEventListener("visibilitychange", visibilityChanged);
  frame = requestAnimationFrame(animate);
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
  if (event.pointerType === "touch" || touchCount > 0 || !event.isPrimary || event.button !== 0) return;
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

function weightStyle(holding) {
  const weight = Math.max(0, Math.min(1, Number(holding.weight) || 0));
  return { "--weight": `${weight * 100}%` };
}

function holdingTone(holding) {
  if (holding.isCash) return "cash-position";
  const profit = profitAmount(holding);
  return profit === null || profit === 0 ? "neutral" : profit > 0 ? "up" : "down";
}

function validNumber(value) {
  return value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value));
}

function profitAmount(holding) {
  const reported = holding.fifoPnlUnrealized;
  if (validNumber(reported)) {
    return Number(reported);
  }
  return validNumber(holding.positionValue) && validNumber(holding.costBasisMoney)
    ? Number(holding.positionValue) - Number(holding.costBasisMoney) : null;
}

function profitPercent(holding) {
  const profit = profitAmount(holding);
  if (profit === null || !validNumber(holding.costBasisMoney) || Number(holding.costBasisMoney) === 0) return "—";
  const ratio = profit / Math.abs(Number(holding.costBasisMoney));
  return (ratio >= 0 ? "+" : "") + formatPercent(ratio);
}

function formatSignedCurrency(amount) {
  if (amount === null) return "—";
  const formatted = formatMoney(amount);
  return formatted === "—" ? formatted : (amount >= 0 ? "+" : "") + formatted;
}
</script>

<template>
  <div class="section-head">
    <h2>{{ t('holdings') }}</h2>
  </div>

  <section v-if="positions.length" ref="track" class="position-carousel" :aria-label="t('carousel')"
    :aria-roledescription="t('carousel')" tabindex="0"
    @pointerenter="hovering = $event.pointerType === 'mouse'"
    @pointerleave="hovering = false"
    :class="{ dragging: touching, 'currency-cny': currency === 'CNY' }"
    @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="releaseTouch"
    @touchstart.passive="updateTouches" @touchmove="moveTouch"
    @scroll.passive="trackScroll">
    <article
      v-for="(holding, index) in cards"
      :key="index"
      class="card holding"
      :class="holdingTone(holding)"
      :style="weightStyle(holding)"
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
        <div v-if="!holding.isCash" class="holding-change" :aria-label="t('pnlPercent')">{{ displayNumber(profitPercent(holding)) }}</div>
        <div class="holding-value" :aria-label="holding.isCash ? t('cash') : t('pnl')">{{ displayNumber(holding.isCash ? formatMoney(holding.positionValue) : formatSignedCurrency(profitAmount(holding))) }}</div>
      </div>
      <span class="allocation-label" :aria-label="`${t('allocation')} ${displayNumber(formatPercent(holding.weight))}`">{{ displayNumber(formatPercent(holding.weight)) }}</span>
    </article>
  </section>
  <p v-else class="empty-position">{{ t('emptyHoldings') }}</p>
</template>

<style scoped>
.position-carousel {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  border-radius: 16px;
  touch-action: pan-y pinch-zoom;
  scroll-behavior: auto;
  -webkit-user-select: none;
  user-select: none;
  cursor: grab;
}
.position-carousel.dragging { cursor: grabbing; }
.position-carousel::-webkit-scrollbar { display: none; }
.position-carousel .holding {
  flex: 0 0 calc((100% - 24px) / 2.5);
  min-width: 0;
  height: 210px;
  padding: 0;
  border-radius: 16px;
  box-shadow: none;
  background: var(--paper);
  border-color: var(--paper-edge);
  color: var(--ink);
  isolation: isolate;
  container-type: inline-size;
  --paper: var(--holding-paper);
  --paper-edge: var(--holding-border);
  --ink: var(--holding-ink);
  --green: var(--holding-green);
  --red: var(--holding-red);
  --change: var(--ink);
  --water-rgb: var(--holding-water);
  --scale-inset: 7px;
  --label-bottom: clamp(0px, var(--weight), calc(100% - 20px));
}
.position-carousel .holding.up {
  --change: var(--green);
  background: var(--holding-gain-surface);
}
.position-carousel .holding.down {
  --paper: var(--loss-paper);
  --paper-edge: var(--loss-border);
  --water-rgb: var(--loss-water);
  --change: var(--red);
  background: var(--holding-loss-surface);
}
.position-carousel .holding.neutral {
  --paper: var(--neutral-paper);
  --paper-edge: var(--neutral-border);
}
.position-carousel .cash-position {
  --paper: #e2c780;
  --paper-edge: var(--gold-border);
  --ink: var(--gold-ink);
  --water-rgb: 139, 103, 38;
  background: var(--gold-surface);
}
.position-carousel .holding::before {
  content: "";
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(ellipse at center, rgba(var(--water-rgb), .045) 0 .45px, transparent .9px),
    radial-gradient(ellipse at center, rgba(255, 255, 255, .12) 0 .5px, transparent 1px),
    linear-gradient(125deg, rgba(255, 255, 255, .2), transparent 45%, rgba(var(--water-rgb), .025));
  background-size: 5px 7px, 7px 11px, 100% 100%;
  background-position: 0 0, 3px 4px, 0 0;
  z-index: -2;
  pointer-events: none;
}
.position-carousel .cash-position::before {
  inset: 4px;
  border-radius: 12px;
  background-image: repeating-linear-gradient(0deg, rgba(255, 248, 215, .07) 0 .5px, transparent .5px 3px);
  background-size: 100% 100%;
}
.position-carousel .holding:not(.cash-position)::before {
  display: none;
}
.cash-position .stock-symbol { letter-spacing: .035em; text-shadow: 0 1px 0 var(--gold-emboss); }
.cash-position .stock-price { color: var(--gold-muted); }
.position-carousel .holding::after {
  display: block;
  inset: 0 var(--scale-inset) 0 auto;
  width: 6px;
  height: auto;
  border-radius: 0;
  background: repeating-linear-gradient(to top, transparent 0 9px, rgba(var(--tick-rgb), .14) 9px 10px);
  mask-image: linear-gradient(to top, #000 calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) + 21px), #000 calc(var(--label-bottom) + 21px));
  opacity: 1;
  z-index: -1;
  pointer-events: none;
}
.allocation-ticks {
  position: absolute;
  inset: 0 var(--scale-inset) 0 auto;
  width: 9px;
  background: repeating-linear-gradient(to top, transparent 0 9px, rgba(var(--tick-rgb), .48) 9px 10px);
  mask-image: linear-gradient(to top, transparent calc(var(--label-bottom) - 25px), #000 calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) + 21px), #000 calc(var(--label-bottom) + 21px), transparent calc(var(--label-bottom) + 43px));
  z-index: -1;
  pointer-events: none;
}
.allocation-fill {
  position: absolute;
  inset: auto 0 0;
  height: var(--weight);
  background: linear-gradient(0deg, rgba(var(--water-rgb), .12), rgba(var(--water-rgb), .06));
  z-index: -1;
}
.allocation-fill::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(var(--water-rgb), .24) 20%, rgba(var(--water-rgb), .24) 80%, transparent);
}
.holding-content { padding: 18px 12px 14px; }
.stock-symbol {
  margin: 0;
  font-family: Georgia, "Times New Roman", serif;
  font-size: clamp(22px, 18cqi, 26px);
  font-style: normal;
  line-height: 1.1;
  font-weight: 700;
  letter-spacing: -.025em;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.stock-symbol.long-symbol { font-size: clamp(18px, 15cqi, 22px); }
.stock-price { margin-top: 7px; font-size: 10px; color: var(--holding-muted); overflow-wrap: anywhere; }
.holding-totals { display: contents; }
.holding-value {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 14px;
  color: var(--change);
  font-size: clamp(14px, 11.4cqi, 17px);
  line-height: 1.2;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -.025em;
  overflow-wrap: anywhere;
}
.holding-change { color: var(--change); position: absolute; left: 12px; right: 12px; bottom: 42px; font-size: 11px; line-height: 1.3; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.currency-cny .holding-value { font-size: clamp(12px, 10cqi, 15px); }
.holding-quantity {
  margin-top: 7px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--holding-muted);
}
.allocation-label {
  position: absolute;
  bottom: var(--label-bottom);
  right: var(--scale-inset);
  width: 40px;
  padding: 3px 0;
  text-align: right;
  font-size: 10px;
  line-height: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.position-carousel:focus-visible { outline: 2px solid var(--green); outline-offset: -2px; }
.empty-position { color: var(--muted); padding: 20px 0; font-size: 13px; }
</style>
