<script setup>
import { computed, nextTick, provide, ref } from "vue";
import PortfolioSummary from "./components/PortfolioSummary.vue";
import HoldingsGrid from "./components/HoldingsGrid.vue";
import TradeRecords from "./components/TradeRecords.vue";
import FlexSettings from "./components/FlexSettings.vue";
import { sampleReport } from "./sampleReport.js";
import { language, t, toggleLanguage } from "./i18n.js";
import { theme, toggleTheme } from "./theme.js";

const storageKey = "totalview.flexCredentials";
const numbersHidden = ref(false);
provide("numbersHidden", numbersHidden);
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
const demo = ref(true);
const busy = ref(false);
const error = ref("");
const avatar = ref(null);
const report = ref(sampleReport);
const fxRate = ref(7.2);
const displayCurrency = ref("USD");
const rateBusy = ref(false);
const fxDate = ref("");
provide("displayCurrency", displayCurrency);
provide("displayFxRate", fxRate);
const costFxRate = ref(localStorage.getItem("costFxRate") || 7.25);
const sortedHoldings = computed(() =>
  [...(report.value?.holdings || [])].sort((a, b) => Number(b.positionValue) - Number(a.positionValue))
);

async function loadExchangeRate() {
  rateBusy.value = true;
  try {
    const response = await fetch("/api/exchange-rate?base=USD&symbols=CNY");
    if (!response.ok) throw new Error("Exchange rate unavailable");
    const data = await response.json();
    const rate = Number(data.rates?.CNY);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid exchange rate");
    fxRate.value = rate;
    fxDate.value = data.date || "";
    return true;
  } catch {
    fxRate.value = null;
    fxDate.value = "";
    return false;
  } finally {
    rateBusy.value = false;
  }
}

function toggleCurrency() {
  if (rateBusy.value || busy.value) return;
  if (displayCurrency.value === "CNY") {
    displayCurrency.value = "USD";
    return;
  }
  error.value = "";
  if (Number.isFinite(fxRate.value) && fxRate.value > 0) displayCurrency.value = "CNY";
  else error.value = t("rateFailed");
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
  fxDate.value = "";
  displayCurrency.value = "USD";
  demo.value = true;
  await closeAccount();
}

async function saveSettings(credentials, costRate) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(credentials));
    localStorage.setItem("costFxRate", costRate);
    saved.value = credentials;
    costFxRate.value = costRate;
    await closeAccount();
  } catch {
    error.value = t("saveFailed");
  }
}

async function sync(credentials) {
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
    demo.value = false;
    report.value = data;
    if (!await loadExchangeRate()) error.value = t("rateFailed");
  } catch (cause) {
    error.value = `${t("syncFailed")}：${cause.message}`;
  } finally {
    busy.value = false;
  }
}

</script>

<template>
  <FlexSettings v-if="loginOpen" :saved="saved" :editing="hasCredentials"
    :cost-rate="costFxRate" :busy="busy" :error="error"
    @submit="saveSettings" @cancel="closeAccount" @skip="skipLogin" />
  <main class="phone" :aria-label="t('overview')">
    <header class="topbar">
      <div class="title">
        <h1>{{ t('title') }}<span class="brand-period">.</span></h1>
        <p>{{ t('subtitle') }}</p>
      </div>
      <div class="header-actions">
        <button type="button" class="theme-button" :aria-label="t(theme === 'dark' ? 'lightMode' : 'darkMode')"
          :title="t(theme === 'dark' ? 'lightMode' : 'darkMode')" :aria-pressed="theme === 'dark'" @click="toggleTheme">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <template v-if="theme === 'dark'"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></template>
            <path v-else d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z" />
          </svg>
        </button>
        <button type="button" class="language-button" :aria-label="language === 'zh' ? 'Switch to English' : '切换为中文'" @click="toggleLanguage">{{ language === 'zh' ? 'EN' : '中' }}</button>
        <button ref="avatar" type="button" class="nav-dot account-avatar" :disabled="busy" :aria-label="t('account')" @click="openAccount">
          <svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true">
            <path fill="#294e3d" d="M1 1h1v1H1zM5 1h1v1H5zM2 2h3v1H2zM1 3h5v1H1zM1 4h1v1H1zM5 4h1v1H5zM2 5h3v1H2z"/>
            <path fill="#d29268" d="M3 1h1v1H3zM3 4h1v1H3z"/>
          </svg>
        </button>
      </div>
    </header>
    <div class="report-tools">
      <p v-if="error && !loginOpen" role="alert">{{ error }}</p>
    </div>
    <PortfolioSummary :holdings="sortedHoldings" :cash-balances="report?.cashBalances || []"
      :fx-rate="fxRate" :cost-fx-rate="costFxRate" :ready="Boolean(report)"
      :to-date="report?.toDate"
      :demo="demo"
      :rate-busy="rateBusy"  @currency-toggle="toggleCurrency"
      :can-refresh="Boolean(saved.token)" :busy="busy" @refresh="hasCredentials ? sync(saved) : openAccount()" />
    <template v-if="report">
      <HoldingsGrid :holdings="sortedHoldings" :cash-balances="report.cashBalances" />
      <TradeRecords :trades="report.trades" />
    </template>
  </main>
</template>
