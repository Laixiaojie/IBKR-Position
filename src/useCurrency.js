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

// 读取全局显示币种和汇率，未提供设置的组件默认按美元展示。
export function useCurrency() {
  const currency = inject("displayCurrency", ref("USD"));
  const rate = inject("displayFxRate", ref(null));
  const replaceNumbers = inject("replaceNumbers", ref(false));
  // 真实金额按美元传入；切换到人民币但缺少汇率时，不能直接给美元数值加上人民币符号。
  function displayAmount(value) {
    const amount = numeric(value);
    // 替代数字已经是展示币种下的读数，不再乘汇率打乱连续数字。
    const multiplier = currency.value === "CNY" && !replaceNumbers.value ? rate.value : 1;
    return amount === null || !multiplier ? null : amount * multiplier;
  }
  function formatMoney(value) {
    const amount = displayAmount(value);
    return amount === null ? "—" : formatNativeMoney(amount, currency.value);
  }
  return { currency, displayAmount, formatMoney };
}
