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

// 用同一个内存存储模拟页面重开后的读取，报表缓存和净值历史仍使用各自的键。
function memory() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}
const quotes = {
  "USD/CNY": { rate: 7.15, date: "2026-12-09" },
  "USD/HKD": { rate: 7.8, date: "2026-12-08" },
  "HKD/CNY": { rate: .85134, date: "2026-12-09" }
};

test("a new session restores report, display date, FX and existing equity history without credentials", () => {
  const storage = memory();
  saveEquityHistory("77", recordEquity([], report), storage);
  // 在报表和报价两处都放入额外字段，检查恢复的快照是否只包含展示数据。
  saveReportCache("77", { ...report, token: "not-for-cache", rawStatement: "duplicated raw text" },
    { ...quotes, token: "not-for-cache" }, storage);
  const cached = readReportCache("77", storage);
  assert.deepEqual(cached.report, report);
  assert.equal(portfolioEquity(cached.report), 150);
  assert.deepEqual(cached.quotes, quotes);
  assert.deepEqual(readEquityHistory("77", storage), [
    { date: "2026-12-09", value: 150, securities: 120, cashByCurrency: { USD: 30 } }
  ]);
  assert.equal(JSON.stringify(cached).includes("not-for-cache"), false);
  assert.equal(cached.report.rawStatement, undefined);
});

test("latest successful query replaces the cache, including a deliberately older report date", () => {
  const storage = memory();
  saveReportCache("77", report, quotes, storage);
  // 最近一次查询可以是回查旧日期，恢复时应以用户最后查看的报表为准。
  const older = { ...report, toDate: "20261208", holdings: [] };
  saveReportCache("77", older, {}, storage);
  assert.deepEqual(readReportCache("77", storage).report, older);
  assert.equal(readReportCache("77", storage).quotes['USD/CNY'], null);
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
  saveReportCache("77", report, quotes, storage);
  assert.throws(() => saveReportCache("77", { ...report, toDate: "20260230" }, {}, storage));
  assert.deepEqual(readReportCache("77", storage).report, report);
  assert.throws(() => saveReportCache("77", report, {}, { setItem: () => { throw new Error("quota"); } }), /quota/);
});

test("unavailable FX remains null and empty real portfolios remain cacheable", () => {
  const storage = memory();
  const empty = { ...report, holdings: [], cashBalances: [], trades: [] };
  for (const rate of [null, 0, -1, "7.2", Infinity]) {
    saveReportCache("77", empty, { "USD/CNY": { rate }, "USD/HKD": { rate }, "HKD/CNY": { rate } }, storage);
    assert.deepEqual(readReportCache("77", storage).quotes, { "USD/CNY": null, "USD/HKD": null, "HKD/CNY": null });
    assert.deepEqual(readReportCache("77", storage).report, empty);
  }
});
