<script setup>
import { computed, nextTick, provide, ref } from "vue";
import PortfolioSummary from "./components/PortfolioSummary.vue";
import HoldingsGrid from "./components/HoldingsGrid.vue";
import TradeRecords from "./components/TradeRecords.vue";
import FlexSettings from "./components/FlexSettings.vue";
import { fetchFrontendStatement } from "./flexClient.js";
import { refreshHistory } from "./refreshHistory.js";
import { proxyOrigin } from "./proxyConfig.js";
import { mergeEquityHistory, readEquityHistory, recordEquity, reportDay, saveEquityHistory } from "./equityHistory.js";
import { readReportCache, saveReportCache } from "./reportCache.js";
import { language, t, toggleLanguage } from "./i18n.js";
import { theme, toggleTheme } from "./theme.js";
import { ArrowRight, CircleAlert, FileChartColumn, Globe, LoaderCircle, Moon, Sun } from "./icons.js";

const storageKey = "totalview.flexCredentials";
const numbersHidden = ref(false);
provide("numbersHidden", numbersHidden);
function readSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    return {
      credentials: {
        token: typeof value?.token === "string" ? value.token.trim() : "",
        queryId: String(value?.queryId || "").trim(),
        fromDate: reportDay(value?.fromDate),
        toDate: reportDay(value?.toDate)
      },
      costRate: localStorage.getItem("costFxRate") || 7.25
    };
  } catch {
    return { credentials: { token: "", queryId: "" }, costRate: 7.25 };
  }
}

const initial = readSettings();
const saved = ref(initial.credentials);
const costFxRate = ref(initial.costRate);
const hasCredentials = computed(() => Boolean(saved.value.token && saved.value.queryId));
const loginOpen = ref(!hasCredentials.value);
const themeTitle = computed(() => t(theme.value === "dark" ? "lightMode" : "darkMode"));
const busy = ref(false);
const error = ref("");
const avatar = ref(null);
const report = ref(null);
const equityHistory = ref([]);
const fxRate = ref(null);
const displayCurrency = ref("USD");
const rateBusy = ref(false);
provide("displayCurrency", displayCurrency);
provide("displayFxRate", fxRate);

function restoreReport(queryId) {
  const cache = readReportCache(queryId);
  report.value = cache?.report ?? null;
  fxRate.value = cache?.fxRate ?? null;
  equityHistory.value = readEquityHistory(queryId);
  displayCurrency.value = "USD";
}
restoreReport(saved.value.queryId);

