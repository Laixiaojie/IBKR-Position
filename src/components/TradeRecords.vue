<script setup>
import { computed } from "vue";
import { t } from "../i18n.js";
import { Rows3 } from "../icons.js";
import { formatNumber, formatPercent } from "../format.js";
import { reportDay } from "../equityHistory.js";
import { usePrivacy } from "../usePrivacy.js";
import { useCurrency } from "../useCurrency.js";

const props = defineProps({ trades: Array, reportDate: String });
const { displayNumber, numbersHidden, replaceNumbers } = usePrivacy();
const { formatMoney } = useCurrency();

// 示例只用于表格展示，不混入真实报表或缓存。
const visibleTrades = computed(() => {
  if (!replaceNumbers.value) return props.trades;
  const tradeDate = props.reportDate || props.trades[0]?.tradeDate;
  return [
    ['NVDA', 'BUY',  '154321', 123.45,  123, -12345.67, .123],
    ['AAPL', 'SELL', '145612', 234.56,  -23,   2345.67, .023],
    ['MSFT', 'BUY',  '134512', 456.78,   12,  -3456.78, .034],
    ['TSLA', 'SELL', '123456', 345.67,  -34,  12345.67, .123],
    ['AMD',  'BUY',  '112345', 123.45,   45,  -4567.89, .045],
    ['GOOGL','BUY',  '104512', 234.56,   23,  -5678.91, .056],
    ['META', 'SELL', '101234', 567.89,  -12,   6789.12, .067],
    ['QQQ',  'SELL', '093456', 456.78,  -23,  12345.67, .123]
  ].map(([symbol, side, time, tradePrice, quantity, proceeds, weight]) => ({
    symbol, side, tradeDate, dateTime: `${tradeDate};${time}`,
    tradePrice, quantity, ibCommission: -1.23, proceeds, weight
  }));
});

// 用报表原始日期和时间倒序排列，避免显示格式影响排序，也不改变传入数组的顺序。
const sortedTrades = computed(() => visibleTrades.value.map(trade => ({
  ...trade,
  direction: trade.side.toLowerCase(),
  timestamp: `${trade.tradeDate || ''} ${trade.dateTime || ''}`,
  date: reportDay(trade.tradeDate) || trade.tradeDate,
  // Flex 的日期和时间以分号分隔，时间列只取后半段 HHmmss。
  time: trade.dateTime?.split(';')[1]?.replace(/^(\d{2})(\d{2})(\d{2})$/, '$1:$2:$3')
})).sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
</script>

<template>
  <div class="section-head">
    <h2><Rows3 aria-hidden="true" />{{ t('trades') }}<span v-if="!numbersHidden" class="count">{{ sortedTrades.length }}</span></h2>
  </div>
  <section class="trades" :aria-label="t('trades')">
    <table v-if="sortedTrades.length">
      <thead>
        <tr>
          <th v-for="column in ['symbol', 'side', 'date', 'price', 'quantity', 'commission', 'proceeds', 'weight', 'time']"
            :key="column" scope="col">{{ t(column) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(trade, index) in sortedTrades" :key="`${trade.symbol}-${trade.timestamp}-${index}`">
          <th scope="row">{{ trade.symbol }}</th>
          <td>
            <span class="side" :class="trade.direction">
              {{ ['buy', 'sell'].includes(trade.direction) ? t(trade.direction) : trade.side }}
            </span>
          </td>
          <td>{{ displayNumber(trade.date) }}</td>
          <td>{{ displayNumber(formatMoney(trade.tradePrice)) }}</td>
          <td>{{ displayNumber(formatNumber(trade.quantity)) }}</td>
          <td>{{ displayNumber(formatMoney(trade.ibCommission)) }}</td>
          <td>{{ displayNumber(formatMoney(trade.proceeds)) }}</td>
          <td>{{ displayNumber(formatPercent(trade.weight)) }}</td>
          <td>{{ displayNumber(trade.time) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else>{{ t('emptyTrades') }}</p>
  </section>
</template>

<style scoped>
.trades { overflow-x: auto; border-block: 1px solid var(--line); }
table { width: 100%; border-collapse: separate; border-spacing: 0; white-space: nowrap; }
thead tr { color: var(--muted); background: var(--overview-bg); font-size: 12px; }
tbody tr { background: var(--surface); }
tbody tr:hover { background: var(--accent-soft); }
th, td { padding: 13px 16px; text-align: right; }
th { font-weight: 600; }
th:first-child { position: sticky; left: 0; background: inherit; max-width: 14em; white-space: normal; overflow-wrap: anywhere; }
tr > :nth-child(-n+3) { text-align: left; }
tbody tr + tr > * { border-top: 1px solid var(--line); }
.side { display: inline-block; min-width: 46px; padding: 4px 8px; border-radius: 5px; font-size: 12px; font-weight: 600; text-align: center; }
.buy { color: var(--gain); background: var(--gain-soft); }
.sell { color: var(--loss); background: var(--loss-soft); }
p { padding: 26px; background: var(--surface); text-align: center; color: var(--muted); }
@media (max-width: 920px) {
  table { font-size: 13px; }
  th, td { padding: 11px 12px; }
  th:first-child { box-shadow: 1px 0 var(--line); max-width: 9em; min-width: 6em; }
}
</style>
