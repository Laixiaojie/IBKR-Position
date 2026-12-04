<script setup>
import { computed } from "vue";
import { formatNumber, formatPercent } from "../format.js";
import { usePrivacy } from "../usePrivacy.js";
const { displayNumber } = usePrivacy();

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
    <h2>Trade Records</h2>
  </div>

  <section class="trades-panel" aria-label="IBKR trade records">
    <div v-if="sortedTrades.length" class="trades-scroll">
      <table class="trades-table">
        <thead>
          <tr>
            <th>Side</th>
            <th>Symbol</th>
            <th>Trade Date</th>
            <th class="trade-number">Price</th>
            <th class="trade-number">Qty</th>
            <th class="trade-number">Commission</th>
            <th class="trade-number">Proceeds</th>
            <th class="trade-number">Weight</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(trade, index) in sortedTrades" :key="`${trade.symbol}-${trade.dateTime}-${index}`">
            <td>
              <span class="trade-side" :class="String(trade.side || '').toLowerCase()">
                {{ trade.side }}
              </span>
            </td>
            <td>{{ trade.symbol }}</td>
            <td>{{ displayNumber(trade.tradeDate) }}</td>
            <td class="trade-number">{{ displayNumber(formatNumber(trade.tradePrice, 3)) }}</td>
            <td class="trade-number">{{ displayNumber(formatNumber(trade.quantity)) }}</td>
            <td class="trade-number">{{ displayNumber(formatNumber(trade.ibCommission, 3)) }}</td>
            <td class="trade-number">{{ displayNumber(formatNumber(trade.proceeds, 2)) }}</td>
            <td class="trade-number">{{ displayNumber(formatPercent(trade.weight)) }}</td>
            <td>{{ displayNumber(formatTradeTime(trade.dateTime)) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="empty-trades">No trade records</div>
  </section>
</template>
