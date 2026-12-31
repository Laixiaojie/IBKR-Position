<script setup>
import { computed, ref, shallowRef, watch } from "vue";
import { animate, useReducedMotion } from "motion-v";
import { trendTiming } from "../overviewMotion.js";
import { amountTicks, dateTicks, placeReadout, trendY } from "../trendLayout.js";
import { signed } from "../format.js";
import { t } from "../i18n.js";
import { useCurrency } from "../useCurrency.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({ history: { type: Array, default: () => [] }, incomplete: Boolean });
const { displayAmount, formatMoney } = useCurrency();
const { numbersHidden, replaceNumbers, displayNumber } = usePrivacy();
const reducedMotion = useReducedMotion();
const selected = ref(null);
watch(() => props.history, () => { selected.value = null; });
const bounds = computed(() => {
  const values = props.history.map(item => item.value);
  return {
    low: Math.min(...values), high: Math.max(...values),
    start: Date.parse(props.history[0]?.date), end: Date.parse(props.history.at(-1)?.date)
  };
});
const points = computed(() => {
  const { low, high, start, end } = bounds.value;
  // 只对相对坐标做动画，窗口缩放和换币时无需重播。
  return props.history.map(item => ({ ...item,
    x: end === start ? .5 : (Date.parse(item.date) - start) / (end - start),
    y: trendY(item.value, low, high)
  }));
});
// 只插值同一批日期的纵坐标，读数始终使用真实终值。连续点击时从当前画面继续。
const drawn = shallowRef(points.value);
watch([points, reducedMotion, numbersHidden, replaceNumbers], ([next, reduce, hidden, demo], [prev, , , wasDemo], cleanup) => {
  const from = drawn.value;
  if (reduce || hidden || demo || wasDemo || next === prev || next.length < 2 || next.length !== from.length
    || next.some((point, i) => point.date !== from[i].date) || next.every((point, i) => point.y === from[i].y)) {
    drawn.value = next;
    return;
  }
  const animation = animate(0, 1, {
    ...trendTiming,
    onUpdate(progress) {
      drawn.value = next.map((point, i) => ({ ...point, y: from[i].y + (point.y - from[i].y) * progress }));
    },
    onComplete() { drawn.value = next; }
  });
  cleanup(() => animation.stop());
});
// 用实际尺寸排布刻度和读数，避免在每次指针移动时同步测量浮层。
function useSize(element, width, height) {
  const size = shallowRef({ width, height });
  watch(element, (node, _, cleanup) => {
    if (!node) return;
    const observer = new ResizeObserver(() => {
      size.value = { width: node.offsetWidth, height: node.offsetHeight };
    });
    observer.observe(node);
    cleanup(() => observer.disconnect());
  }, { flush: 'post' });
  return size;
}
const plot = ref(null);
const readout = ref(null);
const size = useSize(plot, 720, 168);
const readoutSize = useSize(readout, 140, 34);
const compact = computed(() => size.value.width <= 520);
const amounts = computed(() => {
  if (points.value.length < 2) return [];
  if (numbersHidden.value) return [.18, .5, .82].map(y => ({ y, label: '****' }));
  return amountTicks(displayAmount(bounds.value.low), displayAmount(bounds.value.high));
});
// 右侧按标签长度留白，单点不显示纵轴，仍在整幅图中居中。
const right = computed(() => {
  const length = Math.max(6, ...amounts.value.map(tick => tick.label.length));
  return size.value.width - (amounts.value.length ? length * (compact.value ? 6.5 : 7.5) + 12 : 10);
});
const pixelX = ratio => 10 + ratio * (right.value - 10);
const pixels = computed(() => drawn.value.map(p => ({ x: pixelX(p.x), y: p.y * size.value.height })));
const line = computed(() => pixels.value.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' '));
const area = computed(() => {
  const coords = pixels.value.map(p => `${p.x}px ${p.y}px`);
  return `polygon(${coords.join(', ')}, ${right.value}px 100%, 10px 100%)`;
});
const dates = computed(() => {
  const limit = compact.value ? (size.value.width < 310 ? 3 : 4) : 6;
  return dateTicks(bounds.value.start, bounds.value.end, limit);
});
const shortDate = date => displayNumber(date.slice(5).replace('-', '.'));
const change = computed(() => props.history.length > 1 ? signed(props.history.at(-1).value - props.history[0].value, formatMoney) : '');
const active = computed(() => selected.value === null ? null : points.value[selected.value]);
const latest = computed(() => pixels.value.at(-1));
const marker = computed(() => pixels.value.at(selected.value ?? -1));
const bubble = computed(() => {
  if (!active.value || compact.value) return null;
  return placeReadout(pixels.value, marker.value.x, right.value + 5, size.value.height, readoutSize.value);
});
const guide = computed(() => {
  const { x, y } = marker.value;
  const tip = bubble.value;
  const top = tip && tip.top < y ? tip.top + readoutSize.value.height : 2;
  const bottom = tip && tip.top > y ? tip.top : size.value.height - 1;
  return `M${x},${top} V${bottom}`;
});

