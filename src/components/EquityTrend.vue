<script setup>
import { computed, ref, shallowRef, watch } from "vue";
import { animate, useReducedMotion } from "motion-v";
import { trendTiming } from "../overviewMotion.js";
import { t } from "../i18n.js";
import { useCurrency } from "../useCurrency.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({ history: { type: Array, default: () => [] }, incomplete: Boolean });
const { formatMoney } = useCurrency();
const { numbersHidden, replaceNumbers, displayNumber } = usePrivacy();
const reducedMotion = useReducedMotion();
const selected = ref(null);
watch(() => props.history, () => { selected.value = null; });
const points = computed(() => {
  if (!props.history.length) return [];
  const values = props.history.map(item => item.value);
  const low = Math.min(...values), high = Math.max(...values);
  const start = Date.parse(props.history[0].date), end = Date.parse(props.history.at(-1).date);
  // 横轴按实际日期间隔排布。只有一天或净值不变时，对应坐标居中，避免除以零。
  return props.history.map(item => ({ ...item,
    x: end === start ? 180 : 6 + (Date.parse(item.date) - start) / (end - start) * 348,
    y: high === low ? 55 : 99 - (item.value - low) / (high - low) * 88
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
const line = computed(() => drawn.value.map((point, i) => `${i ? 'L' : 'M'}${point.x},${point.y}`).join(' '));
// 将折线坐标换成百分比并沿底边闭合，供背景点阵随图表尺寸裁剪。
const area = computed(() => {
  const coords = drawn.value.map(({ x, y }) => `${x / 360 * 100}% ${y / 110 * 100}%`);
  return `polygon(0 100%, 0 ${drawn.value[0].y / 110 * 100}%, ${coords.join(', ')}, 100% ${drawn.value.at(-1).y / 110 * 100}%, 100% 100%)`;
});
const active = computed(() => selected.value === null ? null : points.value[selected.value]);
const marker = computed(() => drawn.value.at(selected.value ?? -1));

// 把指针横坐标换到 SVG 的 360 单位坐标系，按实际距离选点，兼容日期间隔不均的情况。
function select(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * 360;
  selected.value = points.value.reduce((nearest, point, index, list) => Math.abs(point.x - x) < Math.abs(list[nearest].x - x) ? index : nearest, 0);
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
      <span v-if="active">{{ displayNumber(active.date.slice(5).replace('-', '.')) }} · {{ displayNumber(formatMoney(active.value)) }}</span>
      <span v-else-if="incomplete && history.length">{{ t('missingCashDays') }}</span>
      <span v-else-if="history.length === 1">{{ t('trendFirstPoint') }}</span>
    </div>
    <div v-if="points.length" class="trend-plot" tabindex="0" role="group" :aria-label="t('trendNavigation')"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.home.prevent="selected = 0"
      @keydown.end.prevent="selected = points.length - 1" @keydown.esc="selected = null"
      @focus="selected ??= points.length - 1" @blur="selected = null">
      <div v-if="points.length > 1" class="trend-area" :style="{ clipPath: area }" aria-hidden="true">
        <svg viewBox="0 0 360 110" preserveAspectRatio="none" class="trend-dots">
          <path v-for="width in [24, 52, 84, 120]" :key="width" :d="line" :stroke-width="width" />
        </svg>
      </div>
      <svg viewBox="0 0 360 110" preserveAspectRatio="none" aria-hidden="true"
        @pointermove="select" @pointerdown="select" @pointerleave="leave">
        <path v-if="points.length > 1" :d="line" class="trend-line" />
        <path v-if="active" :d="`M${active.x},2 V108`" class="trend-guide" />
      </svg>
      <span class="trend-dot" :style="{ left: `${marker.x / 360 * 100}%`, top: `${marker.y / 110 * 100}%` }"></span>
      <span class="trend-sr" aria-live="polite">{{ active && !numbersHidden ? `${active.date}: ${formatMoney(active.value)}` : '' }}</span>
    </div>
    <div v-else class="trend-empty">{{ t(incomplete ? 'missingCashDetails' : 'trendEmpty') }}</div>
    <div v-if="history.length" class="trend-dates" :class="{ single: history.length === 1 }" aria-hidden="true">
      <span>{{ displayNumber(history[0].date.slice(5).replace('-', '.')) }}</span>
      <span v-if="history.length > 1">{{ displayNumber(history.at(-1).date.slice(5).replace('-', '.')) }}</span>
    </div>
  </div>
</template>

<style scoped>
.equity-trend { grid-column: 2; color: var(--accent); display: flex; flex-direction: column; }
.trend-caption { margin-bottom: 6px; }
.trend-dates { padding: 6px 12px 0; background: var(--overview-bg); }
.trend-caption, .trend-dates { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--overview-muted); font-size: 12px; }
.trend-dates.single { justify-content: center; }
h3 { font-size: 14px; font-weight: 500; }
.trend-plot { position: relative; flex: 1; min-height: 110px; border-radius: 4px; }
svg { position: absolute; width: 100%; height: 100%; touch-action: pan-y; cursor: crosshair; }
.trend-area { position: absolute; inset: 0; background: var(--overview-bg); pointer-events: none; }
/* 固定圆点尺寸，避免图表拉伸时圆点变成椭圆。 */
.trend-dots { mask-image: radial-gradient(circle, #000 .85px, transparent 1.25px); mask-size: 5px 5px; }
.trend-dots path { fill: none; stroke: currentColor; stroke-opacity: .15; stroke-linejoin: round; stroke-linecap: round; }
.trend-line { fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.trend-dot { position: absolute; width: 10px; height: 10px; background: currentColor; border: 2px solid var(--overview-bg); border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; }
.trend-guide { stroke: currentColor; stroke-dasharray: .1 5; stroke-width: 2; stroke-linecap: round; opacity: .5; vector-effect: non-scaling-stroke; }
.trend-dot { box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 13%, transparent); }
.trend-empty { flex: 1; display: grid; place-items: center; color: var(--overview-muted); font-size: 13px; min-height: 60px; }
@media (max-width: 920px) {
  .equity-trend { grid-column: 1; grid-row: auto; }
  .trend-plot { min-height: 85px; }
  .trend-caption, .trend-dates { font-size: 11px; }
  h3 { font-size: 12px; }
}
.trend-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
