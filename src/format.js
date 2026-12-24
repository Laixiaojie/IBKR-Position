const numberFormats = new Map();

export function formatNumber(value, maximumFractionDigits = 4) {
  if (numeric(value) === null) return '—';
  if (!numberFormats.has(maximumFractionDigits)) {
    numberFormats.set(maximumFractionDigits, new Intl.NumberFormat("en-US", { maximumFractionDigits }));
  }
  return numberFormats.get(maximumFractionDigits).format(value);
}

export function numeric(value) {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function formatPercent(value) {
  const amount = numeric(value);
  return amount === null ? '—' : `${(amount * 100).toFixed(1)}%`;
}

export function signed(amount, format) {
  if (amount == null) return "—";
  const result = format(amount);
  return amount >= 0 && result !== "—" ? `+${result}` : result;
}
