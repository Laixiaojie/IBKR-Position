<script setup>
import { t } from "../i18n.js";
import { computed } from "vue";
import { formatNumber, formatPercent } from "../format.js";
import { usePrivacy } from "../usePrivacy.js";
const { displayNumber } = usePrivacy();
import { useCurrency } from "../useCurrency.js";
const { currency, formatMoney } = useCurrency();

const props = defineProps({ trades: Array });
const sortedTrades = computed(() => [...props.trades].sort((a, b) => {
  const left = `${a.tradeDate || ""} ${a.dateTime || ""}`;
  const right = `${b.tradeDate || ""} ${b.dateTime || ""}`;
  return right.localeCompare(left);
}));

function formatTradeTime(value) {
  const time = String(value || "").split(";")[1] || "";
  return time.length === 6 ? `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4)}` : time;
}
</script>

<template>
  <div class="section-head">
    <h2>{{ t('trades') }}</h2><span>{{ currency }}</span>
  </div>

  <section class="trades-panel" :aria-label="t('trades')">
    <div v-if="sortedTrades.length" class="trades-scroll">
      <table class="trades-table">
        <thead>
          <tr>
            <th>{{ t('side') }}</th>
            <th>{{ t('symbol') }}</th>
            <th>{{ t('date') }}</th>
            <th class="trade-number">{{ t('price') }}</th>
            <th class="trade-number">{{ t('quantity') }}</th>
            <th class="trade-number">{{ t('commission') }}</th>
            <th class="trade-number">{{ t('proceeds') }}</th>
            <th class="trade-number">{{ t('weight') }}</th>
            <th>{{ t('time') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(trade, index) in sortedTrades" :key="`${trade.symbol}-${trade.dateTime}-${index}`">
            <td>
              <span class="trade-side" :class="String(trade.side || '').toLowerCase()">
                {{ ['BUY', 'SELL'].includes(String(trade.side).toUpperCase()) ? t(String(trade.side).toLowerCase()) : trade.side }}
              </span>
            </td>
            <td>{{ trade.symbol }}</td>
            <td>{{ displayNumber(trade.tradeDate) }}</td>
            <td class="trade-number">{{ displayNumber(formatMoney(trade.tradePrice)) }}</td>
            <td class="trade-number">{{ displayNumber(formatNumber(trade.quantity)) }}</td>
            <td class="trade-number">{{ displayNumber(formatMoney(trade.ibCommission)) }}</td>
            <td class="trade-number">{{ displayNumber(formatMoney(trade.proceeds)) }}</td>
            <td class="trade-number">{{ displayNumber(formatPercent(trade.weight)) }}</td>
            <td>{{ displayNumber(formatTradeTime(trade.dateTime)) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="empty-trades">{{ t('emptyTrades') }}</div>
  </section>
</template>
