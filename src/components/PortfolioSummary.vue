<script setup>
import { computed } from "vue";
import { cardStyle, formatCurrency, formatNumber } from "../format.js";

const props = defineProps({
  holdings: Array,
  cashBalances: Array,
  fxRate: Number,
  costFxRate: [Number, String]
});

const portfolioValue = computed(() => {
  const positions = props.holdings.reduce((sum, item) => sum + (Number(item.positionValue) || 0), 0);
  return positions + (Number(props.cashBalances[0]?.netCashBalanceSLB) || 0);
});
const cnyProfit = computed(() =>
  props.fxRate ? portfolioValue.value * (props.fxRate - (Number(props.costFxRate) || 7.25)) : 0
);
const heroTickerItems = computed(() => {
  const items = props.holdings.slice(0, 8).map((holding, index) => ({
    symbol: holding.symbol,
    index,
    key: `${holding.symbol}-${index}`
  }));
  return [...items, ...items.map(item => ({ ...item, key: item.key + "-repeat" }))];
});
</script>

<template>
  <section class="hero" aria-label="持仓股票轮播展示">
    <div class="hero-topline">
      <span>Live allocation</span>
      <span class="hero-status" aria-hidden="true"></span>
    </div>
    <div class="hero-mast">
      <div class="hero-label">Total Equity</div>
      <b class="hero-value">{{ formatCurrency(portfolioValue) }}</b>
      <div class="hero-stats">
        <div class="hero-stat">
          <small>Reference FX</small>
          <b>{{ fxRate ? `USD/CNY = ${formatNumber(fxRate, 4)}` : "Loading..." }}</b>
        </div>
        <div class="hero-stat">
          <small>CNY P/L ( cost: {{costFxRate}} )</small>
          <b>{{ (cnyProfit >= 0 ? "CNY +" : "CNY ") + formatNumber(cnyProfit, 2) }}</b>
        </div>
        <span>持仓股票</span>
      </div>
    </div>
    <div class="ticker-window" aria-label="Holding ticker">
      <div class="ticker-track">
        <article
          v-for="item in heroTickerItems"
          :key="item.key"
          class="ticker-card"
          :style="cardStyle(item.index)"
        >
          <strong>{{ item.symbol }}</strong>
        </article>
      </div>
    </div>
  </section>
</template>
