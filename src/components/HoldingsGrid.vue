<script setup>
import AllocationPeak from "./AllocationPeak.vue";
import AllocationRuler from "./AllocationRuler.vue";
import AllocationLevel from "./AllocationLevel.vue";
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { formatNumber, formatPercent, numeric, signed } from "../format.js";
import { Activity, ChartPie, Grip, Ruler, ToggleLeft, ToggleRight } from "../icons.js";
import { cashBreakdown } from "../cashBalances.js";
import { usePrivacy } from "../usePrivacy.js";
import { formatNativeMoney, useCurrency } from "../useCurrency.js";

const { numbersHidden, displayNumber, shownValue } = usePrivacy();
const { currency, formatMoney } = useCurrency();

const gaugeKey = 'totalview.allocationStyle';
const gauges = [
  { id: 'peak', name: 'allocationPeak', icon: Activity, component: AllocationPeak },
  { id: 'ruler', name: 'allocationRuler', icon: Ruler, component: AllocationRuler },
  { id: 'level', name: 'allocationLevel', icon: Grip, component: AllocationLevel }
];
// 保持选项的对象引用不变，便于用 indexOf 找到当前样式，也避免代理 Vue 组件。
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
  cashBalances: { type: Array, default: () => [] },
  quotes: { type: Object, default: () => ({}) },
  excludedCurrencies: { type: Array, default: () => [] }
});
defineEmits(['toggle-cash']);
const hkdPair = computed(() => currency.value === 'CNY' ? 'HKD/CNY' : 'USD/HKD');
const hkdQuote = computed(() => props.quotes[hkdPair.value]);
// 常见币种固定配色，其他币种按代码取色，避免余额顺序变化时卡片变色。
const cashHues = { HKD: 201, EUR: 245, CNY: 355, JPY: 329, GBP: 278, CAD: 15, AUD: 166, SGD: 136, CHF: 184 };
function cashHue(symbol) {
  return cashHues[symbol] ?? (symbol.charCodeAt(0) * 97 + symbol.charCodeAt(1) * 37 + symbol.charCodeAt(2) * 13) % 360;
}

