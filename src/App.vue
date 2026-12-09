<script setup>
import { computed, nextTick, provide, ref } from "vue";
import PortfolioSummary from "./components/PortfolioSummary.vue";
import HoldingsGrid from "./components/HoldingsGrid.vue";
import TradeRecords from "./components/TradeRecords.vue";
import FlexSettings from "./components/FlexSettings.vue";
import { fetchFrontendStatement } from "./flexClient.js";
import { sampleReport, sampleEquityHistory } from "./sampleReport.js";
import { readEquityHistory, recordEquity, saveEquityHistory } from "./equityHistory.js";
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
      queryId: String(value?.queryId || "").trim(),
      fromDate: typeof value?.fromDate === "string" ? value.fromDate : "",
      toDate: typeof value?.toDate === "string" ? value.toDate : ""
    };
  } catch {
    return { token: "", queryId: "", fromDate: "", toDate: "" };
  }
}

const modeKey = "totalview.requestMode";
function readRequestMode() {
  try { return ["direct", "frontend"].includes(localStorage.getItem(modeKey)) ? "frontend" : "proxy"; } catch { return "proxy"; }
}
const requestMode = ref(readRequestMode());
function toggleRequestMode() {
  if (busy.value) return;
  const next = requestMode.value === "frontend" ? "proxy" : "frontend";
  try {
    localStorage.setItem(modeKey, next);
    requestMode.value = next;
    error.value = "";
  } catch { error.value = t("saveFailed"); }
}
const saved = ref(readCredentials());
const hasCredentials = computed(() => Boolean(saved.value.token && saved.value.queryId));
const loginOpen = ref(!hasCredentials.value);
const demo = ref(true);
const busy = ref(false);
const error = ref("");
const avatar = ref(null);
const report = ref(sampleReport);
const equityHistory = ref([]);
const visibleHistory = computed(() => demo.value ? sampleEquityHistory : equityHistory.value);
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
    const response = await fetch(requestMode.value === "frontend" ? "/fx-rates/latest?base=USD&symbols=CNY" : "/api/exchange-rate?base=USD&symbols=CNY", { signal: AbortSignal.timeout(30000) });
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
    let data;
    if (requestMode.value === "frontend") {
      data = await fetchFrontendStatement(credentials);
    } else {
    const response = await fetch("/api/flex-statement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials)
    });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.error || `HTTP ${response.status}`);
    }
    data = await response.json();
    }
    demo.value = false;
    report.value = data;
    equityHistory.value = recordEquity(readEquityHistory(credentials.queryId), data);
    try { saveEquityHistory(credentials.queryId, equityHistory.value); }
    catch { error.value = t("historySaveFailed"); }
    if (!await loadExchangeRate()) error.value = [error.value, t("rateFailed")].filter(Boolean).join(" · ");
  } catch (cause) {
    error.value = `${cause.stage ? t(cause.stage) : t("syncFailed")}：${cause.code ? t(cause.code) : cause.message}`;
  } finally {
    busy.value = false;
  }
}

</script>

<template>
  <FlexSettings v-if="loginOpen" :saved="saved" :editing="hasCredentials"
    :cost-rate="costFxRate" :busy="busy" :error="error" :request-mode="requestMode"
    @mode-toggle="toggleRequestMode"
    @submit="saveSettings" @cancel="closeAccount" @skip="skipLogin" />
  <main class="phone" :aria-label="t('overview')">
    <header class="topbar">
      <div class="title">
        <h1 :aria-label="t('title')"><span class="brand-initial">{{ t('title').slice(0, 1) }}</span>{{ t('title').slice(1) }}<span class="brand-period" aria-hidden="true">.</span></h1>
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
          <svg viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
            <!-- Silver-haired gentleman with gold spectacles and a bow tie. -->
            <path fill="#252c40" d="M8 17h8v1h3v1h2v2h1v3H2v-3h1v-2h2v-1h3Z"/>
            <path fill="#ce9978" d="M9 14h6v5H9Z"/>
            <path fill="#edc29a" d="M8 3h8v1h2v3h1v6h-1v2h-2v2H8v-2H6v-2H5V7h1V4h2Z"/>
            <path fill="#b9b9b7" d="M8 1h8v1h2v2h1v5h-2V5H7v4H5V4h1V2h2Z"/>
            <path fill="#f2eee5" d="M8 1h7v1h2v1H9v1H7v2H6V3h2Zm9 3h1v3h-1Z"/>
            <path fill="#d9d7d1" d="M7 6h3v1H7Zm7 0h3v1h-3Z"/>
            <path fill="#ac813a" fill-rule="evenodd" d="M6 7h5v4H6Zm1 1v2h3V8Zm6-1h5v4h-5Zm1 1v2h3V8Z"/>
            <path fill="#d0a652" d="M5 8h1v1H5Zm6 0h2v1h-2Zm7 0h1v1h-1Z"/>
            <path fill="#34313a" d="M8 8h1v1H8Zm7 0h1v1h-1Z"/>
            <path fill="#ce9978" d="M11 10h2v2h-2ZM7 12h2v1H7Zm8 0h2v1h-2Z"/>
            <path fill="#f2eee5" d="M9 12h2v1h2v-1h2v2h-2v1h-2v-1H9Z"/>
            <path fill="#8d6251" d="M11 15h2v1h-2Z"/>
            <path fill="#f4eee5" d="M9 17h6v2h-1v5h-4v-5H9Z"/>
            <path fill="#46516b" d="M7 18h1l2 6H7l-1-3h2Zm9 0h1l-1 3h2l-1 3h-3Z"/>
            <path fill="#d4ad60" d="M9 18h1v1h4v-1h1v3h-1v-1h-4v1H9Z"/>
            <path fill="#a6803e" d="M11 19h2v1h-2Z"/>
            <path fill="#f2eee5" d="M17 21h3v1h-3Z"/>
          </svg>
        </button>
      </div>
    </header>
    <div class="report-tools">
      <p v-if="error && !loginOpen" role="alert">{{ error }}</p>
    </div>
    <PortfolioSummary :holdings="sortedHoldings" :cash-balances="report?.cashBalances || []"
      :history="visibleHistory"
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
