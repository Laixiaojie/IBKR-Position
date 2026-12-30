import { numeric } from './format.js';

// 按币种返回原币余额 value 和报表日美元金额 baseValue。总额优先取汇总行，不再叠加明细。
export function cashBreakdown(rows = []) {
  const byCurrency = new Map();
  let summary = null;
  for (const row of rows) {
    const symbol = row.currencyPrimary?.trim().toUpperCase();
    const value = numeric(row.netCashBalanceSLB);
    if (symbol === 'BASE_SUMMARY') summary = value;
    // 美元余额为零时仍显示卡片；零余额外币和 BASE_SUMMARY 不生成卡片。
    if (!/^[A-Z]{3}$/.test(symbol) || value === null || (symbol !== 'USD' && value === 0)) continue;
    const rate = symbol === 'USD' ? 1 : numeric(row.fxRateToBase);
    byCurrency.set(symbol, { symbol, value, baseValue: rate > 0 ? value * rate : numeric(row.fallbackBaseValue) });
  }
  const balances = [...byCurrency.values()];
  const known = balances.reduce((sum, item) => sum + (item.baseValue ?? 0), 0);
  const missing = balances.filter(item => item.baseValue === null);
  // 只有一笔外币缺汇率时，可以从汇总中反推出其本位币金额。
  if (summary !== null && missing.length === 1) missing[0].baseValue = summary - known;
  // 没有汇总且明细折算不全时，不能把已知金额的小计当成现金总额。
  return { balances, total: summary ?? (missing.length ? null : known) };
}
