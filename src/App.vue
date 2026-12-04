<script setup>
import { computed, nextTick, onMounted, ref } from "vue";
import PortfolioSummary from "./components/PortfolioSummary.vue";
import HoldingsGrid from "./components/HoldingsGrid.vue";
import CashBalances from "./components/CashBalances.vue";
import TradeRecords from "./components/TradeRecords.vue";
import FlexSettings from "./components/FlexSettings.vue";
import { sampleReport } from "./sampleReport.js";

const storageKey = "totalview.flexCredentials";
function readCredentials() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    return {
      token: typeof value?.token === "string" ? value.token.trim() : "",
      queryId: String(value?.queryId || "").trim()
    };
  } catch {
    return { token: "", queryId: "" };
  }
}

const saved = ref(readCredentials());
const hasCredentials = computed(() => Boolean(saved.value.token && saved.value.queryId));
const loginOpen = ref(!hasCredentials.value);
const demo = ref(!hasCredentials.value);
const busy = ref(false);
const error = ref("");
const avatar = ref(null);
const report = ref(demo.value ? sampleReport : null);
const fxRate = ref(demo.value ? 7.2 : null);
const costFxRate = ref(localStorage.getItem("costFxRate") || 7.25);
const sortedHoldings = computed(() =>
  [...(report.value?.holdings || [])].sort((a, b) => Number(b.positionValue) - Number(a.positionValue))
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

function openAccount() {
  saved.value = readCredentials();
  loginOpen.value = true;
  error.value = "";
}

async function closeAccount() {
  loginOpen.value = false;
  error.value = "";
  await nextTick();
  avatar.value?.focus();
}

async function skipLogin() {
  report.value = sampleReport;
  fxRate.value = 7.2;
  demo.value = true;
  await closeAccount();
}

async function sync(credentials, costRate) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const response = await fetch("/api/flex-statement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials)
    });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.error || `HTTP ${response.status}`);
    }
    const data = await response.json();
    if (costRate !== undefined) {
      localStorage.setItem(storageKey, JSON.stringify(credentials));
      localStorage.setItem("costFxRate", costRate);
      saved.value = credentials;
      costFxRate.value = costRate;
      await closeAccount();
    }
    demo.value = false;
    report.value = data;
    loadExchangeRate();
  } catch (cause) {
    error.value = `同步失败：${cause.message}`;
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  if (hasCredentials.value) sync(saved.value);
});
</script>

<template>
  <FlexSettings v-if="loginOpen" :saved="saved" :editing="hasCredentials"
    :cost-rate="costFxRate" :busy="busy" :error="error"
    @submit="sync" @cancel="closeAccount" @skip="skipLogin" />
  <main class="phone" aria-label="股票持仓页面">
    <header class="topbar">
      <div class="title">
        <span>Portfolio</span>
        <h1>IBKR Position</h1>
      </div>
      <button ref="avatar" type="button" class="nav-dot account-avatar" :disabled="busy" aria-label="查看和修改账户凭据" @click="openAccount">
        <span aria-hidden="true"></span>
      </button>
    </header>
    <div class="report-tools">
      <span v-if="demo" class="demo-label">模拟数据</span>
      <p v-if="error && !loginOpen" role="alert">{{ error }}</p>
      <button v-if="!demo" type="button" :disabled="busy" @click="sync(saved)">{{ busy ? '同步中…' : '刷新持仓' }}</button>
    </div>
    <template v-if="report">
      <PortfolioSummary :holdings="sortedHoldings" :cash-balances="report.cashBalances"
        :fx-rate="fxRate" :cost-fx-rate="costFxRate" />
      <HoldingsGrid :holdings="sortedHoldings" />
      <CashBalances :balances="report.cashBalances" />
      <TradeRecords :trades="report.trades" />
    </template>
  </main>
</template>
