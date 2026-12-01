<script setup>
import { computed } from "vue";
import { formatNumber } from "../format.js";

const props = defineProps({ balances: Array });
const visibleCashBalances = computed(() => props.balances.filter(cash =>
  cash.currencyPrimary !== "BASE_SUMMARY" && Math.abs(Number(cash.netCashBalanceSLB)) >= 0.01
));
</script>

<template>
  <div class="section-head">
    <h2>Cash Balances</h2>
  </div>

  <section v-if="visibleCashBalances.length" class="cash-grid" aria-label="IBKR cash balances">
    <article
      v-for="cash in visibleCashBalances"
      :key="cash.currencyPrimary"
      class="cash-card"
    >
      <small>{{ cash.currencyPrimary }}</small>
      <b>{{ formatNumber(cash.netCashBalanceSLB, 2) }} {{ cash.currencyPrimary }}</b>
    </article>
  </section>
  <div v-else class="empty-cash">No cash balances above 0.01</div>
</template>
