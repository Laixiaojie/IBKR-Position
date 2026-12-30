import { cashBreakdown } from './cashBalances.js';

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

function equityPoint(report) {
  const securities = (report.holdings || []).reduce((sum, row) => sum + (Number(row.positionValue) || 0), 0);
  const { balances, total } = cashBreakdown(report.cashBalances);
  const value = total === null ? null : securities + total;
  // 只存各币种在报表日的折算值。仅有非零汇总行时，无法判断其中包含哪些币种。
  const cashByCurrency = !balances.length && total !== 0 ? null
    : Object.fromEntries(balances.map(item => [item.symbol, item.baseValue]));
  return { date: report.toDate, value, securities, cashByCurrency };
}

function equityValue({ value, securities, cashByCurrency }, excluded) {
  // 旧记录或仅有汇总的报表保留原净值，只扣除当日明确记录的币种。
  if (!excluded.length || !cashByCurrency) return value;
  if (value !== null && excluded.every(symbol => cashByCurrency[symbol] !== null)) {
    return excluded.reduce((sum, symbol) => sum - (cashByCurrency[symbol] ?? 0), value);
  }
  // 多笔外币缺汇率时，若它们都被排除，仍可由持仓和其余现金准确计算。
  const kept = Object.entries(cashByCurrency).filter(([symbol]) => !excluded.includes(symbol));
  if (!Number.isFinite(securities) || kept.some(([, amount]) => amount === null)) return null;
  return kept.reduce((sum, [, amount]) => sum + amount, securities);
}

export function portfolioEquity(report, excluded = []) {
  return equityValue(equityPoint(report), excluded);
}

export function equitySeries(history, excluded = []) {
  return history.map(item => ({ date: item.date, value: equityValue(item, excluded) }))
    .filter(item => Number.isFinite(item.value));
}

export function equityChange(history, report, excluded = []) {
  const date = reportDay(report.toDate);
  if (!date) return null;
  // 只与报表日之前的最近一条记录比较，排除同日刷新和回查历史时缓存中的较新记录。
  const previous = equitySeries(mergeEquityHistory(history, null), excluded).filter(item => item.date < date).at(-1);
  const value = portfolioEquity(report, excluded);
  if (!previous || !Number.isFinite(value)) return null;
  return { amount: value - previous.value, previousDate: previous.date };
}

export function mergeEquityHistory(history, entry) {
  // 同一天以后写入的有效净值为准，按日期排序后再截取最近的记录。
  const byDate = new Map();
  for (const item of [...(Array.isArray(history) ? history : []), entry]) {
    const date = reportDay(item?.date);
    if (!date) continue;
    const point = { date, value: item.value };
    const cash = item.cashByCurrency;
    if (cash === null || (cash && typeof cash === 'object' && !Array.isArray(cash)
      && Object.entries(cash).every(([symbol, amount]) => /^[A-Z]{3}$/.test(symbol) && (amount === null || Number.isFinite(amount))))) {
      point.cashByCurrency = cash;
      if (Number.isFinite(item.securities)) point.securities = item.securities;
    }
    // 无汇总且缺汇率的报表没有完整净值，但排除未折算的币种后仍能使用。
    const partial = point.value === null && Number.isFinite(point.securities)
      && point.cashByCurrency && Object.values(point.cashByCurrency).includes(null);
    if (Number.isFinite(point.value) || partial) byDate.set(date, point);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-HISTORY_LIMIT);
}

export function readEquityHistory(queryId, storage) {
  try { return mergeEquityHistory(JSON.parse((storage ?? localStorage).getItem(prefix + encodeURIComponent(queryId))), null); }
  catch { return []; }
}

export function recordEquity(history, report) {
  return mergeEquityHistory(history, equityPoint(report));
}

export function saveEquityHistory(queryId, history, storage = localStorage) {
  storage.setItem(prefix + encodeURIComponent(queryId), JSON.stringify(history));
}
