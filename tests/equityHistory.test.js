import test from "node:test";
import assert from "node:assert/strict";
import { equityChange, equitySeries, mergeEquityHistory, readEquityHistory, recordEquity, saveEquityHistory, reportDay, portfolioEquity } from "../src/equityHistory.js";

test("uses report end date, overwrites same day, sorts and retains 60 distinct dates", () => {
  let history = [];
  // 倒序写入超过上限的记录，确保按报表日期保留最新数据，而非按写入顺序截断。
  for (let i = 65; i >= 0; i--) {
    history = mergeEquityHistory(history, { date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10), value: i });
  }
  assert.equal(history.length, 60);
  assert.equal(history[0].value, 6);
  const updated = recordEquity(history, { toDate: history.at(-1).date.replaceAll('-', ''), holdings: [{ positionValue: 900 }], cashBalances: [{ currencyPrimary: 'USD', netCashBalanceSLB: 100 }] });
  assert.equal(updated.length, 60);
  assert.equal(updated.at(-1).value, 1000);
});

test("cash base summary is counted once regardless of row order", () => {
  assert.equal(portfolioEquity({ holdings: [{ positionValue: '200' }], cashBalances: [
    { currencyPrimary: 'HKD', netCashBalanceSLB: 500 },
    { currencyPrimary: 'USD', netCashBalanceSLB: 80 },
    { currencyPrimary: 'BASE_SUMMARY', netCashBalanceSLB: 100 }
  ] }), 300);
});

test('cash exclusions use each day’s converted balances, including negatives, without changing stored equity', () => {
  // 两天的港币余额和汇率都不同，能检出用最新汇率重算旧净值的错误。
  const first = { toDate: '20261201', holdings: [{ positionValue: 300 }], cashBalances: [
    { currencyPrimary: 'HKD', netCashBalanceSLB: 200, fxRateToBase: .12 },
    { currencyPrimary: 'USD', netCashBalanceSLB: 50 },
    { currencyPrimary: 'BASE_SUMMARY', netCashBalanceSLB: 74 }
  ] };
  const next = { toDate: '20261202', holdings: [{ positionValue: 310 }], cashBalances: [
    { currencyPrimary: ' hkd ', netCashBalanceSLB: 400, fxRateToBase: .125 },
    { currencyPrimary: 'USD', netCashBalanceSLB: 60 },
    { currencyPrimary: 'EUR', netCashBalanceSLB: -8 },
    { currencyPrimary: 'BASE_SUMMARY', netCashBalanceSLB: 100 }
  ] };
  const history = recordEquity(recordEquity([], first), next);
  const stored = JSON.stringify(history);
  const loaded = readEquityHistory('test', { getItem: () => stored });
  assert.equal(portfolioEquity(next, ['HKD']), 360);
  assert.equal(portfolioEquity(next, ['EUR']), 420);
  assert.deepEqual(equitySeries(loaded, ['HKD']), [
    { date: '2026-12-01', value: 350 }, { date: '2026-12-02', value: 360 }
  ]);
  assert.deepEqual(equityChange(loaded, next, ['HKD']), { amount: 10, previousDate: '2026-12-01' });
  assert.deepEqual(equitySeries(loaded, ['USD', 'HKD', 'EUR']).map(item => item.value), [300, 310]);
  assert.deepEqual(equitySeries(loaded, []).map(item => item.value), [374, 410]);
  assert.equal(JSON.stringify(loaded), stored);
});

test('excluding cash keeps legacy totals and summary-only dates until the currency is explicitly reported', () => {
  const history = recordEquity([{ date: '2026-12-01', value: 500 }], {
    toDate: '20261202', cashBalances: [{ currencyPrimary: 'BASE_SUMMARY', netCashBalanceSLB: 150 }]
  });
  const report = { toDate: '20261202', holdings: [{ positionValue: 100 }], cashBalances: [
    { currencyPrimary: 'USD', netCashBalanceSLB: 30 }, { currencyPrimary: 'HKD', netCashBalanceSLB: 160, fxRateToBase: .125 }
  ] };
  assert.deepEqual(equitySeries(history, ['HKD']), [
    { date: '2026-12-01', value: 500 }, { date: '2026-12-02', value: 150 }
  ]);
  assert.deepEqual(equityChange(history, report, ['HKD']), { amount: -370, previousDate: '2026-12-01' });
  const withDetails = recordEquity(history, report);
  assert.deepEqual(equitySeries(withDetails, ['HKD']), [
    { date: '2026-12-01', value: 500 }, { date: '2026-12-02', value: 130 }
  ]);
  assert.deepEqual(equitySeries(withDetails, ['EUR']), equitySeries(withDetails));
  assert.deepEqual(equitySeries(withDetails).map(item => item.value), [500, 150]);
});

