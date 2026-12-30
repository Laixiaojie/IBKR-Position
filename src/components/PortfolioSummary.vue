<script setup>
import { computed, ref, watch } from "vue";
import { Button as PressButton } from "@animate-ui/vue/primitives/buttons/button";
import EquityTrend from "./EquityTrend.vue";
import RollingAmount from "./RollingAmount.vue";
import { t } from "../i18n.js";
import { Binary, CalendarDays, Dice5, DollarSign, Eye, EyeOff, JapaneseYen, LoaderCircle, RefreshCw } from "../icons.js";
import { equityChange, equitySeries, portfolioEquity, recordEquity, reportDay } from "../equityHistory.js";
import { formatNumber, numeric } from "../format.js";
import { useCurrency } from "../useCurrency.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({
  topbar: Object,
  report: { type: Object, required: true },
  history: { type: Array, default: () => [] },
  excludedCurrencies: { type: Array, default: () => [] },
  trendDays: Number,
  fxRate: Number,
  costFxRate: [Number, String],
  rateBusy: Boolean,
  busy: Boolean
});
defineEmits(["refresh", "currency-toggle"]);
const { currency, displayAmount } = useCurrency();
const { numbersHidden, replaceNumbers, shownValue, displayNumber } = usePrivacy();
const currencyTitle = computed(() => t(props.rateBusy ? "loadingRate" : currency.value === "USD" ? "toCny" : "toUsd"));
const privacyTitle = computed(() => t(numbersHidden.value ? "show" : "hide"));
const refreshTitle = computed(() => t(props.busy ? "syncing" : "refresh"));
const reportDate = computed(() => reportDay(props.report.toDate).replaceAll("-", "."));
const amountAnchor = ref(null);
const pinned = ref(false);
const topbarHeight = ref(0);

// 只观察原金额的上沿。固定后保留原行高度，避免滚动位置和吸顶临界点发生变化。
watch([() => props.topbar, amountAnchor], ([bar, anchor], _, cleanup) => {
  if (!bar || !anchor) return;
  let intersection;
  const resize = new ResizeObserver(() => {
    const height = bar.getBoundingClientRect().height;
    topbarHeight.value = height;
    intersection?.disconnect();
    intersection = new IntersectionObserver(([entry]) => {
      pinned.value = entry.boundingClientRect.top < height;
    }, { rootMargin: `-${height}px 0px 0px`, threshold: 1 });
    intersection.observe(anchor);
  });
  resize.observe(bar);
  cleanup(() => {
    resize.disconnect();
    intersection?.disconnect();
  });
}, { flush: 'post' });
// 所有金额都缺失时显示占位符；报表明确给出零余额时仍按真实数值计算。
const hasValue = computed(() => props.report.holdings.some(row => numeric(row.positionValue) !== null)
  || props.report.cashBalances.some(row => numeric(row.netCashBalanceSLB) !== null));
