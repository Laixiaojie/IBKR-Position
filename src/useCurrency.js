import { inject, ref } from "vue";
import { numeric } from "./format.js";

const formatters = Object.fromEntries(["USD", "CNY"].map(currency => [currency,
  new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
]));

export function useCurrency() {
  const currency = inject("displayCurrency", ref("USD"));
  const rate = inject("displayFxRate", ref(null));
  function formatMoney(value) {
    const amount = numeric(value);
    const multiplier = currency.value === "CNY" ? rate.value : 1;
    if (amount === null || !multiplier) return "—";
    return formatters[currency.value].format(amount * multiplier);
  }
  return { currency, formatMoney };
}
