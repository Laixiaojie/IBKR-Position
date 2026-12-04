<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { formatCurrency, formatNumber, formatPercent } from "../format.js";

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

function animate(time) {
  const elapsed = lastTime ? Math.min(time - lastTime, 50) : 0;
  lastTime = time;
  const element = track.value;
  if (element && looping.value && !touching.value && !hovering.value && visible &&
      !motion.matches && !document.hidden && !document.querySelector('dialog[open]') &&
      !element.matches(":focus-visible")) {
    const cycle = (element.firstElementChild.getBoundingClientRect().width + 12) * positions.value.length;
    offset = (offset + elapsed * 0.018) % cycle;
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
  track.value.scrollLeft = dragStartScroll + dragStartX - event.clientX;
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
  return { "--weight": `${weight * 100}%` };
}

function profitAmount(holding) {
  return (Number(holding.positionValue) || 0) - (Number(holding.costBasisMoney) || 0);
}

function formatSignedCurrency(amount) {
  return (amount >= 0 ? "+" : "") + formatCurrency(amount);
}
</script>

<template>
  <div class="section-head">
    <h2>Position</h2>
  </div>

  <section v-if="positions.length" ref="track" class="position-carousel" aria-label="持仓轮播"
    aria-roledescription="走马灯" tabindex="0"
    @pointerenter="hovering = $event.pointerType === 'mouse'"
    @pointerleave="hovering = false"
    :class="{ dragging: touching }"
    @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="releaseTouch"
    @scroll.passive="trackScroll">
    <article
      v-for="(holding, index) in cards"
      :key="index"
      class="card holding"
      :class="holding.isCash ? 'cash-position' : profitAmount(holding) >= 0 ? 'up' : 'down'"
      :style="weightStyle(holding)"
      :aria-hidden="index >= positions.length ? true : undefined"
      role="group"
      aria-roledescription="幻灯片"
      :aria-label="`${index % positions.length + 1} / ${positions.length} · ${holding.symbol}`"
    >
      <div class="allocation-fill" aria-hidden="true"></div>
      <div class="allocation-ticks" aria-hidden="true"></div>
      <div class="holding-content">
        <h3 class="stock-symbol">{{ holding.symbol }}</h3>
        <div v-if="holding.isCash" class="stock-price">Cash balance</div>
        <div v-else class="holding-quantity">{{ formatNumber(holding.quantity) }} 股</div>
      </div>
      <div class="holding-totals">
        <div v-if="!holding.isCash" class="holding-change">{{ formatSignedCurrency(profitAmount(holding)) }}</div>
        <div class="holding-value">{{ formatCurrency(holding.positionValue) }}</div>
      </div>
      <span class="allocation-label" :aria-label="`持仓占比 ${formatPercent(holding.weight)}`">{{ formatPercent(holding.weight) }}</span>
    </article>
  </section>
  <p v-else class="empty-position">暂无持仓</p>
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
  --label-bottom: clamp(4px, var(--weight), calc(100% - 20px));
}
.position-carousel .cash-position {
  --change: var(--gold);
  background: linear-gradient(180deg, rgba(4, 12, 8, .1), rgba(4, 12, 8, .25)), url('/images/cash-banknote-portrait.png') center / cover;
}
.cash-position .holding-value { text-shadow: 0 2px 8px #000; }
.position-carousel .holding::after {
  display: block;
  inset: 12px 5px 12px auto;
  width: 7px;
  height: auto;
  border-radius: 0;
  background: repeating-linear-gradient(to bottom, rgba(255, 255, 255, .12) 0 1px, transparent 1px 10px);
  opacity: 1;
  z-index: -1;
  pointer-events: none;
}
.allocation-ticks {
  position: absolute;
  inset: 0 5px 0 auto;
  width: 7px;
  background: repeating-linear-gradient(to top, transparent 0 9px, rgba(255, 255, 255, .55) 9px 10px);
  mask-image: linear-gradient(to top, transparent calc(var(--label-bottom) - 25px), #000 calc(var(--label-bottom) + 9px), transparent calc(var(--label-bottom) + 43px));
  z-index: -1;
  pointer-events: none;
}
.allocation-fill {
  position: absolute;
  inset: auto 0 0;
  height: var(--weight);
  background: linear-gradient(0deg, color-mix(in srgb, var(--change) 20%, transparent), color-mix(in srgb, var(--change) 9%, transparent));
  z-index: -1;
}
.allocation-fill::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--change) 24%, transparent) 20%, color-mix(in srgb, var(--change) 24%, transparent) 80%, transparent);
}
.holding-content { padding: 16px 10px 14px; }
.stock-symbol {
  margin: 0;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 27px;
  font-style: normal;
  line-height: 1.1;
  font-weight: 700;
  letter-spacing: -.04em;
  color: var(--text);
  overflow-wrap: anywhere;
}
.stock-symbol::first-letter { color: var(--gold); }
.stock-price { margin-top: 7px; font-size: 10px; color: #a4b5a8; overflow-wrap: anywhere; }
.holding-totals { position: absolute; left: 10px; right: 42px; bottom: 14px; }
.holding-value { color: var(--text); font-size: 14px; font-weight: 750; letter-spacing: -.03em; overflow-wrap: anywhere; }
.holding-change { margin-bottom: 7px; font-size: 11px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.holding-quantity {
  margin-top: 7px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: #b6c6b9;
}
.allocation-label {
  position: absolute;
  bottom: var(--label-bottom);
  right: 16px;
  padding: 3px 0;
  text-align: center;
  font-size: 10px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--change);
}
.position-carousel:focus-visible { outline: 2px solid var(--green); outline-offset: -2px; }
.empty-position { color: var(--muted); padding: 20px 0; font-size: 13px; }
@media (prefers-reduced-motion: reduce) {
  .holding[aria-hidden="true"] { display: none; }
}
</style>
