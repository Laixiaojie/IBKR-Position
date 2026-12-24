import { inject, ref } from "vue";
import { numeric } from "./format.js";

export function usePrivacy() {
  const numbersHidden = inject("numbersHidden", ref(false));
  const replaceNumbers = inject("replaceNumbers", ref(false));
  // 只替换展示值，保留正负号。空字段不生成数字，也不写回报表。
  function shownValue(value, replacement) {
    const amount = numeric(value);
    if (amount === null || !replaceNumbers.value) return amount;
    return amount < 0 ? -replacement : replacement;
  }
  const displayNumber = value => numbersHidden.value ? "****" : value;
  return { numbersHidden, replaceNumbers, shownValue, displayNumber };
}