const equity = computed(() => hasValue.value ? portfolioEquity(props.report, props.excludedCurrencies) : null);
const dailyChange = computed(() => equity.value === null ? null : equityChange(props.history, props.report, props.excludedCurrencies));
// 仅截取折线图最近有记录的日期，今日盈亏仍用完整历史查找前一条记录。
const trendWindow = computed(() => {
  // 旧版只存净值总额，可用本地报表还原截止日的币种明细，不写回历史。
  const history = props.excludedCurrencies.length && hasValue.value ? recordEquity(props.history, props.report) : props.history;
  return history.slice(-props.trendDays);
});
const trendHistory = computed(() => {
  const history = equitySeries(trendWindow.value, props.excludedCurrencies);
  if (!replaceNumbers.value) return history;
  // 曲线和悬浮读数使用同一组替代值，只保留已有日期。
  const values = [12345.67, 34567.89, 23456.78, 45678.90, 23456.78];
  return history.map((item, i) => ({ ...item, value: values[(history.length - 1 - i) % values.length] }));
});
const costRate = computed(() => equity.value === null ? null : numeric(props.costFxRate));
// 汇率差乘以美元净值得到人民币汇兑盈亏；显示美元时再按当前汇率折回。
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
        <PressButton type="button" class="icon-button" :disabled="busy" :aria-busy="rateBusy"
          :aria-label="currencyTitle" :title="currencyTitle" @click="$emit('currency-toggle')">
          <LoaderCircle v-if="rateBusy" class="spinning" aria-hidden="true" />
          <DollarSign v-else-if="currency === 'USD'" aria-hidden="true" /><JapaneseYen v-else aria-hidden="true" />
        </PressButton>
        <PressButton type="button" class="icon-button number-toggle" :aria-pressed="replaceNumbers"
          :aria-label="t('replaceNumbers')" :title="t('replaceNumbers')" @click="replaceNumbers = !replaceNumbers">
          <Dice5 v-if="replaceNumbers" aria-hidden="true" />
          <Binary v-else aria-hidden="true" />
        </PressButton>
        <PressButton type="button" class="icon-button" :aria-pressed="numbersHidden" :aria-label="privacyTitle"
          :title="privacyTitle" @click="numbersHidden = !numbersHidden">
          <EyeOff v-if="numbersHidden" aria-hidden="true" /><Eye v-else aria-hidden="true" />
        </PressButton>
        <PressButton type="button" class="icon-button" :disabled="busy" :aria-busy="busy"
          :aria-label="refreshTitle" :title="refreshTitle" @click="$emit('refresh')">
          <RefreshCw :class="{ spinning: busy }" aria-hidden="true" />
        </PressButton>
      </div>
    </header>
    <div class="overview-body">
      <div class="equity" role="group" :aria-label="`${t('equity')} ${currency}`">
        <div class="equity-slot">
          <span ref="amountAnchor" class="amount-anchor" aria-hidden="true"></span>
          <strong :class="{ pinned }" :style="pinned ? { top: `${topbarHeight}px` } : undefined">
            <span class="equity-number"><RollingAmount :value="displayAmount(shownValue(equity, 12345.67))" :currency="currency" spaced /></span>
          </strong>
        </div>
      </div>
      <EquityTrend :history="trendHistory" :incomplete="trendHistory.length < trendWindow.length" />
      <dl>
        <div>
          <dt :title="t('dailyProfitNote')">{{ t('dailyProfit') }}</dt>
          <dd><RollingAmount :value="displayAmount(shownValue(dailyChange?.amount, 123.45))" :currency="currency" with-sign /></dd>
          <dd v-if="dailyChange">{{ t('comparedWith') }} {{ displayNumber(dailyChange.previousDate.replaceAll('-', '.')) }}</dd>
          <dd v-else>{{ t('noPreviousEquity') }}</dd>
        </div>
        <div>
          <dt>{{ t('costFx') }}</dt>
          <dd>{{ displayNumber(costRate > 0 ? formatNumber(shownValue(costRate, 6.789)) : '—') }}</dd>
          <dd>USD / CNY</dd>
        </div>
        <div>
          <dt>{{ t('fxProfit') }} <span>{{ currency }}</span></dt>
          <dd><RollingAmount :value="shownValue(fxProfit, 234.56)" with-sign /></dd>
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
.actions :deep(.icon-button) { color: var(--accent); }
.actions :deep(.icon-button:enabled:hover) { background: color-mix(in srgb, var(--surface) 52%, transparent); }
.actions :deep(.icon-button[aria-pressed="true"]) { background: var(--accent-soft); }
.overview-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 6%;
}
.equity { container-type: inline-size; align-self: center; }
dt span { margin-left: 4px; font-size: 12px; color: var(--accent); }
.equity-slot { position: relative; height: 1.2em; font: 600 46px/1.2 var(--data-font); }
.amount-anchor { position: absolute; inset: 0 auto auto 0; width: 1px; height: 1px; }
strong { display: block; font: inherit; overflow-wrap: anywhere; }
.pinned {
  position: fixed;
  inset-inline: 0;
  z-index: 2;
  container-type: inline-size;
  text-align: left;
  padding: 9px var(--page-gutter);
  background: var(--panel);
  border-bottom: 1px solid var(--line);
  font-size: 24px;
}
dl { grid-column: 1 / -1; display: grid; grid-template-columns: 1.25fr .9fr 1.25fr; gap: 12px; background: var(--overview-bg); padding: 18px 20px; }
dl > div:last-child { text-align: right; }
dl > div:nth-child(2) { text-align: center; }
dl > div { min-width: 0; container-type: inline-size; }
dt, dd:last-child { font-size: 13px; color: var(--overview-muted); }
dd:nth-child(2) { font: 600 19px/1.25 var(--data-font); margin: 5px 0 4px; overflow-wrap: anywhere; }
dd:last-child, dt span { font-size: 12px; }
@container (max-width: 425px) { .equity-slot { font-size: 36px; } }
@container (max-width: 310px) { .equity-slot { font-size: 30px; } }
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
  dl:has(.wide-amount) { grid-template-columns: 1fr; gap: 10px; }
  dl:has(.wide-amount) > div { display: grid; grid-template-columns: 34% 1fr; align-items: center; text-align: left; }
  dl:has(.wide-amount) dd { text-align: right; margin: 0; }
  dl:has(.wide-amount) dd:last-child { grid-column: 1 / -1; }
  dl:has(.wide-amount) dd:nth-child(2) { container-type: inline-size; }
}
@media (max-width: 355px) {
  .report-date .lucide { display: none; }
}
</style>
