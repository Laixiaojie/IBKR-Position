<script setup>
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { formatCurrency, formatNumber, formatPercent } from "../format.js";
import { usePrivacy } from "../usePrivacy.js";
const { numbersHidden, displayNumber } = usePrivacy();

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
let visible = false;
let motion;
let dragPointer = null;
let dragStartX = 0;
let dragStartScroll = 0;

function loopOffset(value) {
  const element = track.value;
  if (!looping.value || !element?.firstElementChild) return value;
  const cycle = (element.firstElementChild.getBoundingClientRect().width + 12) * positions.value.length;
  return cycle > 0 ? ((value % cycle) + cycle) % cycle : value;
}

function animate(time) {
  const elapsed = lastTime ? Math.min(time - lastTime, 50) : 0;
  lastTime = time;
  const element = track.value;
  if (element && looping.value && !touching.value && !hovering.value && visible &&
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
  if (element) observer.observe(element);
}, { flush: 'post' });
watch(positions, () => {
  offset = 0;
  if (track.value) track.value.scrollLeft = 0;
});
onMounted(() => {
  motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  if (track.value) observer.observe(track.value);
  window.addEventListener("pointerup", releaseTouch);
  window.addEventListener("pointercancel", releaseTouch);
  frame = requestAnimationFrame(animate);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  observer.disconnect();
  window.removeEventListener("pointerup", releaseTouch);
  window.removeEventListener("pointercancel", releaseTouch);
});
function startDrag(event) {
  if (!event.isPrimary || event.button !== 0) return;
  dragPointer = event.pointerId;
  dragStartX = event.clientX;
  dragStartScroll = track.value.scrollLeft;
  touching.value = true;
  track.value.setPointerCapture(event.pointerId);
}

function drag(event) {
  if (event.pointerId !== dragPointer) return;
  // Wrap before assigning scrollLeft: the browser clamps negative values at zero.
  track.value.scrollLeft = loopOffset(dragStartScroll + dragStartX - event.clientX);
  offset = track.value.scrollLeft;
}

function releaseTouch(event) {
  if (event && event.pointerId !== dragPointer) return;
  const element = track.value;
  const pointer = dragPointer;
  dragPointer = null;
  if (element && pointer !== null && element.hasPointerCapture(pointer)) {
    element.releasePointerCapture(pointer);
  }
  offset = track.value?.scrollLeft || 0;
  touching.value = false;
}

function trackScroll() {
  if (touching.value || hovering.value) offset = track.value.scrollLeft;
}

function weightStyle(holding) {
  const weight = Math.max(0, Math.min(1, Number(holding.weight) || 0));
  const style = { "--weight": `${weight * 100}%` };
  const profit = profitAmount(holding);
  if (!holding.isCash && profit !== null && profit !== 0) {
    const variant = Array.from(String(holding.symbol)).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % 2;
    const artwork = profit > 0 ? ["gain-fan", "gain-orbit"][variant] : ["loss-fold", "loss-arc"][variant];
    style["--holding-art"] = `url('/images/holding-${artwork}.png')`;
  }
  return style;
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
  return (amount >= 0 ? "+" : "") + formatCurrency(amount);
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
    :class="{ dragging: touching }"
    @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="releaseTouch"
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
        <div class="holding-value" :aria-label="holding.isCash ? t('cash') : t('pnl')">{{ displayNumber(holding.isCash ? formatCurrency(holding.positionValue) : formatSignedCurrency(profitAmount(holding))) }}</div>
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
  border-radius: 14px;
  touch-action: pan-y pinch-zoom;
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
  border-radius: 14px;
  box-shadow: none;
  background: #142019;
  isolation: isolate;
  container-type: inline-size;
  --green: #71e9a0;
  --red: #ff9f94;
  --line: rgba(218, 232, 212, .18);
  --scale-inset: 7px;
  --label-bottom: clamp(0px, var(--weight), calc(100% - 20px));
}
.position-carousel .cash-position {
  background: linear-gradient(180deg, rgba(10, 20, 14, .38) 0%, rgba(10, 20, 14, .42) 45%, rgba(10, 20, 14, .88) 100%), url('/images/cash-banknote-portrait.png') center / cover;
}
.position-carousel .holding:not(.cash-position) {
  background-image: linear-gradient(180deg, rgba(8, 12, 10, .12), rgba(8, 12, 10, .06) 45%, rgba(8, 12, 10, .48)), var(--holding-art, none);
  background-size: cover;
  background-position: center;
}
.position-carousel .holding.down {
  background-color: #211314;
  border-color: rgba(207, 150, 150, .18);
}
.holding.down .holding-quantity { color: #cbb6b3; }
.holding.neutral { color: var(--muted); }
.holding.down .allocation-fill {
  background: linear-gradient(0deg, rgba(174, 116, 116, .18), rgba(174, 116, 116, .08));
}
.holding.down .allocation-fill::before {
  background: linear-gradient(90deg, transparent, rgba(209, 177, 172, .22) 20%, rgba(209, 177, 172, .22) 80%, transparent);
}
.cash-position .holding-value { text-shadow: 0 2px 8px #000; }
.position-carousel .holding::after {
  display: block;
  inset: 0 var(--scale-inset) 0 auto;
  width: 6px;
  height: auto;
  border-radius: 0;
  background: repeating-linear-gradient(to top, transparent 0 9px, rgba(239, 238, 224, .10) 9px 10px);
  mask-image: linear-gradient(to top, #000 calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) + 21px), #000 calc(var(--label-bottom) + 21px));
  opacity: 1;
  z-index: -1;
  pointer-events: none;
}
.allocation-ticks {
  position: absolute;
  inset: 0 var(--scale-inset) 0 auto;
  width: 9px;
  background: repeating-linear-gradient(to top, transparent 0 9px, rgba(239, 238, 224, .56) 9px 10px);
  mask-image: linear-gradient(to top, transparent calc(var(--label-bottom) - 25px), #000 calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) - 3px), transparent calc(var(--label-bottom) + 21px), #000 calc(var(--label-bottom) + 21px), transparent calc(var(--label-bottom) + 43px));
  z-index: -1;
  pointer-events: none;
}
.allocation-fill {
  position: absolute;
  inset: auto 0 0;
  height: var(--weight);
  background: linear-gradient(0deg, rgba(137, 168, 145, .18), rgba(137, 168, 145, .08));
  z-index: -1;
}
.allocation-fill::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(182, 202, 185, .22) 20%, rgba(182, 202, 185, .22) 80%, transparent);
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
  color: #efeee0;
  overflow-wrap: anywhere;
}
.stock-symbol.long-symbol { font-size: clamp(18px, 15cqi, 22px); }
.stock-price { margin-top: 7px; font-size: 10px; color: #a4b5a8; overflow-wrap: anywhere; }
.holding-totals { display: contents; }
.holding-value {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 14px;
  color: #efeee0;
  font-size: clamp(14px, 11.4cqi, 17px);
  line-height: 1.2;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -.025em;
  overflow-wrap: anywhere;
}
.holding-change { position: absolute; left: 12px; right: 12px; bottom: 42px; font-size: 11px; line-height: 1.3; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.holding-quantity {
  margin-top: 7px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: #b6c6b9;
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
  color: #efeee0;
}
.position-carousel:focus-visible { outline: 2px solid var(--green); outline-offset: -2px; }
.empty-position { color: var(--muted); padding: 20px 0; font-size: 13px; }
</style>
