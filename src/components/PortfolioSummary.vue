<script setup>
import { t } from "../i18n.js";
import { computed } from "vue";
import { formatCurrency, formatNumber } from "../format.js";
import { usePrivacy } from "../usePrivacy.js";
const { numbersHidden, displayNumber } = usePrivacy();

const props = defineProps({
  demo: Boolean,
  toDate: String,
  holdings: Array,
  cashBalances: Array,
  fxRate: Number,
  costFxRate: [Number, String],
  canRefresh: Boolean,
  busy: Boolean,
  ready: { type: Boolean, default: true }
});
defineEmits(["refresh"]);
const reportDate = computed(() => {
  const date = String(props.toDate || "");
  return /^\d{8}$/.test(date) ? `${date.slice(0, 4)}.${date.slice(4, 6)}.${date.slice(6, 8)}` : "—";
});

const portfolioValue = computed(() => {
  const positions = props.holdings.reduce((sum, item) => sum + (Number(item.positionValue) || 0), 0);
  return positions + (Number(props.cashBalances[0]?.netCashBalanceSLB) || 0);
});
const cnyProfit = computed(() =>
  props.fxRate ? portfolioValue.value * (props.fxRate - (Number(props.costFxRate) || 7.25)) : 0
);
</script>

<template>
  <section class="portfolio-overview" :aria-label="t('overview')">
    <header class="overview-header">
      <div class="report-date"><span>{{ t('asOf') }}</span> <span>{{ displayNumber(reportDate) }}</span></div>
      <div class="overview-actions">
        <button type="button" class="overview-button privacy-button" :aria-pressed="numbersHidden"
          :aria-label="numbersHidden ? t('show') : t('hide')" :title="numbersHidden ? t('show') : t('hide')"
          @click="numbersHidden = !numbersHidden">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            <path v-if="numbersHidden" d="m3 3 18 18" />
          </svg>
        </button>
        <button v-if="canRefresh" type="button" class="overview-button refresh-button" :disabled="busy"
          :aria-label="busy ? t('syncing') : t('refresh')" :title="busy ? t('syncing') : t('refresh')" @click="$emit('refresh')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :class="{ spinning: busy }">
            <path d="M20 7v5h-5M4 17v-5h5M6.1 6.1A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.9 5.9" />
          </svg>
        </button>
      </div>
    </header>
    <div class="equity-block">
      <h2>{{ t('equity') }} <span>USD</span><small v-if="demo" class="preview-label">{{ t('demo') }}</small></h2>
      <div class="equity-value">{{ displayNumber(ready ? formatCurrency(portfolioValue) : '—') }}</div>
    </div>
    <dl class="overview-fx">
      <div class="fx-rate">
        <dt>USD / CNY</dt>
        <dd>{{ displayNumber(fxRate ? formatNumber(fxRate, 4) : '—') }}</dd>
        <div class="fx-cost">{{ t('cost') }} {{ displayNumber(formatNumber(costFxRate, 4)) }}</div>
      </div>
      <div class="fx-profit">
        <dt>{{ t('fxProfit') }} <span>CNY</span></dt>
        <dd>{{ displayNumber(ready && fxRate ? (cnyProfit >= 0 ? '+' : '') + formatNumber(cnyProfit, 2) : '—') }}</dd>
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
.report-date { display: flex; gap: 8px; font-size: 12px; letter-spacing: .035em; }
.report-date > span:first-child { color: var(--overview-muted); }
.overview-actions { display: flex; margin-right: -10px; }
.overview-button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 10px; background: transparent; color: var(--overview-muted); cursor: pointer; }
.overview-button:enabled:hover { background: var(--overview-hover); color: var(--overview-ink); }
.overview-button:focus-visible { outline: 2px solid var(--green); outline-offset: -2px; }
.overview-button:disabled { opacity: .5; cursor: wait; }
.overview-button svg { width: 19px; height: 19px; }
.equity-block { padding: 16px 0 25px; }
.equity-block h2 { display: flex; align-items: baseline; gap: 9px; margin: 0 0 10px; font-size: 13px; font-weight: 500; color: var(--overview-muted); }
.equity-block h2 span { color: var(--overview-accent); font-size: 10px; letter-spacing: .08em; }
.equity-value { font: 600 clamp(27px, 11.7cqi, 43px)/1.1 Georgia, serif; letter-spacing: -.035em; overflow-wrap: anywhere; }
.overview-fx { display: grid; grid-template-columns: 1fr 1.2fr; gap: 18px; margin: 0; padding-top: 18px; border-top: 1px solid var(--overview-divider); }
.overview-fx dt { color: var(--overview-muted); font-size: 11px; margin-bottom: 8px; }
.overview-fx dt span { margin-left: 4px; font-size: 9px; color: var(--overview-muted); }
.overview-fx dd { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -.02em; overflow-wrap: anywhere; }
.preview-label { margin-left: auto; color: var(--overview-muted); font-size: 10px; font-weight: 400; }
.fx-profit { text-align: right; }
.fx-cost { margin-top: 7px; font-size: 10px; color: var(--overview-muted); }
.spinning { animation: refresh-spin 1s linear infinite; }
@keyframes refresh-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinning { animation: none; } }
</style>
