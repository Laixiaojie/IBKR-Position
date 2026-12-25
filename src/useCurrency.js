import { inject, ref } from "vue";
import { numeric } from "./format.js";

const formatters = new Map();

// 外币现金按原币展示，不套用美元兑人民币的汇率。
export function formatNativeMoney(amount, currency) {
  if (!formatters.has(currency)) {
    formatters.set(currency, new Intl.NumberFormat("en-US", {
      style: "currency", currency, currencyDisplay: "narrowSymbol"
    }));
  }
  return formatters.get(currency).format(amount);
}

export function useCurrency() {
  const currency = inject("displayCurrency", ref("USD"));
  const rate = inject("displayFxRate", ref(null));
  const replaceNumbers = inject("replaceNumbers", ref(false));
  function formatMoney(value) {
    const amount = numeric(value);
    // 替代数字已经是展示币种下的读数，不再乘汇率打乱连续数字。
    const multiplier = currency.value === "CNY" && !replaceNumbers.value ? rate.value : 1;
    if (amount === null || !multiplier) return "—";
    return formatNativeMoney(amount * multiplier, currency.value);
  }
  return { currency, formatMoney };
}
