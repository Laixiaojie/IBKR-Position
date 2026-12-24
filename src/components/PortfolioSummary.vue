<script setup>
import { computed } from "vue";
import EquityTrend from "./EquityTrend.vue";
import { t } from "../i18n.js";
import { CalendarDays, DollarSign, Eye, EyeOff, JapaneseYen, LoaderCircle, RefreshCw } from "../icons.js";
import { equityChange, portfolioEquity, reportDay } from "../equityHistory.js";
import { formatNumber, numeric, signed } from "../format.js";
import { useCurrency } from "../useCurrency.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({
  report: { type: Object, required: true },
  history: Array,
  trendDays: Number,
  fxRate: Number,
  costFxRate: [Number, String],
  rateBusy: Boolean,
  busy: Boolean
});
defineEmits(["refresh", "currency-toggle"]);
const { currency, formatMoney } = useCurrency();
const { numbersHidden, displayNumber } = usePrivacy();
const currencyTitle = computed(() => t(props.rateBusy ? "loadingRate" : currency.value === "USD" ? "toCny" : "toUsd"));
const privacyTitle = computed(() => t(numbersHidden.value ? "show" : "hide"));
const refreshTitle = computed(() => t(props.busy ? "syncing" : "refresh"));
const reportDate = computed(() => reportDay(props.report.toDate).replaceAll("-", "."));
const equity = computed(() => portfolioEquity(props.report));
const dailyChange = computed(() => equityChange(props.history, props.report));
// 仅截取折线图最近有记录的日期，今日盈亏仍用完整历史查找前一条记录。
const trendHistory = computed(() => props.history.slice(-props.trendDays));
const costRate = computed(() => numeric(props.costFxRate));
const fxProfit = computed(() => {
  if (!props.fxRate || costRate.value <= 0) return null;
  const cnyProfit = equity.value * (props.fxRate - costRate.value);
  return currency.value === "CNY" ? cnyProfit : cnyProfit / props.fxRate;
});
</script>

<template>
  <section class="overview" :aria-label="t('overview')">
    <header>
      <div class="report-date"><CalendarDays aria-hidden="true" />{{ t('asOf') }} {{ displayNumber(reportDate) }}</div>
      <div class="actions">
        <button type="button" class="icon-button" :disabled="busy" :aria-busy="rateBusy"
          :aria-label="currencyTitle" :title="currencyTitle" @click="$emit('currency-toggle')">
          <LoaderCircle v-if="rateBusy" class="spinning" aria-hidden="true" />
          <DollarSign v-else-if="currency === 'USD'" aria-hidden="true" /><JapaneseYen v-else aria-hidden="true" />
        </button>
        <button type="button" class="icon-button" :aria-pressed="numbersHidden" :aria-label="privacyTitle"
          :title="privacyTitle" @click="numbersHidden = !numbersHidden">
          <EyeOff v-if="numbersHidden" aria-hidden="true" /><Eye v-else aria-hidden="true" />
        </button>
        <button type="button" class="icon-button" :disabled="busy" :aria-busy="busy"
          :aria-label="refreshTitle" :title="refreshTitle" @click="$emit('refresh')">
          <RefreshCw :class="{ spinning: busy }" aria-hidden="true" />
        </button>
      </div>
    </header>
    <div class="overview-body">
      <div class="equity">
        <h2>{{ t('equity') }} <span>{{ currency }}</span></h2>
        <strong>{{ displayNumber(formatMoney(equity).replace(/([$¥])/, '$1\u202f')) }}</strong>
      </div>
      <EquityTrend :history="trendHistory" />
      <dl>
        <div>
          <dt :title="t('dailyProfitNote')">{{ t('dailyProfit') }}</dt>
          <dd>{{ displayNumber(signed(dailyChange?.amount, formatMoney)) }}</dd>
          <dd v-if="dailyChange">{{ t('comparedWith') }} {{ displayNumber(dailyChange.previousDate.replaceAll('-', '.')) }}</dd>
          <dd v-else>{{ t('noPreviousEquity') }}</dd>
        </div>
        <div>
          <dt>{{ t('costFx') }}</dt>
          <dd>{{ displayNumber(costRate > 0 ? formatNumber(costRate) : '—') }}</dd>
          <dd>USD / CNY</dd>
        </div>
        <div>
          <dt>{{ t('fxProfit') }} <span>{{ currency }}</span></dt>
          <dd>{{ displayNumber(signed(fxProfit, value => formatNumber(value, 2))) }}</dd>
          <dd>{{ t('fxNote') }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<style scoped>
.overview { padding-top: 14px; }
header, .report-date, .actions { display: flex; align-items: center; }
header { justify-content: space-between; margin: 0 -12px 14px 0; }
.report-date { gap: 8px; font-size: 13px; color: var(--overview-muted); }
.report-date .lucide { width: 16px; }
.icon-button { color: var(--accent); }
.icon-button:enabled:hover { background: color-mix(in srgb, var(--surface) 52%, transparent); }
.overview-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 6%;
}
.equity { container-type: inline-size; align-self: center; }
h2 { font-size: 15px; font-weight: 500; color: var(--overview-muted); }
span { margin-left: 4px; font-size: 12px; color: var(--accent); }
strong { display: block; font: 600 46px/1.2 var(--data-font); margin-top: 6px; overflow-wrap: anywhere; }
dl { grid-column: 1 / -1; display: grid; grid-template-columns: 1.25fr .9fr 1.25fr; gap: 12px; background: var(--overview-bg); padding: 18px 20px; }
dl > div:last-child { text-align: right; }
dl > div:nth-child(2) { text-align: center; }
dl > div { min-width: 0; }
dt, dd:last-child { font-size: 13px; color: var(--overview-muted); }
dd:nth-child(2) { font: 600 19px/1.25 var(--data-font); margin: 5px 0 4px; overflow-wrap: anywhere; }
dd:last-child, dt span { font-size: 12px; }
@container (max-width: 425px) { strong { font-size: 36px; } }
@container (max-width: 310px) { strong { font-size: 30px; } }
@media (min-width: 921px) and (max-height: 800px) {
  .overview { padding-top: 7px; }
  header { margin-bottom: 6px; }
  dl { padding-block: 12px; }
}
@media (max-width: 920px) {
  .overview { padding-top: 9px; }
  header { margin-bottom: 8px; }
  .overview-body { grid-template-columns: minmax(0, 1fr); }
  .equity { margin-bottom: 16px; }
  dl { padding: 14px 12px; }
}
@media (max-width: 520px) {
  .report-date { gap: 5px; font-size: 12px; }
  dl { gap: 6px; }
  dt { font-size: 12px; }
  dd:nth-child(2) { font-size: 16px; }
  dd:last-child, dt span { font-size: 11px; }
  dt span { margin: 0; }
}
</style>
