import test from "node:test";
import assert from "node:assert/strict";
import { readReportCache, saveReportCache } from "../src/reportCache.js";
import { portfolioEquity, readEquityHistory, recordEquity, saveEquityHistory } from "../src/equityHistory.js";

const report = {
  fromDate: "20261109", toDate: "20261209",
  holdings: [{ symbol: "TEST", quantity: 2, positionValue: 120, fifoPnlUnrealized: -5 }],
  cashBalances: [{ currencyPrimary: "USD", netCashBalanceSLB: 30 }],
  trades: [{ side: "BUY", symbol: "TEST", quantity: 2, tradePrice: 62.5 }]
};
function memory() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test("a new session restores report, display date, FX and existing equity history without credentials", () => {
  const storage = memory();
  saveEquityHistory("77", recordEquity([], report), storage);
  saveReportCache("77", { ...report, token: "not-for-cache", rawStatement: "duplicated raw text" }, 7.15, "2026-12-09", storage);
  const cached = readReportCache("77", storage);
  assert.deepEqual(cached.report, report);
  assert.equal(portfolioEquity(cached.report), 150);
  assert.equal(cached.fxRate, 7.15);
  assert.equal(cached.fxDate, "2026-12-09");
  assert.deepEqual(readEquityHistory("77", storage), [{ date: "2026-12-09", value: 150 }]);
  assert.equal(JSON.stringify(cached).includes("not-for-cache"), false);
  assert.equal(cached.report.rawStatement, undefined);
});

test("latest successful query replaces the cache, including a deliberately older report date", () => {
  const storage = memory();
  saveReportCache("77", report, 7.15, "", storage);
  const older = { ...report, toDate: "20261208", holdings: [] };
  saveReportCache("77", older, null, "", storage);
  assert.deepEqual(readReportCache("77", storage).report, older);
  assert.equal(readReportCache("77", storage).fxRate, null);
  assert.equal(readReportCache("other", storage), null);
  assert.equal(readReportCache("", storage), null);
});

test("missing, corrupt and unavailable storage fall back safely; invalid reports do not overwrite cache", () => {
  assert.equal(readReportCache("77", memory()), null);
  for (const value of ['{', 'null', '{"report":{}}', JSON.stringify({ report: { ...report, holdings: [null] } })]) {
    assert.equal(readReportCache("77", { getItem: () => value }), null);
  }
  assert.equal(readReportCache("77", { getItem: () => { throw new Error("blocked"); } }), null);
  const storage = memory();
  saveReportCache("77", report, 7.15, "", storage);
  assert.throws(() => saveReportCache("77", { ...report, toDate: "20260230" }, null, "", storage));
  assert.deepEqual(readReportCache("77", storage).report, report);
  assert.throws(() => saveReportCache("77", report, null, "", { setItem: () => { throw new Error("quota"); } }), /quota/);
});

test("unavailable FX never falls back to the demo rate and empty real portfolios remain cacheable", () => {
  const storage = memory();
  const empty = { ...report, holdings: [], cashBalances: [], trades: [] };
  for (const rate of [null, 0, -1, "7.2", Infinity]) {
    saveReportCache("77", empty, rate, "", storage);
    assert.equal(readReportCache("77", storage).fxRate, null);
    assert.deepEqual(readReportCache("77", storage).report, empty);
  }
});
