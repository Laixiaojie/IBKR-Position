<script setup>
import { computed, provide, ref } from "vue";
import PortfolioSummary from "./components/PortfolioSummary.vue";
import HoldingsGrid from "./components/HoldingsGrid.vue";
import TradeRecords from "./components/TradeRecords.vue";
import FlexSettings from "./components/FlexSettings.vue";
import { fetchFrontendStatement } from "./flexClient.js";
import { refreshHistory } from "./refreshHistory.js";
import { fetchExchangeRates, withHkdFallback } from "./exchangeRates.js";
import { mergeEquityHistory, normalizeTrendDays, readEquityHistory, recordEquity, reportDay, saveEquityHistory } from "./equityHistory.js";
import { readReportCache, saveReportCache } from "./reportCache.js";
import { normalizeOverviewPalette } from "./overviewPalette.js";
import { language, setLanguage, t, toggleLanguage } from "./i18n.js";
import { setTheme, theme, toggleTheme } from "./theme.js";
import { ArrowRight, CircleAlert, FileChartColumn, Globe, LoaderCircle, Moon, Settings, Sun } from "./icons.js";

const storageKey = "totalview.flexCredentials";
const trendDaysKey = "totalview.trendDays";
const overviewPaletteKey = "totalview.overviewPalette";
// 趋势天数和配色全局共用，排除哪些现金币种则按查询模板分别保存。
const exclusionsKey = queryId => `totalview.excludedCash.v1.${encodeURIComponent(queryId)}`;
const numbersHidden = ref(false);
provide("numbersHidden", numbersHidden);
const replaceNumbers = ref(false);
provide("replaceNumbers", replaceNumbers);

// 首屏只读本地设置。存储不可用时以未配置状态启动，让用户仍能打开设置。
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
      costRate: localStorage.getItem("costFxRate") || 7.25,
      trendDays: localStorage.getItem(trendDaysKey),
      overviewPalette: localStorage.getItem(overviewPaletteKey)
    };
  } catch {
    return { credentials: { token: "", queryId: "" }, costRate: 7.25 };
  }
}

const initial = readSettings();
const saved = ref(initial.credentials);
const costFxRate = ref(initial.costRate);
const trendDays = ref(normalizeTrendDays(initial.trendDays));
const overviewPalette = ref(normalizeOverviewPalette(initial.overviewPalette));
const hasCredentials = computed(() => Boolean(saved.value.token && saved.value.queryId));
const settingsView = ref(hasCredentials.value ? null : 'connect');
const themeTitle = computed(() => t(theme.value === "dark" ? "lightMode" : "darkMode"));
const busy = ref(false);
const error = ref("");
const settingsButton = ref(null);
const loadButton = ref(null);
const topbar = ref(null);
const report = ref(null);
const equityHistory = ref([]);
const excludedCurrencies = ref([]);
const quotes = ref({});
const fxRate = computed(() => quotes.value['USD/CNY']?.rate ?? null);
// 仅为展示补齐同日港币折算值，报表缓存仍使用原始数据。
const displayReport = computed(() => withHkdFallback(report.value, quotes.value));
const displayCurrency = ref("USD");
const rateBusy = ref(false);
provide("displayCurrency", displayCurrency);
provide("displayFxRate", fxRate);

// 启动或切换查询模板时一并恢复报表、报价、历史和现金开关，避免沿用上个模板的数据。
function restoreReport(queryId) {
  replaceNumbers.value = false;
  const cache = readReportCache(queryId);
  report.value = cache?.report ?? null;
  quotes.value = cache?.quotes ?? {};
  equityHistory.value = readEquityHistory(queryId);
  excludedCurrencies.value = [];
  try {
    const codes = JSON.parse(localStorage.getItem(exclusionsKey(queryId)));
    if (Array.isArray(codes)) {
      excludedCurrencies.value = [...new Set(codes.filter(code => typeof code === 'string' && /^[A-Z]{3}$/.test(code)))];
    }
  } catch {}
  displayCurrency.value = "USD";
}
restoreReport(saved.value.queryId);

// 只改变净值计算中要排除的币种，不删除现金卡片，也不改写历史快照。
function toggleCash(symbol) {
  const codes = excludedCurrencies.value;
  excludedCurrencies.value = codes.includes(symbol) ? codes.filter(code => code !== symbol) : [...codes, symbol];
  try { localStorage.setItem(exclusionsKey(saved.value.queryId), JSON.stringify(excludedCurrencies.value)); }
  catch { error.value = t('saveFailed'); }
}