// 横轴按实际日期间隔排布，周末或缺口处选最近的已有记录。
function select(event) {
  const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
  selected.value = pixels.value.reduce((nearest, point, index, list) => Math.abs(point.x - x) < Math.abs(list[nearest].x - x) ? index : nearest, 0);
}

// 触屏抬手后保留读数，鼠标移出时恢复到最新净值点。
function leave(event) {
  if (event.pointerType !== 'touch') selected.value = null;
}

// 键盘按已有记录逐点移动，无选中项时从最新记录起步，首尾不循环。
function step(direction) {
  selected.value = Math.max(0, Math.min(points.value.length - 1, (selected.value ?? points.value.length - 1) + direction));
}
</script>

<template>
  <div class="equity-trend">
    <div class="trend-caption">
      <h3>{{ t('equityTrend') }}</h3>
      <span v-if="active && !bubble">{{ shortDate(active.date) }} <b>{{ displayNumber(formatMoney(active.value)) }}</b></span>
      <span v-else-if="incomplete && history.length">{{ t('missingCashDays') }}</span>
      <span v-else-if="history.length === 1">{{ t('trendFirstPoint') }}</span>
      <span v-else-if="history.length > 1">{{ t('trendChange') }} <b>{{ displayNumber(change) }}</b></span>
    </div>
    <div v-if="points.length" ref="plot" class="trend-plot" tabindex="0" role="group" :aria-label="t('trendNavigation')"
      @pointermove="select" @pointerdown="select" @pointerleave="leave"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.home.prevent="selected = 0"
      @keydown.end.prevent="selected = points.length - 1" @keydown.esc="selected = null"
      @focus="selected ??= points.length - 1" @blur="selected = null">
      <svg aria-hidden="true" class="trend-scale">
        <g v-for="tick in amounts" :key="tick.y" :transform="`translate(0 ${tick.y * size.height})`">
          <line x1="10" :x2="right + 3" />
          <text :x="size.width - 1" dy=".34em" text-anchor="end">{{ tick.label }}</text>
        </g>
      </svg>
      <div v-if="points.length > 1" class="trend-area" :style="{ clipPath: area }" aria-hidden="true">
        <svg class="trend-dots">
          <path v-for="[width, opacity] in [[210, .045], [135, .06], [85, .09], [46, .12], [20, .1]]"
            :key="width" :d="line" :stroke-width="width" :opacity="opacity" />
        </svg>
      </div>
      <svg aria-hidden="true">
        <path v-if="points.length > 1" :d="line" class="trend-line" />
        <g v-if="selected !== points.length - 1" :transform="`translate(${latest.x} ${latest.y})`">
          <circle r="9" class="trend-halo" /><circle r="4.7" class="trend-dot" />
        </g>
        <g v-if="active">
          <path :d="guide" class="trend-guide" />
          <circle :cx="marker.x" :cy="marker.y" r="11" class="trend-halo" />
          <circle :cx="marker.x" :cy="marker.y" r="5.4" class="trend-dot selected" />
        </g>
      </svg>
      <span v-if="active && !compact" ref="readout" class="trend-readout" aria-hidden="true"
        :style="bubble ? { left: `${bubble.left}px`, top: `${bubble.top}px` } : { visibility: 'hidden' }">
        <span>{{ shortDate(active.date) }}</span><b>{{ displayNumber(formatMoney(active.value)) }}</b>
      </span>
      <span class="trend-sr" aria-live="polite">{{ active && !numbersHidden ? `${active.date}: ${formatMoney(active.value)}` : '' }}</span>
    </div>
    <div v-else class="trend-empty">{{ t(incomplete ? 'missingCashDetails' : 'trendEmpty') }}</div>
    <div v-if="history.length" class="trend-dates" aria-hidden="true">
      <span v-for="tick in dates" :key="tick.date" :style="{ left: `${pixelX(tick.x)}px` }">{{ shortDate(tick.date) }}</span>
    </div>
  </div>
