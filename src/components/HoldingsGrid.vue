<script setup>
import AllocationPeak from "./AllocationPeak.vue";
import AllocationRuler from "./AllocationRuler.vue";
import AllocationLevel from "./AllocationLevel.vue";
import RollingAmount from "./RollingAmount.vue";
import { t } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { formatNumber, formatPercent, numeric, signed } from "../format.js";
import { Activity, ChartPie, CircleCheck, CircleMinus, GalleryHorizontal, Grip, LayoutGrid, Ruler } from "../icons.js";
import { cashBreakdown } from "../cashBalances.js";
import { usePrivacy } from "../usePrivacy.js";
import { useCurrency } from "../useCurrency.js";

const { numbersHidden, displayNumber, shownValue } = usePrivacy();
const { currency, displayAmount } = useCurrency();

const gaugeKey = 'totalview.allocationStyle';
const layoutKey = 'totalview.holdingsLayout';
const grid = ref(false);
const layoutTitle = computed(() => t(grid.value ? 'showCarousel' : 'showGrid'));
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
  grid.value = localStorage.getItem(layoutKey) === 'grid';
} catch {}

function toggleLayout() {
  grid.value = !grid.value;
  try { localStorage.setItem(layoutKey, grid.value ? 'grid' : 'carousel'); } catch {}
}

const nextGauge = computed(() => gauges[(gauges.indexOf(gauge.value) + 1) % gauges.length]);
const gaugeTitle = computed(() => `${t('allocationStyle')}：${t(gauge.value.name)} → ${t(nextGauge.value.name)}`);

// 所有卡片共用同一仓位图样式。只保存样式 ID，刷新后再从选项中恢复组件。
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
const cashHues = { HKD: 201, EUR: 245, CNY: 355, JPY: 329, GBP: 278, CAD: 15, AUD: 166, SGD: 136, CHF: 184 };
// 常见币种固定配色，其他币种按三位代码计算色相，避免余额顺序变化时卡片变色。
function cashHue(symbol) {
  return cashHues[symbol] ?? (symbol.charCodeAt(0) * 97 + symbol.charCodeAt(1) * 37 + symbol.charCodeAt(2) * 13) % 360;
}

