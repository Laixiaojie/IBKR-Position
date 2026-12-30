import { cashBreakdown } from './cashBalances.js';
import { reportDay } from './equityHistory.js';

const pairs = ['USD/CNY', 'USD/HKD', 'HKD/CNY'];

// 只接受有限正数报价。日期无效时保留汇率供展示，但不能用于报表日的现金折算。
function quote(rate, date) {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return { rate, date: reportDay(date) ?? '' };
}

// 直接查询 1 单位来源币种能兑换多少目标币种。请求失败或响应币种不符时返回 null。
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

// 并行查询各货币对，保留各自的报价日期；单个请求失败不丢弃其他结果。
export async function fetchExchangeRates(fetcher = fetch) {
  return Object.fromEntries(await Promise.all(pairs.map(async pair => {
    const [from, to] = pair.split('/');
    return [pair, await fetchExchangeRate(from, to, fetcher)];
  })));
}

// 缓存读写都只保留支持的货币对，缺失或无效的报价统一记为 null。
export function normalizeQuotes(quotes) {
  return Object.fromEntries(pairs.map(pair => [pair, quote(quotes[pair]?.rate, quotes[pair]?.date)]));
}

// 报表汇率和汇总都无法确定港币的美元价值时，才用同日 USD/HKD 报价生成报表副本。
export function withHkdFallback(report, quotes) {
  const { rate, date } = quotes['USD/HKD'] ?? {};
  if (!Number.isFinite(rate) || rate <= 0 || !date || reportDay(report?.toDate) !== date) return report;
  const { balances } = cashBreakdown(report.cashBalances);
  const hkd = balances.find(item => item.symbol === 'HKD');
  if (hkd?.baseValue !== null) return report;
  return {
    ...report,
    // USD/HKD 表示每美元对应的港币数，因此港币折回美元要除以该报价。
    cashBalances: report.cashBalances.map(row => row.currencyPrimary?.trim().toUpperCase() === 'HKD'
      ? { ...row, fallbackBaseValue: hkd.value / rate } : row)
  };
}