// 切换显示币种只用已有报价；缺少美元兑人民币汇率时保留美元并提示用户。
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

// 首次连接只填写凭据，齿轮始终进入完整设置。关闭后将焦点还给对应入口。
let fromGear = false;
function openSettings(view) {
  fromGear = view === 'settings';
  settingsView.value = view;
  error.value = "";
}

function closeSettings() {
  settingsView.value = null;
  error.value = "";
}

function restoreFocus() {
  const target = fromGear ? settingsButton.value : loadButton.value ?? settingsButton.value;
  target?.focus({ preventScroll: true });
}

// 保存设置本身不发起查询。只有模板 ID 改变时才重新加载对应的本地报表。
function saveSettings(credentials, preferences) {
  try {
    const queryChanged = saved.value.queryId !== credentials.queryId;
    localStorage.setItem(storageKey, JSON.stringify(credentials));
    if (preferences) {
      const { costRate, days, palette, appearance, locale } = preferences;
      localStorage.setItem("costFxRate", costRate);
      localStorage.setItem(trendDaysKey, days);
      localStorage.setItem(overviewPaletteKey, palette);
      costFxRate.value = costRate;
      trendDays.value = days;
      overviewPalette.value = palette;
      setTheme(appearance);
      setLanguage(locale);
    }
    saved.value = credentials;
    if (queryChanged) restoreReport(credentials.queryId);
    closeSettings();
  } catch {
    error.value = t("saveFailed");
  }
}

// 手动同步：无报表时查询设置中的区间，已有报表时刷新并补查近期历史。
async function sync() {
  if (busy.value) return;
  if (!hasCredentials.value) return openSettings('connect');
  const credentials = saved.value;
  const { queryId } = credentials;
  busy.value = true;
  error.value = "";
  try {
    const warnings = new Set();
    equityHistory.value = mergeEquityHistory([...equityHistory.value, ...readEquityHistory(queryId)]);
    // 每取回一天就合并最新的本地历史。写入失败只提示一次，已算出的净值仍可展示。
    function savePoint(data) {
      equityHistory.value = recordEquity([...readEquityHistory(queryId), ...equityHistory.value], withHkdFallback(data, quotes.value));
      try { saveEquityHistory(queryId, equityHistory.value); }
      catch { warnings.add(t("historySaveFailed")); }
    }
    // 只有选作当前报表的结果才更新页面、设置中的日期和报表缓存。
    function showReport(data) {
      report.value = data;
      const next = { ...credentials, fromDate: reportDay(data.fromDate), toDate: reportDay(data.toDate) };
      saved.value = next;
      try { localStorage.setItem(storageKey, JSON.stringify(next)); }
      catch { warnings.add(t("saveFailed")); }
      try { saveReportCache(queryId, data, quotes.value); }
      catch { warnings.add(t("reportSaveFailed")); }
    }
    const refreshing = Boolean(report.value);
    // 按标准化后的截止日判断是否补录，零净值也算已有记录。
    const hasPoint = day => equityHistory.value.some(item => item.date === day);
    if (refreshing && !hasPoint(reportDay(report.value.toDate))) savePoint(report.value);
    // 设置中指定了尚未记录的新截止日时，先查该区间，补查历史时也保留这份报表。
    const custom = credentials.toDate && !hasPoint(credentials.toDate)
      && credentials.toDate !== reportDay(report.value?.toDate);
    rateBusy.value = true;
    const [initialReport, rates] = await Promise.all([
      !refreshing || custom ? fetchFrontendStatement(credentials) : null,
      fetchExchangeRates()
    ]);
    quotes.value = rates;
    rateBusy.value = false;
    if (!fxRate.value) {
      displayCurrency.value = 'USD';
      warnings.add(t('rateFailed'));
    }
    if (initialReport) {
      savePoint(initialReport);
      showReport(initialReport);
    }
    if (refreshing) {
      const failures = await refreshHistory(credentials, equityHistory.value, data => {
        savePoint(data);
        // 自定义查询优先保留用户选定的区间；普通刷新也不让较早的补查结果覆盖当前报表。
        if (!custom && data.toDate >= report.value.toDate) showReport(data);
      }, { refreshedDay: custom ? reportDay(report.value.toDate) : undefined });
      for (const { day, error } of failures) warnings.add(`${day}: ${t(error.code || 'syncFailed')}`);
    }
    // 即使本轮没有换掉当前报表，也要让下次打开页面时能恢复本轮的报价。
    if (refreshing && !initialReport) {
      try { saveReportCache(queryId, report.value, rates); }
      catch { warnings.add(t('reportSaveFailed')); }
    }
    error.value = [...warnings].join(" · ");
  } catch (cause) {
    error.value = `${cause.stage ? t(cause.stage) : t("syncFailed")}：${cause.code ? t(cause.code) : cause.message}`;
  } finally {
    rateBusy.value = false;
    busy.value = false;
  }
}

