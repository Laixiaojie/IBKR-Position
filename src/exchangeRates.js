import { cashBreakdown } from './cashBalances.js';
import { reportDay } from './equityHistory.js';

const pairs = ['USD/CNY', 'USD/HKD', 'HKD/CNY'];

function quote(rate, date) {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return { rate, date: reportDay(date) ?? '' };
}

export async function fetchExchangeRate(from, to, fetcher = fetch) {
  const base = String(from ?? '').trim().toUpperCase();
  const symbols = String(to ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(symbols) || base === symbols) return null;
  try {
    const params = new URLSearchParams({ base, symbols });
    const response = await fetcher(`https://api.frankfurter.dev/v1/latest?${params}`, {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (data.base !== base || (data.amount != null && data.amount !== 1)) return null;
    return quote(data.rates?.[symbols], data.date);
  } catch { return null; }
}

export async function fetchExchangeRates(fetcher = fetch) {
  return Object.fromEntries(await Promise.all(pairs.map(async pair => {
    const [from, to] = pair.split('/');
    return [pair, await fetchExchangeRate(from, to, fetcher)];
  })));
}

export function normalizeQuotes(quotes) {
  return Object.fromEntries(pairs.map(pair => [pair, quote(quotes[pair]?.rate, quotes[pair]?.date)]));
}

// 优先使用报表汇率或可由汇总反推的金额。只为同日报表生成换算副本。
export function withHkdFallback(report, quotes) {
  const { rate, date } = quotes['USD/HKD'] ?? {};
  if (!Number.isFinite(rate) || rate <= 0 || !date || reportDay(report?.toDate) !== date) return report;
  const { balances } = cashBreakdown(report.cashBalances);
  const hkd = balances.find(item => item.symbol === 'HKD');
  if (hkd?.baseValue !== null) return report;
  return {
    ...report,
    cashBalances: report.cashBalances.map(row => row.currencyPrimary?.trim().toUpperCase() === 'HKD'
      ? { ...row, fallbackBaseValue: hkd.value / rate } : row)
  };
}
