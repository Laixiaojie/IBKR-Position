import { inject, ref } from "vue";

export function useCurrency() {
  const currency = inject("displayCurrency", ref("USD"));
  const rate = inject("displayFxRate", ref(null));
  function formatMoney(value) {
    if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
    const multiplier = currency.value === "CNY" ? Number(rate.value) : 1;
    if (!Number.isFinite(multiplier) || multiplier <= 0) return "—";
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency: currency.value, currencyDisplay: "narrowSymbol"
    }).format(Number(value) * multiplier);
  }
  return { currency, formatMoney };
}