</template>

<style scoped>
.equity-trend { color: var(--accent); container-type: inline-size; }
.trend-caption { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 23px; margin-bottom: 7px; color: var(--overview-muted); font-size: 12px; }
.trend-caption > span { text-align: right; overflow-wrap: anywhere; }
.trend-caption b { margin-left: 5px; color: var(--accent); font: 500 14px/1.2 var(--data-font); }
h3 { color: var(--text); font-size: 14px; font-weight: 600; flex-shrink: 0; }
.trend-plot { position: relative; height: clamp(168px, 23cqi, 190px); touch-action: pan-y pinch-zoom; cursor: crosshair; user-select: none; }
svg, .trend-area { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.trend-scale line { stroke: color-mix(in srgb, currentColor 16%, var(--bg)); stroke-dasharray: 3 5; }
.trend-scale text, .trend-dates { font: 400 12px/1.25 var(--data-font); color: var(--overview-muted); fill: currentColor; }
.trend-dates { position: relative; height: 37px; }
.trend-dates span { position: absolute; top: 8px; transform: translateX(-50%); }
.trend-dates span:first-child:not(:only-child) { transform: translateX(-10px); }
/* 按到折线的距离叠加透明度，点阵始终保持 5px 间距。 */
.trend-area { background: linear-gradient(color-mix(in srgb, currentColor 14%, transparent), transparent); }
.trend-dots { mask-image: radial-gradient(circle, #000 .6px, transparent 1.2px); mask-size: 5px 5px; }
path { fill: none; stroke: currentColor; stroke-linejoin: round; stroke-linecap: round; }
.trend-line { stroke-width: 2.4; }
.trend-guide { stroke-dasharray: 3 4; stroke-width: 1.2; opacity: .64; }
.trend-halo { fill: currentColor; opacity: .14; }
.trend-dot { fill: currentColor; stroke: var(--bg); stroke-width: 2; }
.trend-dot.selected { stroke-width: 2.4; }
.trend-readout {
  position: absolute; display: flex; align-items: center; gap: 10px; white-space: nowrap; pointer-events: none;
  padding: 8px 12px; border-radius: 6px; font: 400 13px/1.2 var(--data-font);
  background: color-mix(in srgb, var(--accent) 40%, var(--text)); color: var(--bg); box-shadow: 0 4px 10px #0c302915;
}
.trend-readout span { opacity: .83; }
.trend-readout b { font-size: 15px; font-weight: 600; }
.trend-empty { display: grid; place-items: center; color: var(--overview-muted); font-size: 13px; min-height: 60px; }
@container (max-width: 520px) {
  .trend-plot { height: 140px; }
  .trend-dates { height: 32px; }
  .trend-scale text, .trend-dates { font-size: 11px; }
  h3 { font-size: 13px; }
}
.trend-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
