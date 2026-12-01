<script setup>
import { computed, onMounted, ref } from "vue";
import PortfolioSummary from "./components/PortfolioSummary.vue";
import HoldingsGrid from "./components/HoldingsGrid.vue";
import CashBalances from "./components/CashBalances.vue";
import TradeRecords from "./components/TradeRecords.vue";
import FlexSettings from "./components/FlexSettings.vue";
import { sampleReport } from "./sampleReport.js";

const report = ref(sampleReport);
const fxRate = ref(null);
const costFxRate = ref(localStorage.getItem("costFxRate") || 7.25);
const sortedHoldings = computed(() =>
  [...report.value.holdings].sort((a, b) => Number(b.positionValue) - Number(a.positionValue))
);

async function loadExchangeRate() {
  try {
    const response = await fetch("/api/exchange-rate?base=USD&symbols=CNY");
    if (!response.ok) throw new Error("Exchange rate unavailable");
    const data = await response.json();
    fxRate.value = Number(data.rates?.CNY) || null;
  } catch {
    fxRate.value = null;
  }
}

function applyReport({ holdings = [], cashBalances = [], trades = [] }) {
  report.value = { holdings, cashBalances, trades };
  loadExchangeRate();
}

onMounted(loadExchangeRate);
</script>

<template>
  <main class="phone" aria-label="股票持仓页面">
    <header class="topbar">
      <div class="title">
        <span>Portfolio</span>
        <h1>IBKR Position</h1>
      </div>
      <div class="nav-dot" aria-hidden="true"></div>
    </header>
    <PortfolioSummary
      :holdings="sortedHoldings"
      :cash-balances="report.cashBalances"
      :fx-rate="fxRate"
      :cost-fx-rate="costFxRate"
    />
    <HoldingsGrid :holdings="sortedHoldings" />
    <CashBalances :balances="report.cashBalances" />
    <TradeRecords :trades="report.trades" />
    <FlexSettings v-model:cost-fx-rate="costFxRate" @synced="applyReport" />
  </main>
</template>
