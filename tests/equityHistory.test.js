import test from "node:test";
import assert from "node:assert/strict";
import { equityChange, mergeEquityHistory, readEquityHistory, recordEquity, saveEquityHistory, reportDay, portfolioEquity } from "../src/equityHistory.js";

test("uses report end date, overwrites same day, sorts and retains 60 distinct dates", () => {
  let history = [];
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
