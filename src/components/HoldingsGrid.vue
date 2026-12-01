<script setup>
import { cardStyle, formatCurrency, formatNumber, formatPercent } from "../format.js";

defineProps({ holdings: Array });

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

  <section class="grid" aria-label="股票卡片">
    <article
      v-for="(holding, index) in holdings"
      :key="holding.symbol"
      class="card holding"
      :class="profitAmount(holding) >= 0 ? 'up' : 'down'"
      :style="cardStyle(index)"
    >
      <div class="stock-head">
        <div class="mini-logo">{{ holding.symbol.slice(0, 1) }}</div>
        <div class="change">{{ formatSignedCurrency(profitAmount(holding)) }}</div>
      </div>
      <div class="name">{{ holding.symbol }}</div>
      <div class="code">IBKR · {{ formatNumber(holding.markPrice, 2) }}</div>
      <div class="value">{{ formatCurrency(holding.positionValue) }}</div>
      <div class="meta">
        <span>{{ formatNumber(holding.quantity) }} 股</span>
        <span>{{ formatPercent(holding.weight) }}</span>
      </div>
    </article>
  </section>
</template>
