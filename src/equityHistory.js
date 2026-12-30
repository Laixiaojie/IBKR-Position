import { cashBreakdown } from './cashBalances.js';

const prefix = "totalview.equityHistory.v1.";
export const HISTORY_LIMIT = 60;
export const MIN_TREND_DAYS = 5;

// 设置可能来自本地存储的字符串。天数无效或越界时，默认显示全部可保留的记录。
export function normalizeTrendDays(value) {
  const days = Number(value);
  return Number.isInteger(days) && days >= MIN_TREND_DAYS && days <= HISTORY_LIMIT ? days : HISTORY_LIMIT;
}

// 把报表和日期控件的日期统一为 YYYY-MM-DD。按 UTC 解析后再比对，排除 2 月 30 日等溢出日期。
export function reportDay(value) {
  const text = String(value || "").replaceAll("-", "");
  if (!/^\d{8}$/.test(text)) return null;
  const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}`;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? iso : null;
}

// 生成截止日快照，除净值外还记录证券市值和现金明细，便于切换币种开关后重新计算。
function equityPoint(report) {
  const securities = (report.holdings || []).reduce((sum, row) => sum + (Number(row.positionValue) || 0), 0);
  const { balances, total } = cashBreakdown(report.cashBalances);
  const value = total === null ? null : securities + total;
  // 只存各币种在报表日的折算值。仅有非零汇总行时，无法判断其中包含哪些币种。
  const cashByCurrency = !balances.length && total !== 0 ? null
    : Object.fromEntries(balances.map(item => [item.symbol, item.baseValue]));
  return { date: report.toDate, value, securities, cashByCurrency };
}

// 从单日快照中排除指定币种的现金；若剩余资产仍无法准确折算，返回 null。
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

// 当前报表与历史曲线共用同一套现金排除规则，结果以美元计。
export function portfolioEquity(report, excluded = []) {
  return equityValue(equityPoint(report), excluded);
}

// 按原顺序生成图表数据，跳过无法计算的日期，避免折线误降到零。
export function equitySeries(history, excluded = []) {
  return history.map(item => ({ date: item.date, value: equityValue(item, excluded) }))
    .filter(item => Number.isFinite(item.value));
}

// 用相同的现金范围计算两期净值差，并返回比较基准日；缺少可比数据时返回 null。
export function equityChange(history, report, excluded = []) {
  const date = reportDay(report.toDate);
  if (!date) return null;
  // 只与报表日之前的最近一条记录比较，排除同日刷新和回查历史时缓存中的较新记录。
  const previous = equitySeries(mergeEquityHistory(history, null), excluded).filter(item => item.date < date).at(-1);
  const value = portfolioEquity(report, excluded);
  if (!previous || !Number.isFinite(value)) return null;
  return { amount: value - previous.value, previousDate: previous.date };
}

// 合并并校验快照。同一天只保留最后一条有效记录，按日期排序后截取最近的 HISTORY_LIMIT 条。
export function mergeEquityHistory(history, entry) {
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

// 按查询模板读取并校验历史；存储不可用或 JSON 损坏时从空历史开始。
export function readEquityHistory(queryId, storage) {
  try { return mergeEquityHistory(JSON.parse((storage ?? localStorage).getItem(prefix + encodeURIComponent(queryId))), null); }
  catch { return []; }
}

// 返回合入报表后的新数组，不写入存储，允许页面临时补齐旧记录的现金明细。
export function recordEquity(history, report) {
  return mergeEquityHistory(history, equityPoint(report));
}

// 各查询模板独立保存历史，写入失败交给页面提示，不影响内存中的净值。
export function saveEquityHistory(queryId, history, storage = localStorage) {
  storage.setItem(prefix + encodeURIComponent(queryId), JSON.stringify(history));
}
