const numberFormats = new Map();

export function formatNumber(value, maximumFractionDigits = 4) {
  if (!numberFormats.has(maximumFractionDigits)) {
    numberFormats.set(maximumFractionDigits, new Intl.NumberFormat("en-US", { maximumFractionDigits }));
  }
  return numberFormats.get(maximumFractionDigits).format(Number(value) || 0);
}

export function numeric(value) {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function formatPercent(value) {
  return `${((Number(value) || 0) * 100).toFixed(1)}%`;
}

export function signed(amount, format) {
  if (amount == null) return "—";
  const result = format(amount);
  return amount >= 0 && result !== "—" ? `+${result}` : result;
}
