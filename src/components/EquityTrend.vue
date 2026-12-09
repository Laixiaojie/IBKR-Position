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
    <div v-if="active || history.length === 1" class="trend-caption">
      <span v-if="active">{{ displayNumber(active.date.slice(5).replace('-', '.')) }} · {{ displayNumber(formatMoney(active.value)) }}</span>
      <span v-else-if="history.length === 1">{{ t('trendFirstPoint') }}</span>
    </div>
    <div v-if="points.length" class="trend-plot" tabindex="0" role="group" :aria-label="t('trendNavigation')"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.home.prevent="selected = 0"
      @keydown.end.prevent="selected = points.length - 1" @keydown.esc="selected = null"
      @focus="selected = points.length - 1" @blur="selected = null">
      <svg viewBox="0 0 360 110" preserveAspectRatio="none" aria-hidden="true"
        @pointermove="select" @pointerdown="select" @pointerleave="selected = null">
        <path v-if="area" :d="area" class="trend-area" />
        <path v-if="points.length > 1" :d="line" class="trend-line" />
        <circle :cx="points.at(-1).x" :cy="points.at(-1).y" r="2.5" class="trend-end" />
        <template v-if="active">
          <path :d="`M${active.x},2 V108`" class="trend-guide" />
          <circle :cx="active.x" :cy="active.y" r="3" class="trend-active" />
        </template>
      </svg>
      <span class="trend-sr" aria-live="polite">{{ active && !numbersHidden ? `${active.date}: ${formatMoney(active.value)}` : '' }}</span>
    </div>
    <div v-else class="trend-empty">{{ t('trendEmpty') }}</div>
    <div v-if="history.length" class="trend-dates" aria-hidden="true">
      <span>{{ displayNumber(history[0].date.slice(5).replace('-', '.')) }}</span>
      <span v-if="history.length > 1">{{ displayNumber(history.at(-1).date.slice(5).replace('-', '.')) }}</span>
    </div>
  </div>
</template>

<style scoped>
.equity-trend { position: relative; color: var(--overview-accent); }
.trend-caption, .trend-dates { display: flex; justify-content: space-between; gap: 8px; color: var(--overview-muted); font-size: 10px; line-height: 1.4; font-variant-numeric: tabular-nums; }
.trend-caption { position: absolute; right: 0; bottom: 22px; z-index: 1; pointer-events: none; }
.trend-plot { position: relative; border-radius: 4px; }
.trend-plot:focus-visible { outline: 1px solid var(--overview-accent); outline-offset: 3px; }
svg { display: block; width: 100%; height: 110px; touch-action: pan-y; }
.trend-area { fill: currentColor; opacity: .045; }
.trend-line { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; opacity: .28; vector-effect: non-scaling-stroke; }
.trend-end { fill: currentColor; opacity: .4; }
.trend-guide { stroke: currentColor; stroke-width: 1; stroke-dasharray: 2 3; opacity: .22; }
.trend-active { fill: var(--overview-ink); }
.trend-dates { font-size: 9px; margin-top: 3px; }
.trend-empty { height: 126px; display: grid; align-items: end; padding-bottom: 10px; color: var(--overview-muted); font-size: 11px; }
.trend-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
