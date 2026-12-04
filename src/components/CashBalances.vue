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

  <section class="cash-wallet" aria-label="IBKR cash balances">
    <article
      v-for="cash in visibleCashBalances"
      :key="cash.currencyPrimary"
      class="cash-row"
    >
      <small>{{ cash.currencyPrimary }}</small>
      <b>{{ formatNumber(cash.netCashBalanceSLB, 2) }} {{ cash.currencyPrimary }}</b>
    </article>
    <p v-if="!visibleCashBalances.length" class="cash-empty">No cash balances above 0.01</p>
  </section>
</template>

<style scoped>
.cash-wallet {
  min-height: 170px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 18px;
  padding: 24px;
  border: 1px solid rgba(220, 230, 211, .17);
  border-radius: 16px;
  background: linear-gradient(90deg, rgba(5, 12, 8, .55), rgba(5, 12, 8, .3)), url('/images/cash-banknote.png') center 45% / cover;
  overflow: hidden;
}
.cash-row { position: relative; min-width: 0; }
.cash-row + .cash-row { padding-top: 16px; border-top: 1px solid #d5e2d51f; }
.cash-row small { display: block; color: #bacbb8; font-size: 11px; font-weight: 700; letter-spacing: .12em; }
.cash-row b {
  display: block;
  margin-top: 7px;
  color: #f1f4e7;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 28px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  text-shadow: 0 2px 8px #0008;
}
.cash-empty { margin: 0; color: #c7d4c5; font-size: 13px; }
</style>
