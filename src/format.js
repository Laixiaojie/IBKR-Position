const numberFormats = new Map();

// 按最大小数位数复用千分位格式器。缺失值显示为占位符，不补零。
export function formatNumber(value, maximumFractionDigits = 4) {
  if (numeric(value) === null) return '—';
  if (!numberFormats.has(maximumFractionDigits)) {
    numberFormats.set(maximumFractionDigits, new Intl.NumberFormat("en-US", { maximumFractionDigits }));
  }
  return numberFormats.get(maximumFractionDigits).format(value);
}

// 转换报表中的数字字符串，先排除空值，避免 Number 把空串和 null 当成 0。
export function numeric(value) {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// 输入是比例而非百分数，例如 0.125 显示为 12.5%。
export function formatPercent(value) {
  const amount = numeric(value);
  return amount === null ? '—' : `${(amount * 100).toFixed(1)}%`;
}

// 盈亏为零或正数时补加号；负号由传入的格式器处理，缺失值不带符号。
export function signed(amount, format) {
  if (amount == null) return "—";
  const result = format(amount);
  return amount >= 0 && result !== "—" ? `+${result}` : result;
}