async function loadExchangeRate() {
  rateBusy.value = true;
  try {
    const response = await fetch(`${proxyOrigin}/fx-rates/latest`, {
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error("Exchange rate unavailable");
    const data = await response.json();
    const rate = Number(data.rates?.CNY);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid exchange rate");
    fxRate.value = rate;
    return data.date || "";
  } catch {
    fxRate.value = null;
    displayCurrency.value = "USD";
    return "";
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
  if (fxRate.value) displayCurrency.value = "CNY";
  else error.value = t("rateFailed");
}

function openAccount() {
  loginOpen.value = true;
  error.value = "";
}

async function closeAccount() {
  loginOpen.value = false;
  error.value = "";
  await nextTick();
  avatar.value?.focus();
}

async function saveSettings(credentials, costRate) {
  try {
    const queryChanged = saved.value.queryId !== credentials.queryId;
    localStorage.setItem(storageKey, JSON.stringify(credentials));
    localStorage.setItem("costFxRate", costRate);
    saved.value = credentials;
    costFxRate.value = costRate;
    if (queryChanged) restoreReport(credentials.queryId);
    await closeAccount();
  } catch {
    error.value = t("saveFailed");
  }
}

async function sync() {
  if (busy.value) return;
  if (!hasCredentials.value) return openAccount();
  const credentials = saved.value;
  const { queryId } = credentials;
  busy.value = true;
  error.value = "";
  try {
    const warnings = new Set();
    equityHistory.value = mergeEquityHistory([...equityHistory.value, ...readEquityHistory(queryId)]);
    function savePoint(data) {
      equityHistory.value = recordEquity([...readEquityHistory(queryId), ...equityHistory.value], data);
      try { saveEquityHistory(queryId, equityHistory.value); }
      catch { warnings.add(t("historySaveFailed")); }
    }
    function showReport(data) {
      report.value = data;
      const next = { ...credentials, fromDate: reportDay(data.fromDate), toDate: reportDay(data.toDate) };
      saved.value = next;
      try { localStorage.setItem(storageKey, JSON.stringify(next)); }
      catch { warnings.add(t("saveFailed")); }
      try { saveReportCache(queryId, data, fxRate.value); }
      catch { /* Retry with the exchange rate below. */ }
    }
    const refreshing = Boolean(report.value);
    const hasPoint = day => equityHistory.value.some(item => item.date === day);
    if (refreshing && !hasPoint(reportDay(report.value.toDate))) savePoint(report.value);
    // Keep an explicitly selected, unqueried range available after editing settings.
    const custom = credentials.toDate && !hasPoint(credentials.toDate)
      && credentials.toDate !== reportDay(report.value?.toDate);
    if (!refreshing || custom) {
      const data = await fetchFrontendStatement(credentials);
      savePoint(data);
      showReport(data);
    }
    if (refreshing) {
      const failures = await refreshHistory(credentials, equityHistory.value, data => {
        savePoint(data);
        if (!custom && data.toDate > report.value.toDate) showReport(data);
      });
      for (const { day, error } of failures) warnings.add(`${day}: ${t(error.code || 'syncFailed')}`);
    }
    const fxDate = await loadExchangeRate();
    if (!fxRate.value) warnings.add(t("rateFailed"));
    try { saveReportCache(queryId, report.value, fxRate.value, fxDate); }
    catch { warnings.add(t("reportSaveFailed")); }
    error.value = [...warnings].join(" · ");
  } catch (cause) {
    error.value = `${cause.stage ? t(cause.stage) : t("syncFailed")}：${cause.code ? t(cause.code) : cause.message}`;
  } finally {
    busy.value = false;
  }
}

</script>

<template>
  <FlexSettings v-if="loginOpen" :saved="saved" :editing="hasCredentials" :cost-rate="costFxRate" :error="error"
    @submit="saveSettings" @close="closeAccount" />
  <main :class="{ landscape: !report }" :aria-label="t('overview')">
    <header class="topbar">
      <div class="topbar-inner page-width">
        <div class="title wordmark">
          <div>
            <h1>{{ t('title') }}</h1>
            <p>{{ t('subtitle') }}</p>
          </div>
        </div>
        <div class="header-actions">
          <button type="button" class="icon-button" :aria-label="themeTitle" :title="themeTitle" :aria-pressed="theme === 'dark'" @click="toggleTheme">
            <Sun v-if="theme === 'dark'" aria-hidden="true" /><Moon v-else aria-hidden="true" />
          </button>
          <button type="button" class="icon-button language-button" :aria-label="language === 'zh' ? 'Switch to English' : '切换为中文'" @click="toggleLanguage">
            <Globe aria-hidden="true" />{{ language === 'zh' ? 'EN' : '中' }}
          </button>
          <button ref="avatar" type="button" class="icon-button account-avatar" :disabled="busy" :aria-label="t('account')" :title="t('account')" @click="openAccount">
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
      </div>
    </header>
    <div v-if="report" class="dashboard page-width">
      <p v-if="error && !loginOpen" class="message" role="alert"><CircleAlert aria-hidden="true" />{{ error }}</p>
      <PortfolioSummary :report="report" :history="equityHistory" :fx-rate="fxRate" :cost-fx-rate="costFxRate"
        :rate-busy="rateBusy" :busy="busy" @currency-toggle="toggleCurrency" @refresh="sync" />
      <HoldingsGrid :holdings="report.holdings" :cash-balances="report.cashBalances" />
      <TradeRecords :trades="report.trades" />
    </div>
    <section v-else class="report-empty" :aria-label="t('noReport')">
      <FileChartColumn class="report-icon" aria-hidden="true" />
      <h2>{{ t('noReport') }}</h2>
      <p v-if="error && !loginOpen" class="message" role="alert">{{ error }}</p>
      <button type="button" class="primary" :disabled="busy" :aria-busy="busy" @click="sync">
        {{ busy ? t('syncing') : t(hasCredentials ? 'loadReport' : 'loginTitle') }}
        <LoaderCircle v-if="busy" class="spinning" aria-hidden="true" /><ArrowRight v-else aria-hidden="true" />
      </button>
    </section>
  </main>
</template>

<style scoped>
main { min-height: 100dvh; }
.page-width { width: min(1100px, 100% - 64px); margin-inline: auto; }
.topbar {
  position: sticky;
  top: 0;
  z-index: 3;
  background: color-mix(in srgb, var(--panel) 94%, transparent);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--line);
}
.topbar-inner, .header-actions { display: flex; align-items: center; }
.topbar-inner { justify-content: space-between; padding-block: 15px; }
.title::before { width: 42px; height: 42px; }
.title h1 { font: inherit; }
.title p { font: 12px/1.5 var(--body-font); margin-top: 2px; color: var(--muted); }
.language-button { padding-inline: 10px; }
.account-avatar { margin-left: 16px; overflow: hidden; border-radius: 50%; background: var(--accent-soft); border: 1px solid var(--line); }
.account-avatar:hover { border-color: var(--accent); }
.account-avatar svg { width: 36px; height: 36px; margin-top: 6px; }
.dashboard { padding-bottom: 56px; }
.dashboard .message { padding-block: 14px; }
.landscape { display: flex; flex-direction: column; }
.report-empty {
  display: grid;
  justify-items: center;
  gap: 18px;
  width: min(400px, 100% - 32px);
  margin: auto;
  padding: 40px 28px;
  border-radius: 16px;
  background: var(--panel);
  box-shadow: var(--shadow);
  text-align: center;
}
.report-icon { width: 38px; height: 38px; color: var(--accent); stroke-width: 1.5; }
.report-empty .primary { margin-top: 6px; }
@media (max-width: 700px) {
  .page-width { width: calc(100% - 32px); }
  .dashboard { padding-bottom: 30px; }
  .topbar-inner { padding-block: 10px; }
  .title { font-size: 19px; gap: 8px; }
  .title::before { width: 36px; height: 36px; }
  .title p { font-size: 11px; }
  .language-button { padding: 0; }
  .language-button .lucide { display: none; }
  .account-avatar { margin-left: 4px; }
}
@media (max-width: 374px) {
  .title::before { display: none; }
  .title p { font-size: 10px; }
}
</style>
