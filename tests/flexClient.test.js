import test from "node:test";
import assert from "node:assert/strict";
import { parseStatement, fetchFrontendStatement, flexDateRange } from "../src/flexClient.js";

const statement = "CurrencyPrimary|NetCashBalanceSLB\nBASE_SUMMARY|100\nUSD|100\n" +
  "Extra|PositionValue|Symbol|Quantity|FifoPnlUnrealized\nignored|200|AAA|2|-10\n" +
  "Symbol|Quantity|PositionValue\nBBB|3|300\n" +
  "Buy/Sell|Symbol|TradePrice|Quantity\nBUY|AAA|100|2\n";
const success = "<FlexStatementResponse><Status>Success</Status><ReferenceCode>123456</ReferenceCode><Url>https://untrusted.invalid</Url></FlexStatementResponse>";
const pending = "<FlexStatementResponse><Status>Warn</Status><ErrorCode>1019</ErrorCode></FlexStatementResponse>";
const reply = body => ({ ok: true, text: async () => body });

test("parses reordered/repeated headers, cash, trades, missing fields and FIFO loss", () => {
  const report = parseStatement(statement);
  assert.equal(report.cashBalances.length, 2);
  assert.equal(report.holdings[0].fifoPnlUnrealized, -10);
  assert.equal(report.holdings[1].fifoPnlUnrealized, null);
  assert.equal(report.holdings[1].weight, .6);
  assert.equal(report.trades[0].side, "BUY");
  assert.equal(report.trades[0].quantity, 2);
  assert.deepEqual(parseStatement("Symbol|Quantity|PositionValue\n").holdings, []);
});

test("rejects XML errors and unsupported content rather than showing an empty account", () => {
  for (const text of [pending, "", "<html>Unavailable</html>", "Symbol,Quantity,PositionValue\nAAA,2,100"])
    assert.throws(() => parseStatement(text), { code: "directFormat" });
});

test("date range clamps end of month and handles year boundaries", () => {
  assert.deepEqual(flexDateRange(new Date(2024, 3, 1)), { fromDate: "20240229", toDate: "20240329" });
  assert.deepEqual(flexDateRange(new Date(2026, 0, 1)), { fromDate: "20251130", toDate: "20251231" });
});

test("selected end date controls the month range and rejects invalid/future dates", async () => {
  const now = new Date(2026, 11, 9);
  assert.deepEqual(flexDateRange(now, "2026-12-07"), { fromDate: "20261107", toDate: "20261207" });
  assert.deepEqual(flexDateRange(now, "2024-05-31"), { fromDate: "20240430", toDate: "20240531" });
  for (const value of ["2026-02-30", "2026-12-09", "2026-12-10", "20261207"])
    assert.throws(() => flexDateRange(now, value), { code: "invalidEndDate" });
  const calls = [];
  const report = await fetchFrontendStatement({ token: "test", queryId: "77", fromDate: "2026-10-15", toDate: "2026-12-07" }, {
    now, wait: async () => {}, fetcher: async url => { calls.push(new URL(url, "http://localhost")); return reply(calls.length === 1 ? success : statement); }
  });
  assert.equal(calls[0].searchParams.get("td"), "20261207");
  assert.equal(calls[0].searchParams.get("fd"), "20261015");
  assert.equal(report.fromDate, "20261015");
  assert.equal(report.toDate, "20261207");
});

test("custom ranges validate ordering, dates and the inclusive 365-day limit", () => {
  const now = new Date(2026, 11, 9);
  assert.deepEqual(flexDateRange(now, "2026-12-07", "2026-12-07"), { fromDate: "20261207", toDate: "20261207" });
  assert.deepEqual(flexDateRange(now, "2025-12-31", "2025-01-01"), { fromDate: "20250101", toDate: "20251231" });
  assert.throws(() => flexDateRange(now, "2024-12-31", "2024-01-01"), { code: "dateRangeTooLong" });
  assert.throws(() => flexDateRange(now, "2026-12-07", "2026-12-08"), { code: "invalidDateRange" });
  assert.throws(() => flexDateRange(now, "2026-12-07", "2026-02-30"), { code: "invalidDateRange" });
});

test("end dates reject weekends and defaults step back to Friday", () => {
  const now = new Date(2026, 11, 9);
  for (const day of ['2026-12-05', '2026-12-06']) assert.throws(() => flexDateRange(now, day), { code: 'weekendEndDate' });
  for (const day of [5, 6, 7]) assert.equal(flexDateRange(new Date(2026, 11, day)).toDate, '20261204');
  assert.equal(flexDateRange(now, '2026-12-07', '2026-12-06').fromDate, '20261206');
});

test("frontend flow uses same-origin Vite proxy, reference code, and retries pending reports", async () => {
  const calls = [], waits = [], responses = [success, pending, statement];
  const result = await fetchFrontendStatement({ token: "test&token", queryId: "77" }, {
    fetcher: async (url, options) => { calls.push({ url: new URL(url, "http://localhost:5173"), options }); return reply(responses.shift()); },
    wait: async ms => waits.push(ms), now: new Date(2026, 11, 9)
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url.searchParams.get("t"), "test&token");
  assert.equal(calls[0].url.searchParams.get("q"), "77");
  assert.equal(calls[1].url.searchParams.get("q"), "123456");
  assert.equal(calls[0].url.searchParams.get("fd"), "20261108");
  assert.equal(calls[1].url.searchParams.has("fd"), false);
  assert.equal(calls[1].url.searchParams.has("td"), false);
  assert.ok(calls.every(call => call.url.origin === "http://localhost:5173" && call.url.pathname.startsWith("/ibkr-flex/")));
  assert.ok(calls.every(call => call.options.credentials === "omit"));
  assert.deepEqual(waits, [2000, 3000]);
  assert.equal(result.toDate, "20261208");
  assert.equal(result.holdings.length, 2);
});

test("network failure and invalid token stop without exposing credentials", async () => {
  await assert.rejects(fetchFrontendStatement({ token: "secret", queryId: "77" }, {
    fetcher: async () => { throw new TypeError("Failed to fetch secret"); }
  }), { message: "directNetwork" });
  await assert.rejects(fetchFrontendStatement({ token: "secret", queryId: "77" }, {
    fetcher: async () => reply("<Status>Fail</Status><ErrorCode>1015</ErrorCode>")
  }), { message: "IBKR 1015" });
});

test("report polling is bounded", async () => {
  let count = 0;
  await assert.rejects(fetchFrontendStatement({ token: "test", queryId: "77" }, {
    fetcher: async () => reply(count++ ? pending : success), wait: async () => {}
  }), { code: "directPending" });
  assert.equal(count, 7);
});

test("SendRequest 1003 explains the failed stage and does not invent a reference code", async () => {
  const calls = [];
  await assert.rejects(fetchFrontendStatement({ token: "test", queryId: "77" }, {
    fetcher: async url => { calls.push(url); return reply("<Status>Fail</Status><ErrorCode>1003</ErrorCode>"); },
    wait: async () => {}
  }), { code: "IBKR 1003", stage: "SendRequest" });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith("/ibkr-flex/SendRequest?"));
});
