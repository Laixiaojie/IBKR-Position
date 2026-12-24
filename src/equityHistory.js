const prefix = "totalview.equityHistory.v1.";
export const HISTORY_LIMIT = 60;
export const MIN_TREND_DAYS = 5;

export function normalizeTrendDays(value) {
  const days = Number(value);
  return Number.isInteger(days) && days >= MIN_TREND_DAYS && days <= HISTORY_LIMIT ? days : HISTORY_LIMIT;
}

export function reportDay(value) {
  const text = String(value || "").replaceAll("-", "");
  if (!/^\d{8}$/.test(text)) return null;
  const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}`;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? iso : null;
}

export function portfolioEquity(report) {
  const cash = report.cashBalances || [];
  // 优先使用本位币汇总，不能再叠加各币种余额，否则会重复计算现金。
  const balance = cash.find(row => row.currencyPrimary === "BASE_SUMMARY") || cash.find(row => row.currencyPrimary === "USD") || cash[0];
  return (report.holdings || []).reduce((sum, row) => sum + (Number(row.positionValue) || 0), 0)
    + (Number(balance?.netCashBalanceSLB) || 0);
}

export function equityChange(history, report) {
  const date = reportDay(report.toDate);
  if (!date) return null;
  // 只与报表日之前的最近一条记录比较，排除同日刷新和回查历史时缓存中的较新记录。
  const previous = mergeEquityHistory(history, null).filter(item => item.date < date).at(-1);
  const value = portfolioEquity(report);
  if (!previous || !Number.isFinite(value)) return null;
  return { amount: value - previous.value, previousDate: previous.date };
}

export function mergeEquityHistory(history, entry) {
  // 同一天以后写入的有效净值为准，按日期排序后再截取最近的记录。
  const byDate = new Map();
  for (const item of [...(Array.isArray(history) ? history : []), entry]) {
    const date = reportDay(item?.date);
    if (date && typeof item.value === "number" && Number.isFinite(item.value)) byDate.set(date, { date, value: item.value });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-HISTORY_LIMIT);
}

export function readEquityHistory(queryId, storage) {
  try { return mergeEquityHistory(JSON.parse((storage ?? localStorage).getItem(prefix + encodeURIComponent(queryId))), null); }
  catch { return []; }
}

export function recordEquity(history, report) {
  return mergeEquityHistory(history, { date: report.toDate, value: portfolioEquity(report) });
}

export function saveEquityHistory(queryId, history, storage = localStorage) {
  storage.setItem(prefix + encodeURIComponent(queryId), JSON.stringify(history));
}
