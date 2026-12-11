<script setup>
import { t } from "../i18n.js";
import { computed } from "vue";
import EquityTrend from "./EquityTrend.vue";
import { equityChange, portfolioEquity } from "../equityHistory.js";
import { formatNumber } from "../format.js";
import { useCurrency } from "../useCurrency.js";
const { currency, formatMoney } = useCurrency();
import { usePrivacy } from "../usePrivacy.js";
const { numbersHidden, displayNumber } = usePrivacy();

const props = defineProps({
  rateBusy: Boolean,
  toDate: String,
  holdings: Array,
  cashBalances: Array,
  history: { type: Array, default: () => [] },
  fxRate: Number,
  costFxRate: [Number, String],
  canRefresh: Boolean,
  busy: Boolean,
  ready: { type: Boolean, default: true }
});
defineEmits(["refresh", "currency-toggle"]);
const reportDate = computed(() => {
  const date = String(props.toDate || "");
  return /^\d{8}$/.test(date) ? `${date.slice(0, 4)}.${date.slice(4, 6)}.${date.slice(6, 8)}` : "—";
});

const portfolioValue = computed(() => portfolioEquity(props));
const dailyChange = computed(() => props.ready ? equityChange(props.history, props) : null);
const dailyChangeLabel = computed(() => {
  if (!dailyChange.value) return "—";
  const formatted = formatMoney(dailyChange.value.amount);
  return formatted === "—" ? formatted : (dailyChange.value.amount >= 0 ? "+" : "") + formatted;
});
const costRate = computed(() => Number(props.costFxRate) > 0 && Number.isFinite(Number(props.costFxRate))
  ? Number(props.costFxRate) : null);
const equityLabel = computed(() => props.ready
  ? formatMoney(portfolioValue.value).replace(/([$¥])/, "$1\u202f")
  : "—"
);
const cnyProfit = computed(() =>
  props.fxRate && costRate.value !== null ? portfolioValue.value * (props.fxRate - costRate.value) : 0
);
const fxProfit = computed(() => {
  if (!props.ready || costRate.value === null || !Number.isFinite(props.fxRate) || props.fxRate <= 0) return null;
  return currency.value === "CNY" ? cnyProfit.value : cnyProfit.value / props.fxRate;
});
</script>