// 证券按市值降序排列，现金卡随后展示。占比分母包含全部现金，不随净值的币种开关变化。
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
const looping = ref(!grid.value && positions.value.length > 2);
// 在展示层应用替代数字和现金开关，避免这些操作触发持仓重排或重置滚动位置。
const cards = computed(() => {
  const items = positions.value.map((holding, index) => {
    const weight = shownValue(holding.weight, [.345, .234, .123][index % 3]);
    const foreignCash = holding.isCash && holding.symbol !== 'USD';
    // 港币直接按 HKD/CNY 换算，缺少报价时保留原币。外币余额不再走美元换算。
    const hkdRate = foreignCash && holding.symbol === 'HKD' && currency.value === 'CNY' ? hkdQuote.value?.rate : null;
    const amount = holding.isCash
      ? shownValue(hkdRate ? holding.value * hkdRate : holding.value, 1234.56)
      : shownValue(holding.profit, 123.45);
    return {
      ...holding,
      excluded: holding.isCash && props.excludedCurrencies.includes(holding.symbol),
      quantity: shownValue(holding.quantity, 123),
      amount: foreignCash ? amount : displayAmount(amount),
      amountCurrency: foreignCash && !hkdRate ? holding.symbol : currency.value,
      returnRate: shownValue(holding.returnRate, .123),
      costBasisPrice: displayAmount(shownValue(holding.costBasisPrice, 123.45)),
      markPrice: displayAmount(shownValue(holding.markPrice, 234.56)),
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
// stride 是相邻卡片左边缘的距离，cycle 是从原组首张到副本首张的距离。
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
  if (grid.value || !first) {
    cancelAnimationFrame(frame);
    frame = null;
    pendingScroll = null;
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
  // 拖动途中尺寸改变时，以当前位置为新起点，避免下一次移动沿用旧布局的偏移。
  if (dragPointer !== null || touchId !== null) {
    dragStartX = dragX;
    dragStartScroll = offset;
  }
}

// 把双向滚动位置折回一组卡片内，两次取余让负偏移也能从尾部衔接。
function loopOffset(value) {
  return cycle > 0 ? ((value % cycle) + cycle) % cycle : 0;
}

// 方向键每次移动一张卡片；同一帧内连续按键时，在待写入的位置上累加。
function moveCard(event, direction) {
  if (!looping.value) return;
  event.preventDefault();
  pendingScroll = loopOffset((pendingScroll ?? offset) + stride * direction);
}

// 每帧优先执行手动滚动，空闲且允许动画时才自动播放。限制时间差可避免恢复时突然跳动。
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

// 切换报表或布局时结束拖动，等新布局生效后再测量轮播宽度。
watch([positions, grid], () => {
  resetInteraction();
  offset = 0;
  track.value.scrollLeft = 0;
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

// 捕获鼠标或触控笔的主指针，移出卡片后仍能拖动。手指由触摸事件单独处理，避免重复位移。
function startDrag(event) {
  if (!looping.value || event.pointerType === "touch" || touchCount > 0 || !event.isPrimary || event.button !== 0) return;
  dragPointer = event.pointerId;
  dragStartX = dragX = event.clientX;
  dragStartScroll = pendingScroll ?? track.value.scrollLeft;
  touching.value = true;
  track.value.setPointerCapture(event.pointerId);
}

// 只跟踪按下时捕获的指针，按起点到当前位置的总位移计算滚动量。
function drag(event) {
  if (event.pointerId !== dragPointer) return;
  dragX = event.clientX;
  // 每帧只写入最后一次拖动的位置。先换算循环偏移，避免向右拖过起点时被截到 0。
  pendingScroll = loopOffset(dragStartScroll + dragStartX - dragX);
}

// 释放指针捕获。正常抬起时保留最后一次移动，取消或丢失捕获时丢弃尚未写入的位置。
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

// 仅在第一根手指按下时建立拖动起点；多指缩放结束前不恢复单指拖动或自动播放。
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

// 位移达到 4 像素后锁定本次手势的方向，避免轻触抖动打断页面纵向滚动。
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

// 失焦、切换数据或卸载时可能收不到抬起事件，主动清除手势和悬停状态。
function resetInteraction() {
  touchCount = 0;
  touchId = null;
  touchAxis = null;
  pendingScroll = null;
  releaseTouch();
  hovering.value = false;
}

// 页面转入后台时结束交互，避免返回后轮播仍停在拖动状态。
function visibilityChanged() {
  if (document.hidden) resetInteraction();
}

// 同步浏览器原生滚动，忽略拖动中的回调和像素取整误差，保留自动播放的小数偏移。
function trackScroll() {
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
    <button type="button" class="icon-button" :aria-label="layoutTitle" :title="layoutTitle" @click="toggleLayout">
      <GalleryHorizontal v-if="grid" aria-hidden="true" />
      <LayoutGrid v-else aria-hidden="true" />
    </button>
  </div>

  <section ref="track" :aria-label="t(grid ? 'holdings' : 'carousel')"
    :aria-roledescription="grid ? undefined : t('carousel')" :tabindex="looping ? 0 : undefined"
    @keydown.left="moveCard($event, -1)" @keydown.right="moveCard($event, 1)"
    @pointerenter="hovering = $event.pointerType === 'mouse'"
    @pointerleave="hovering = false"
    :class="[grid ? 'position-grid' : 'position-carousel', { dragging: touching, looping }]"
    @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="releaseTouch"
    @touchstart.passive="updateTouches" @touchmove="moveTouch"
    @scroll.passive="trackScroll">
    <article
      v-for="(holding, index) in cards"
      :key="`${index}:${holding.isCash ? 'cash' : 'stock'}:${holding.symbol}`"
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
        <div class="holding-value">
          <RollingAmount :value="holding.amount" :currency="holding.amountCurrency" :with-sign="!holding.isCash" card />
        </div>
        <div v-if="!holding.isCash" class="holding-change" :aria-label="t('pnlPercent')">{{ displayNumber(signed(holding.returnRate, formatPercent)) }}</div>
        <div v-else-if="holding.symbol === 'HKD' && hkdQuote" class="cash-rate"
          :title="hkdQuote.date ? `Frankfurter · ${displayNumber(hkdQuote.date)}` : 'Frankfurter'">
          {{ hkdPair }} {{ displayNumber(formatNumber(shownValue(hkdQuote.rate, currency === 'CNY' ? .89123 : 7.8912), 6)) }}
        </div>
      </div>
      <div v-if="!holding.isCash" class="holding-prices">
        <span>{{ t('costPrice') }} <RollingAmount :value="holding.costBasisPrice" :currency="currency" card /></span>
        <span>{{ t('closePrice') }} <RollingAmount :value="holding.markPrice" :currency="currency" card /></span>
      </div>
      <button v-else type="button" class="icon-button cash-toggle" role="switch"
        :aria-checked="!holding.excluded" :tabindex="index >= positions.length ? -1 : undefined"
        :aria-label="`${holding.symbol} · ${t('includeCash')}`"
        :title="`${holding.symbol} · ${t(holding.excluded ? 'includeCash' : 'excludeCash')}`"
        @pointerdown.stop @click="$emit('toggle-cash', holding.symbol)">
        <CircleMinus v-if="holding.excluded" aria-hidden="true" />
        <CircleCheck v-else aria-hidden="true" />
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
.section-head h2 { margin-right: auto; }
.position-grid, .position-carousel { gap: 12px; }
.position-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(198px, 1fr)); }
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
  container-type: inline-size;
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
.cash-toggle { align-self: flex-start; margin: auto 0 -10px -11px; border-radius: 50%; color: inherit; }
.cash-toggle:enabled:hover { color: var(--change); background: color-mix(in srgb, currentColor 8%, transparent); }
.cash-toggle .lucide { width: 23px; height: 23px; transition: transform .15s ease-out; }
.cash-toggle:active .lucide { transform: scale(.88); }
.cash-toggle[aria-checked="true"] :deep(circle) { fill: currentColor; }
.cash-toggle[aria-checked="true"] :deep(path) { stroke: var(--paper); stroke-width: 2.4; }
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
.holding-totals { display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; }
.holding-value { font: 600 22px/1.2 var(--data-font); }
.holding-change { font: 600 14px/1.2 var(--data-font); color: var(--change); }
.cash-rate { font: 500 12px/1.4 var(--data-font); opacity: .8; }
.holding-prices { font-family: var(--data-font); margin-top: auto; min-height: 33px; align-content: end; }
@media (max-width: 520px) {
  .position-grid, .position-carousel { gap: 8px; }
  .position-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .holding { flex-basis: calc((100% - 8px) / 2); padding: 12px 40px 12px 12px; gap: 10px; }
  .allocation-gauge { width: 40px; }
  .cash-rate { font-size: 11px; }
  .holding-prices { flex-direction: column; align-content: start; }
}
@media (max-width: 360px) {
  .holding { padding-inline: 9px 36px; }
  .allocation-gauge { width: 36px; }
  .stock-symbol { font-size: 16px; }
  .cash-rate { font-size: 10px; }
}
</style>