</script>

<template>
  <Transition name="settings" @after-leave="restoreFocus">
    <FlexSettings v-if="settingsView" :saved="saved" :setup-only="settingsView === 'connect'" :cost-rate="costFxRate" :error="error"
      :trend-days="trendDays" :overview-palette="overviewPalette" @submit="saveSettings" @close="closeSettings" />
  </Transition>
  <main :class="{ landscape: !report }" :aria-label="t('overview')">
    <header ref="topbar" class="topbar">
      <div class="topbar-inner page-width">
        <div class="title wordmark">
          <img src="/journal.svg?v=6" alt="" width="42" height="42">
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
          <button ref="settingsButton" type="button" class="icon-button" :disabled="busy" aria-haspopup="dialog"
            :aria-label="t('settings')" :title="t('settings')" @click="openSettings('settings')">
            <Settings aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
    <div v-if="report" class="dashboard page-width">
      <p v-if="error && !settingsView" class="message" role="alert"><CircleAlert aria-hidden="true" />{{ error }}</p>
      <PortfolioSummary :key="saved.queryId" :topbar="topbar" :report="displayReport" :history="equityHistory" :fx-rate="fxRate" :cost-fx-rate="costFxRate"
        :excluded-currencies="excludedCurrencies" :overview-palette="overviewPalette"
        :trend-days="trendDays" :rate-busy="rateBusy" :busy="busy" @currency-toggle="toggleCurrency" @refresh="sync" />
      <HoldingsGrid :key="`holdings:${saved.queryId}`" :holdings="report.holdings" :cash-balances="displayReport.cashBalances"
        :quotes="quotes"
        :excluded-currencies="excludedCurrencies" @toggle-cash="toggleCash" />
      <TradeRecords :trades="report.trades" :report-date="report.toDate" />
    </div>
    <section v-else class="report-empty" :aria-label="t('noReport')">
      <FileChartColumn class="report-icon" aria-hidden="true" />
      <h2>{{ t('noReport') }}</h2>
      <p v-if="error && !settingsView" class="message" role="alert">{{ error }}</p>
      <button ref="loadButton" type="button" class="primary" :disabled="busy" :aria-busy="busy" @click="sync">
        {{ busy ? t('syncing') : t(hasCredentials ? 'loadReport' : 'loginTitle') }}
        <LoaderCircle v-if="busy" class="spinning" aria-hidden="true" /><ArrowRight v-else aria-hidden="true" />
      </button>
    </section>
  </main>
</template>

<style scoped>
main { min-height: 100dvh; --page-gutter: max(32px, (100% - 1100px) / 2); }
.page-width { margin-inline: var(--page-gutter); }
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
.title img { flex-shrink: 0; }
.header-actions { flex-shrink: 0; }
.title h1 { font: inherit; }
.title p { font: 12px/1.5 var(--body-font); margin-top: 2px; color: var(--muted); }
.language-button { padding-inline: 10px; }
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
  main { --page-gutter: 16px; }
  .dashboard { padding-bottom: 30px; }
  .topbar-inner { padding-block: 10px; }
  .title { font-size: 19px; gap: 8px; }
  .title img { width: 36px; height: 36px; }
  .title p { font-size: 11px; }
  .language-button { padding: 0; }
  .language-button .lucide { display: none; }
}
@media (max-width: 374px) {
  .title { font-size: 17px; gap: 5px; }
  .title p { font-size: 10px; }
}
@media (max-width: 344px) {
  .title { font-size: 16px; }
  .title img { width: 30px; height: 30px; }
  .title p { display: none; }
}
</style>
