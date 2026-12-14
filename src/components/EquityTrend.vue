<script setup>
import { computed, ref, watch } from "vue";
import { t } from "../i18n.js";
import { useCurrency } from "../useCurrency.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({ history: { type: Array, default: () => [] } });
const { formatMoney } = useCurrency();
const { numbersHidden, displayNumber } = usePrivacy();
const selected = ref(null);
watch(() => props.history, () => { selected.value = null; });
const points = computed(() => {
  if (!props.history.length) return [];
  const values = props.history.map(item => item.value);
  const low = Math.min(...values), high = Math.max(...values);
  const start = Date.parse(props.history[0].date), end = Date.parse(props.history.at(-1).date);
  return props.history.map(item => ({ ...item,
    x: end === start ? 180 : 6 + (Date.parse(item.date) - start) / (end - start) * 348,
    y: high === low ? 55 : 99 - (item.value - low) / (high - low) * 88
  }));
});
const line = computed(() => points.value.map((point, i) => `${i ? 'L' : 'M'}${point.x},${point.y}`).join(' '));
const area = computed(() => points.value.length > 1 ? `${line.value} L${points.value.at(-1).x},110 L${points.value[0].x},110 Z` : '');
const active = computed(() => selected.value === null ? null : points.value[selected.value]);
const marker = computed(() => active.value ?? points.value.at(-1));
function select(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * 360;
  selected.value = points.value.reduce((nearest, point, index, list) => Math.abs(point.x - x) < Math.abs(list[nearest].x - x) ? index : nearest, 0);
}
function step(direction) {
  selected.value = Math.max(0, Math.min(points.value.length - 1, (selected.value ?? points.value.length - 1) + direction));
}
</script>

<template>
  <div class="equity-trend">
    <div class="trend-caption">
      <h3>{{ t('equityTrend') }}</h3>
      <span v-if="active">{{ displayNumber(active.date.slice(5).replace('-', '.')) }} · {{ displayNumber(formatMoney(active.value)) }}</span>
      <span v-else-if="history.length === 1">{{ t('trendFirstPoint') }}</span>
    </div>
    <div v-if="points.length" class="trend-plot" tabindex="0" role="group" :aria-label="t('trendNavigation')"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.home.prevent="selected = 0"
      @keydown.end.prevent="selected = points.length - 1" @keydown.esc="selected = null"
      @focus="selected = points.length - 1" @blur="selected = null">
      <svg viewBox="0 0 360 110" preserveAspectRatio="none" aria-hidden="true"
        @pointermove="select" @pointerdown="select" @pointerleave="selected = null">
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".2" />
            <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 10 H360 M0 55 H360 M0 100 H360" class="trend-guide grid-lines" />
        <path v-if="area" :d="area" class="trend-area" />
        <path v-if="points.length > 1" :d="line" class="trend-line" />
        <path v-if="active" :d="`M${active.x},2 V108`" class="trend-guide" />
      </svg>
      <span class="trend-dot" :style="{ left: `${marker.x / 360 * 100}%`, top: `${marker.y / 110 * 100}%` }"></span>
      <span class="trend-sr" aria-live="polite">{{ active && !numbersHidden ? `${active.date}: ${formatMoney(active.value)}` : '' }}</span>
    </div>
    <div v-else class="trend-empty">{{ t('trendEmpty') }}</div>
    <div v-if="history.length" class="trend-dates" :class="{ single: history.length === 1 }" aria-hidden="true">
      <span>{{ displayNumber(history[0].date.slice(5).replace('-', '.')) }}</span>
      <span v-if="history.length > 1">{{ displayNumber(history.at(-1).date.slice(5).replace('-', '.')) }}</span>
    </div>
  </div>
</template>

<style scoped>
.equity-trend { grid-column: 2; grid-row: 1 / 3; color: var(--accent); display: flex; flex-direction: column; gap: 6px; }
.trend-caption, .trend-dates { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--overview-muted); font-size: 12px; }
.trend-dates.single { justify-content: center; }
h3 { font-size: 14px; font-weight: 500; }
.trend-plot { position: relative; flex: 1; min-height: 110px; border-radius: 4px; }
svg { position: absolute; width: 100%; height: 100%; touch-action: pan-y; cursor: crosshair; }
.trend-area { fill: url(#trend-fill); }
.trend-line { fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.trend-dot { position: absolute; width: 10px; height: 10px; background: currentColor; border: 2px solid var(--overview-bg); border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; }
.trend-guide { stroke: currentColor; stroke-dasharray: 3 4; opacity: .5; vector-effect: non-scaling-stroke; }
.grid-lines { opacity: .16; }
.trend-empty { flex: 1; display: grid; place-items: center; color: var(--overview-muted); font-size: 13px; min-height: 60px; }
@media (max-width: 920px) {
  .equity-trend { grid-column: 1; grid-row: auto; }
  .trend-plot { min-height: 85px; }
  .trend-caption, .trend-dates { font-size: 11px; }
  h3 { font-size: 12px; }
}
.trend-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