const positions = computed(() => {
  const items = props.holdings.map(holding => {
    const value = numeric(holding.positionValue);
    const cost = numeric(holding.costBasisMoney);
    // 报表中的 FIFO 盈亏为 0 也有效，只有缺失时才用市值减成本估算。
    const profit = numeric(holding.fifoPnlUnrealized) ?? (value !== null && cost !== null ? value - cost : null);
    return {
      symbol: holding.symbol, quantity: holding.quantity, value, profit,
      costBasisPrice: holding.costBasisPrice, markPrice: holding.markPrice,
      returnRate: profit !== null && cost ? profit / Math.abs(cost) : null,
      tone: !profit ? 'neutral' : profit > 0 ? 'up' : 'down'
    };
  }).sort((a, b) => b.value - a.value);
  const securities = items.reduce((sum, item) => sum + (item.value ?? 0), 0);
  const { balances, total: cashTotal } = cashBreakdown(props.cashBalances);
  const cash = balances.map(item => ({
    ...item, isCash: true, tone: item.symbol === 'USD' ? 'cash-position' : 'cash-position foreign-cash',
    hue: item.symbol === 'USD' ? null : cashHue(item.symbol)
  })).sort((a, b) => Number(b.symbol === 'USD') - Number(a.symbol === 'USD'));
  const total = cashTotal === null ? null : securities + cashTotal;
  return [...items, ...cash].map(item => {
    const amount = item.isCash ? item.baseValue : item.value;
    return { ...item, weight: total > 0 && amount !== null ? amount / total : null };
  });
});
const track = ref(null);
const touching = ref(false);
const hovering = ref(false);
const looping = ref(positions.value.length > 2);
const cards = computed(() => {
  const items = positions.value.map((holding, index) => {
    const weight = shownValue(holding.weight, [.345, .234, .123][index % 3]);
    return {
      ...holding,
      excluded: holding.isCash && props.excludedCurrencies.includes(holding.symbol),
      quantity: shownValue(holding.quantity, 123),
      value: shownValue(holding.value, 1234.56),
      profit: shownValue(holding.profit, 123.45),
      returnRate: shownValue(holding.returnRate, .123),
      costBasisPrice: shownValue(holding.costBasisPrice, 123.45),
      markPrice: shownValue(holding.markPrice, 234.56),
      // 空头或负现金可能使占比为负或超过 100%，只限制图形范围，保留实际读数。
      allocation: displayNumber(formatPercent(weight)),
      gaugeFill: weight === null ? null : Math.min(1, Math.max(0, weight))
    };
  });
  // 复制一组卡片衔接首尾，滚动满一组后即可回到相同画面。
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

// 只在布局或数据变化时测量，避免拖动和动画每帧都触发布局计算。
function measureTrack() {
  const element = track.value;
  if (!element) return;
  const [first, second] = element.children;
  if (!first) {
    looping.value = false;
    cycle = stride = 0;
    return;
  }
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
      !element.matches(":focus-visible, :has(:focus-visible)")) {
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
  if (track.value.firstElementChild) resizeObserver.observe(track.value.firstElementChild);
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
  // 手指拖动由触摸事件单独处理，避免同一手势被指针事件重复处理或中途取消。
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
  // 每帧只写入最后一次拖动的位置。先换算循环偏移，避免向右拖过起点时被截到 0。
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
  // 只接管横向拖动，纵向滚动和双指缩放交给浏览器。这里需要 preventDefault，不能用 passive。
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
  // 同步键盘和滚轮产生的滚动，避免取整后的 scrollLeft 覆盖拖动位置或自动播放的小数偏移。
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
      :style="holding.hue != null ? { '--cash-hue': holding.hue } : undefined"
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
        <div class="holding-value" v-if="holding.isCash">{{ displayNumber(holding.symbol === 'USD' ? formatMoney(holding.value) : formatNativeMoney(holding.value, holding.symbol)) }}</div>
        <div class="holding-value" v-else>{{ displayNumber(signed(holding.profit, formatMoney)) }}</div>
        <div v-if="!holding.isCash" class="holding-change" :aria-label="t('pnlPercent')">{{ displayNumber(signed(holding.returnRate, formatPercent)) }}</div>
        <div v-else-if="holding.symbol === 'HKD' && hkdQuote" class="cash-rate"
          :title="hkdQuote.date ? `Frankfurter · ${displayNumber(hkdQuote.date)}` : 'Frankfurter'">
          {{ hkdPair }} {{ displayNumber(formatNumber(shownValue(hkdQuote.rate, currency === 'CNY' ? .89123 : 7.8912), 6)) }}
        </div>
      </div>
      <div v-if="!holding.isCash" class="holding-prices">
        <span>{{ t('costPrice') }} {{ displayNumber(formatMoney(holding.costBasisPrice)) }}</span>
        <span>{{ t('closePrice') }} {{ displayNumber(formatMoney(holding.markPrice)) }}</span>
      </div>
      <button v-else type="button" class="icon-button cash-toggle" role="switch"
        :aria-checked="!holding.excluded" :tabindex="index >= positions.length ? -1 : undefined"
        :aria-label="`${holding.symbol} · ${t('includeCash')}`"
        :title="`${holding.symbol} · ${t(holding.excluded ? 'includeCash' : 'excludeCash')}`"
        @pointerdown.stop @click="$emit('toggle-cash', holding.symbol)">
        <ToggleLeft v-if="holding.excluded" aria-hidden="true" /><ToggleRight v-else aria-hidden="true" />
      </button>
      <svg v-if="holding.gaugeFill !== null" class="allocation-gauge" viewBox="0 0 48 173" preserveAspectRatio="none" role="img"
        :aria-label="`${t('allocation')} ${holding.allocation}`">
        <component :is="gauge.component" :weight="holding.gaugeFill" :label="holding.allocation" />
      </svg>
    </article>
  </section>
  <p v-if="!positions.length">{{ t('emptyHoldings') }}</p>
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
  gap: 12px;
  background: var(--paper);
  color: var(--text);
  font-variant-numeric: tabular-nums;
  border-radius: 14px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 9%, transparent);
}
.up { --change: var(--gain); }
.down { --change: var(--loss); }
.cash-position { --change: var(--gold-ink); --paper: var(--gold-surface); color: var(--change); }
.cash-toggle { align-self: flex-start; margin: auto 0 -10px -10px; color: inherit; }
.cash-toggle .lucide { width: 26px; height: 26px; }
.cash-toggle[aria-checked="false"] { opacity: .65; }
.cash-toggle:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
.foreign-cash {
  --tint: hsl(var(--cash-hue) 72% 51%);
  --paper: color-mix(in srgb, var(--tint) 10%, var(--panel));
  --change: color-mix(in srgb, var(--tint) 30%, var(--text));
}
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
.cash-rate { font: 500 12px/1.4 var(--data-font); opacity: .8; }
.holding-prices { font-family: var(--data-font); margin-top: auto; min-height: 33px; align-content: end; }
</style>