test('unknown foreign rates do not turn native amounts into dollars or prevent excluding all unpriced cash', () => {
  // 汇总只给出两笔外币和美元的合计，无法单独扣掉某笔外币，但可以同时排除两笔。
  const report = { toDate: '20261201', holdings: [{ positionValue: 100 }], cashBalances: [
    { currencyPrimary: 'BASE_SUMMARY', netCashBalanceSLB: 120 },
    { currencyPrimary: 'USD', netCashBalanceSLB: 60 },
    { currencyPrimary: 'HKD', netCashBalanceSLB: 400 },
    { currencyPrimary: 'EUR', netCashBalanceSLB: 9 }
  ] };
  assert.equal(portfolioEquity(report, ['USD']), 160);
  assert.equal(portfolioEquity(report, ['HKD']), null);
  assert.equal(portfolioEquity(report, ['HKD', 'EUR']), 160);
  const history = recordEquity([], report);
  assert.deepEqual(equitySeries(history, ['EUR']), []);
  assert.equal(equitySeries(history, ['HKD', 'EUR'])[0].value, 160);
});

test('when both summary and FX are missing, excluding the unpriced cash restores the same net value in the chart', () => {
  const report = { toDate: '20261228', holdings: [{ positionValue: 100 }], cashBalances: [
    { currencyPrimary: 'USD', netCashBalanceSLB: 30 },
    { currencyPrimary: 'HKD', netCashBalanceSLB: 500 }
  ] };
  const stored = JSON.stringify(recordEquity([], report));
  const history = readEquityHistory('test', { getItem: () => stored });
  assert.equal(portfolioEquity(report), null);
  assert.deepEqual(equitySeries(history), []);
  assert.equal(portfolioEquity(report, ['HKD']), 130);
  assert.deepEqual(equitySeries(history, ['HKD']), [{ date: '2026-12-28', value: 130 }]);
});

test("invalid dates and non-finite stored values are discarded; zero and negative values survive", () => {
  assert.equal(reportDay('20260230'), null);
  assert.equal(reportDay('20261203'), '2026-12-03');
  assert.deepEqual(mergeEquityHistory([{ date: '20261201', value: 0 }, { date: '20261202', value: -10 }, { date: '20260230', value: 200 }, { date: '20261203', value: Infinity }], null), [
    { date: '2026-12-01', value: 0 }, { date: '2026-12-02', value: -10 }
  ]);
});

test("browser history survives reload and remains separated by query", () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const history = recordEquity([], { toDate: "20261203", holdings: [{ positionValue: 100 }], cashBalances: [] });
  saveEquityHistory('query-a', history, storage);
  assert.deepEqual(readEquityHistory('query-a', storage), history);
  assert.deepEqual(readEquityHistory('query-b', storage), []);
  assert.deepEqual(readEquityHistory('broken', { getItem: () => '{' }), []);
  assert.deepEqual(readEquityHistory('blocked', { getItem: () => { throw new Error('blocked'); } }), []);
});

test("equity change uses the nearest earlier date, including cash, and ignores same-day/newer entries", () => {
  // 回查周一报表时，历史里即使已有周二记录，也应与上周五的净值比较。
  const report = { toDate: '20261207', holdings: [{ positionValue: 800 }], cashBalances: [{ currencyPrimary: 'USD', netCashBalanceSLB: 200 }] };
  const history = [
    { date: '2026-12-08', value: 1300 }, { date: '2026-12-07', value: 1000 },
    { date: '2026-12-04', value: 950 }, { date: '2026-12-03', value: 700 }
  ];
  assert.deepEqual(equityChange(history, report), { amount: 50, previousDate: '2026-12-04' });
  report.holdings[0].positionValue = 700;
  assert.equal(equityChange(history, report).amount, -50);
  report.holdings[0].positionValue = 750;
  assert.equal(equityChange(history, report).amount, 0);
});

test("equity change is unavailable without an earlier valid observation or report date", () => {
  const report = { toDate: '20261207', holdings: [], cashBalances: [] };
  assert.equal(equityChange([], report), null);
  assert.equal(equityChange([{ date: '20261207', value: 100 }], report), null);
  assert.equal(equityChange([{ date: '20261204', value: Infinity }], report), null);
  assert.equal(equityChange([{ date: '20261204', value: 100 }], { ...report, toDate: 'bad' }), null);
  assert.deepEqual(equityChange([{ date: '20261204', value: 0 }], report), { amount: 0, previousDate: '2026-12-04' });
});
