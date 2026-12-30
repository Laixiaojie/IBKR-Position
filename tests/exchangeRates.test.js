import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchExchangeRate, fetchExchangeRates, withHkdFallback } from '../src/exchangeRates.js';
import { portfolioEquity, recordEquity, equitySeries } from '../src/equityHistory.js';
import { readReportCache } from '../src/reportCache.js';

// 故意让各货币对的报价日期不同，防止把美元兑人民币的日期套用到港币折算上。
const quotes = {
  'USD/CNY': { rate: 7.2, date: '2026-12-28' },
  'USD/HKD': { rate: 7.8, date: '2026-12-29' },
  'HKD/CNY': { rate: .85134, date: '2026-12-29' }
};
const report = { toDate: '20261229', holdings: [{ symbol: 'A', positionValue: 200 }], trades: [], cashBalances: [
  { currencyPrimary: 'USD', netCashBalanceSLB: 50 },
  { currencyPrimary: 'HKD', netCashBalanceSLB: 780, fxRateToBase: null }
] };

test('two currency codes select the Frankfurter pair directly without credentials or a proxy', async () => {
  const calls = [];
  // 根据实际请求的货币对返回报价，避免用固定响应掩盖请求方向写反的问题。
  const fetcher = async (url, options) => {
    calls.push({ url, credentials: options.credentials, referrer: options.referrerPolicy });
    const params = new URL(url).searchParams;
    const base = params.get('base'), target = params.get('symbols');
    const { rate, date } = quotes[`${base}/${target}`];
    return Response.json({ amount: 1, base, date, rates: { [target]: rate } });
  };
  assert.deepEqual(await fetchExchangeRates(fetcher), quotes);
  assert.deepEqual(calls, ['USD&symbols=CNY', 'USD&symbols=HKD', 'HKD&symbols=CNY'].map(pair => ({
    url: `https://api.frankfurter.dev/v1/latest?base=${pair}`, credentials: 'omit', referrer: 'no-referrer'
  })));
  let request;
  const other = await fetchExchangeRate(' eur ', 'jpy', async url => {
    request = url;
    return Response.json({ base: 'EUR', date: '2026-12-29', rates: { JPY: 160 } });
  });
  assert.equal(request, 'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=JPY');
  assert.deepEqual(other, { rate: 160, date: '2026-12-29' });
});

test('invalid codes, unexpected responses and network failures cannot supply a rate for another pair', async () => {
  let calls = 0;
  for (const [from, to] of [['HK', 'CNY'], ['USD', 'CNY,HKD'], ['USD', 'USD'], ['HKD&x=1', 'USD']]) {
    assert.equal(await fetchExchangeRate(from, to, () => { calls++; }), null);
  }
  assert.equal(calls, 0);
  const data = { base: 'HKD', date: '2026-12-29', rates: { CNY: .85 } };
  for (const invalid of [{ base: 'USD' }, { amount: 100 }, { rates: { USD: 1 } }, { rates: { CNY: 0 } }, { rates: { CNY: '0.85' } }]) {
    assert.equal(await fetchExchangeRate('HKD', 'CNY', async () => Response.json({ ...data, ...invalid })), null);
  }
  // 同一批查询中分别模拟断网和 HTTP 错误，成功的报价仍应保留。
  const partial = await fetchExchangeRates(async url => {
    if (url.includes('base=HKD')) throw new Error('offline');
    if (url.endsWith('symbols=HKD')) return new Response('', { status: 503 });
    return Response.json({ base: 'USD', date: '2026-12-28', rates: { CNY: 7.2 } });
  });
  assert.deepEqual(partial, { 'USD/CNY': quotes['USD/CNY'], 'USD/HKD': null, 'HKD/CNY': null });
});

test('same-day USD/HKD divides HKD into dollars for equity, history and the cash toggle without editing IBKR rows', () => {
  const adjusted = withHkdFallback(report, quotes);
  assert.equal(portfolioEquity(adjusted), 350);
  assert.equal(portfolioEquity(adjusted, ['HKD']), 250);
  const history = recordEquity([], adjusted);
  assert.equal(history[0].cashByCurrency.HKD, 100);
  assert.equal(equitySeries(history, ['HKD'])[0].value, 250);
  assert.equal(report.cashBalances[1].fxRateToBase, null);
  for (const usdHkd of [null, { rate: 7.8, date: '2026-12-30' }, { rate: 0, date: '2026-12-29' }]) {
    assert.equal(withHkdFallback(report, { ...quotes, 'USD/HKD': usdHkd }), report);
  }
});

test('IBKR direct FX and a single balance inferred from BASE_SUMMARY both outrank the reference quote', () => {
  const priced = { ...report, cashBalances: [report.cashBalances[0], { ...report.cashBalances[1], fxRateToBase: 0.125 }] };
  assert.equal(withHkdFallback(priced, quotes), priced);
  assert.equal(portfolioEquity(priced, ['USD']), 297.5);
  const summary = { ...report, cashBalances: [...report.cashBalances, { currencyPrimary: 'BASE_SUMMARY', netCashBalanceSLB: 149 }] };
  assert.equal(withHkdFallback(summary, quotes), summary);
  assert.equal(recordEquity([], summary)[0].cashByCurrency.HKD, 99);
  // 两笔外币都缺汇率时，先用同日报价折算港币，剩下的欧元金额就能由汇总反推。
  const multiple = { ...report, cashBalances: [...summary.cashBalances, { currencyPrimary: 'EUR', netCashBalanceSLB: -1 }] };
  const point = recordEquity([], withHkdFallback(multiple, quotes))[0];
  assert.equal(point.value, 349);
  assert.deepEqual(point.cashByCurrency, { USD: 50, HKD: 100, EUR: -1 });
});

test('old CNY-only report cache keeps its rate and does not invent HKD', () => {
  const cached = readReportCache('old', { getItem: () => JSON.stringify({ report, fxRate: 7.2, fxDate: '2026-12-28' }) });
  assert.deepEqual(cached.quotes, { 'USD/CNY': quotes['USD/CNY'], 'USD/HKD': null, 'HKD/CNY': null });
  assert.equal(withHkdFallback(cached.report, cached.quotes), cached.report);
});
