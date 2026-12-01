export function formatNumber(value, maximumFractionDigits = 4) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(Number(value) || 0);
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatCurrency(value) {
  return usd.format(Number(value) || 0);
}

export function formatPercent(value) {
  return `${((Number(value) || 0) * 100).toFixed(1)}%`;
}

const palettes = [
  ["#f5f2e9", "#d9b76e"],
  ["#79e8ff", "#56f08a"],
  ["#ffb199", "#ff6e6a"],
  ["#ffffff", "#a5b4a8"],
  ["#b6ff72", "#56f08a"],
  ["#b9c3ff", "#d9b76e"]
];

export function cardStyle(index) {
  const [first, second] = palettes[index % palettes.length];
  return { "--chip-a": first, "--chip-b": second };
}
