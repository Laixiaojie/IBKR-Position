import test from "node:test";
import assert from "node:assert/strict";
import { mergeEquityHistory, readEquityHistory, recordEquity, saveEquityHistory, reportDay, portfolioEquity } from "../src/equityHistory.js";
import { sampleReport, sampleEquityHistory } from "../src/sampleReport.js";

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
  const history = recordEquity([], sampleReport);
  saveEquityHistory('query-a', history, storage);
  assert.deepEqual(readEquityHistory('query-a', storage), history);
  assert.deepEqual(readEquityHistory('query-b', storage), []);
  assert.deepEqual(readEquityHistory('broken', { getItem: () => '{' }), []);
  assert.deepEqual(readEquityHistory('blocked', { getItem: () => { throw new Error('blocked'); } }), []);
});

test("demo has 60 dated points and ends at the displayed portfolio equity", () => {
  assert.equal(sampleEquityHistory.length, 60);
  assert.equal(new Set(sampleEquityHistory.map(item => item.date)).size, 60);
  assert.equal(sampleEquityHistory.at(-1).date, reportDay(sampleReport.toDate));
  assert.equal(sampleEquityHistory.at(-1).value, Math.round(portfolioEquity(sampleReport) * 100) / 100);
});
