import { inject, ref } from "vue";
import { numeric } from "./format.js";

// 两个开关彼此独立：替代数字在格式化前生效，隐藏数字在最终展示时生效。
export function usePrivacy() {
  const numbersHidden = inject("numbersHidden", ref(false));
  const replaceNumbers = inject("replaceNumbers", ref(false));
  // 只替换展示值，保留正负号。空字段不生成数字，也不写回报表。
  function shownValue(value, replacement) {
    const amount = numeric(value);
    if (amount === null || !replaceNumbers.value) return amount;
    return amount < 0 ? -replacement : replacement;
  }
  // 对已格式化的金额、比例或日期整体遮盖，避免残留符号和位数信息。
  const displayNumber = value => numbersHidden.value ? "****" : value;
  return { numbersHidden, replaceNumbers, shownValue, displayNumber };
}
