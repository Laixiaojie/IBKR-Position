<script setup>
import { computed } from "vue";
import { formatCurrency, formatNumber } from "../format.js";

const props = defineProps({
  holdings: Array,
  cashBalances: Array,
  fxRate: Number,
  costFxRate: [Number, String],
  canRefresh: Boolean,
  busy: Boolean,
  ready: { type: Boolean, default: true }
});
defineEmits(["refresh"]);

const portfolioValue = computed(() => {
  const positions = props.holdings.reduce((sum, item) => sum + (Number(item.positionValue) || 0), 0);
  return positions + (Number(props.cashBalances[0]?.netCashBalanceSLB) || 0);
});
const cnyProfit = computed(() =>
  props.fxRate ? portfolioValue.value * (props.fxRate - (Number(props.costFxRate) || 7.25)) : 0
);
</script>

<template>
  <section class="hero" aria-label="资产总览">
    <div class="hero-topline">
      <span>Live allocation</span>
      <button v-if="canRefresh" type="button" class="refresh-button" :disabled="busy"
        :aria-label="busy ? '正在同步持仓' : '刷新持仓'" :title="busy ? '正在同步…' : '刷新持仓'"
        @click="$emit('refresh')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :class="{ spinning: busy }">
          <path d="M20 7v5h-5M4 17v-5h5M6.1 6.1A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.9 5.9" />
        </svg>
      </button>
    </div>
    <div class="hero-mast">
      <div class="hero-label">Total Equity</div>
      <b class="hero-value">{{ ready ? formatCurrency(portfolioValue) : '—' }}</b>
      <div class="hero-stats">
        <div class="hero-stat">
          <small>Reference FX</small>
          <b>{{ fxRate ? `USD/CNY = ${formatNumber(fxRate, 4)}` : "—" }}</b>
        </div>
        <div class="hero-stat">
          <small>CNY P/L ( cost: {{costFxRate}} )</small>
          <b>{{ ready && fxRate ? (cnyProfit >= 0 ? "CNY +" : "CNY ") + formatNumber(cnyProfit, 2) : '—' }}</b>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.refresh-button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -14px -12px -14px 0;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #c4d3c1;
  cursor: pointer;
}
.refresh-button:enabled:hover { background: #ffffff0d; color: var(--text); }
.refresh-button:focus-visible { outline: 2px solid var(--green); outline-offset: -2px; }
.refresh-button:disabled { opacity: .5; cursor: wait; }
.refresh-button svg { width: 19px; height: 19px; }
.spinning { animation: refresh-spin 1s linear infinite; }
@keyframes refresh-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinning { animation: none; } }
</style>
