import { numeric } from './format.js';

// 卡片和净值都按报表日汇率折算；汇总行不作为额外的现金余额。
export function cashBreakdown(rows = []) {
  const byCurrency = new Map();
  let summary = null;
  for (const row of rows) {
    const symbol = row.currencyPrimary?.trim().toUpperCase();
    const value = numeric(row.netCashBalanceSLB);
    if (symbol === 'BASE_SUMMARY') summary = value;
    if (!/^[A-Z]{3}$/.test(symbol) || value === null || (symbol !== 'USD' && value === 0)) continue;
    const rate = symbol === 'USD' ? 1 : numeric(row.fxRateToBase);
    byCurrency.set(symbol, { symbol, value, baseValue: rate > 0 ? value * rate : numeric(row.fallbackBaseValue) });
  }
  const balances = [...byCurrency.values()];
  const known = balances.reduce((sum, item) => sum + (item.baseValue ?? 0), 0);
  const missing = balances.filter(item => item.baseValue === null);
  // 只有一笔外币缺汇率时，可以从汇总中反推出其本位币金额。
  if (summary !== null && missing.length === 1) missing[0].baseValue = summary - known;
  return { balances, total: summary ?? (missing.length ? null : known) };
}