<template>
  <section class="portfolio-overview" :aria-label="t('overview')">
    <header class="overview-header">
      <div class="report-date"><span>{{ t('asOf') }}</span> <span>{{ displayNumber(reportDate) }}</span></div>
      <div class="overview-actions">
        <button type="button" class="overview-button currency-switch" :disabled="rateBusy || busy" :aria-busy="rateBusy"
          :aria-label="rateBusy ? t('loadingRate') : t(currency === 'USD' ? 'toCny' : 'toUsd')"
          :title="rateBusy ? t('loadingRate') : t(currency === 'USD' ? 'toCny' : 'toUsd')" @click="$emit('currency-toggle')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :class="{ spinning: rateBusy }">
            <path v-if="rateBusy" d="M20 12a8 8 0 1 1-8-8" />
            <path v-else-if="currency === 'USD'" d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            <path v-else d="m5 3 7 9 7-9M12 12v10M6 12h12M6 17h12" />
          </svg>
        </button>
        <button type="button" class="overview-button privacy-button" :aria-pressed="numbersHidden"
          :aria-label="numbersHidden ? t('show') : t('hide')" :title="numbersHidden ? t('show') : t('hide')"
          @click="numbersHidden = !numbersHidden">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            <path v-if="numbersHidden" d="m3 3 18 18" />
          </svg>
        </button>
        <button v-if="canRefresh" type="button" class="overview-button refresh-button" :disabled="busy || rateBusy" :aria-busy="busy"
          :aria-label="busy ? t('syncing') : t('refresh')" :title="busy ? t('syncing') : t('refresh')" @click="$emit('refresh')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :class="{ spinning: busy }">
            <path d="M20 5v5h-5M20 10a8 8 0 1 0-.8 6" />
          </svg>
        </button>
      </div>
    </header>
    <div class="equity-block">
      <h2>{{ t('equity') }}
        <span>{{ currency }}</span>
      </h2>
      <div class="equity-stage">
        <EquityTrend :history="history" />
        <div class="equity-value">{{ displayNumber(equityLabel) }}</div>
      </div>
    </div>
    <dl class="overview-fx">
      <div class="daily-profit">
        <dt :title="t('dailyProfitNote')">{{ t('dailyProfit') }}</dt>
        <dd>{{ displayNumber(dailyChangeLabel) }}</dd>
        <div class="fx-cost">
          <template v-if="dailyChange">{{ t('comparedWith') }} {{ displayNumber(dailyChange.previousDate.replaceAll('-', '.')) }}</template>
          <template v-else>{{ t('noPreviousEquity') }}</template>
        </div>
      </div>
      <div class="fx-rate">
        <dt>{{ t('costFx') }}</dt>
        <dd>{{ displayNumber(costRate !== null ? formatNumber(costRate, 4) : '—') }}</dd>
        <div class="fx-cost">USD / CNY</div>
      </div>
      <div class="fx-profit">
        <dt>{{ t('fxProfit') }} <span>{{ currency }}</span></dt>
        <dd>{{ displayNumber(fxProfit !== null ? (fxProfit >= 0 ? '+' : '') + formatNumber(fxProfit, 2) : '—') }}</dd>
        <div class="fx-cost">{{ t('fxNote') }}</div>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.portfolio-overview {
  padding: 16px 20px 20px;
  border: 1px solid var(--overview-border);
  border-radius: 16px;
  background: var(--overview-bg);
  color: var(--overview-ink);
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
}
.overview-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; }
.report-date { display: flex; flex-wrap: wrap; gap: 4px 8px; font-size: 12px; letter-spacing: .035em; }
.report-date > span:first-child { color: var(--overview-muted); }
.overview-actions { display: flex; gap: 0; flex-shrink: 0; }
.overview-button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 10px; background: transparent; color: var(--overview-muted); cursor: pointer; }
.overview-button:enabled:hover { background: var(--overview-hover); color: var(--overview-ink); }
.overview-button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.overview-button:disabled { opacity: .5; cursor: wait; }
.overview-button svg { width: 19px; height: 19px; }
.equity-block { padding: 16px 0 18px; }
.equity-stage { position: relative; }
.overview-button { touch-action: manipulation; transition: background-color 150ms ease, color 150ms ease; }
.overview-button:enabled:active { background: var(--overview-divider); }
.equity-block h2 { display: flex; align-items: baseline; gap: 9px; margin: 0 0 10px; font-size: 13px; font-weight: 500; color: var(--overview-muted); }
.equity-block h2 span { color: var(--overview-accent); font-size: 10px; letter-spacing: .08em; }
.equity-value {
  position: absolute;
  inset: 8px 0 auto;
  z-index: 1;
  pointer-events: none;
  font-family: "Bahnschrift", "DIN Alternate", "Avenir Next", sans-serif;
  font-size: clamp(27px, 11.7cqi, 43px);
  font-weight: 600;
  font-variant-numeric: lining-nums tabular-nums;
  line-height: 1.15;
  letter-spacing: -.035em;
  overflow-wrap: anywhere;
}
.overview-fx { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, .85fr) minmax(0, 1.2fr); gap: 12px; margin: 0; }
.overview-fx > div { min-width: 0; }
.overview-fx dt { color: var(--overview-muted); font-size: 11px; margin-bottom: 8px; }
.overview-fx dt span { margin-left: 4px; font-size: 9px; color: var(--overview-muted); }
.overview-fx dd { margin: 0; font-size: clamp(13px, 4.6cqi, 18px); font-weight: 650; letter-spacing: -.02em; overflow-wrap: anywhere; }
.fx-profit { text-align: right; }
.fx-rate { text-align: center; }
.fx-cost { margin-top: 7px; font-size: 10px; line-height: 1.5; color: var(--overview-muted); }
.spinning { animation: refresh-spin 1s linear infinite; }
@keyframes refresh-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinning { animation: none; } .overview-button, .currency-switch { transition: none; } }
</style>
