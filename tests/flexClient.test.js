import test from "node:test";
import assert from "node:assert/strict";
import { parseStatement, fetchFrontendStatement, flexDateRange } from "../src/flexClient.js";

// 两段持仓故意使用不同列序，且第二段缺少盈亏列，用来检查解析器是否按新表头重新映射。
const statement = "CurrencyPrimary|NetCashBalanceSLB\nBASE_SUMMARY|100\nUSD|100\n" +
  "Extra|PositionValue|Symbol|Quantity|FifoPnlUnrealized\nignored|200|AAA|2|-10\n" +
  "Symbol|Quantity|PositionValue\nBBB|3|300\n" +
  "Buy/Sell|Symbol|TradePrice|Quantity\nBUY|AAA|100|2\n";
const success = "<FlexStatementResponse><Status>Success</Status><ReferenceCode>123456</ReferenceCode><Url>https://untrusted.invalid</Url></FlexStatementResponse>";
const pending = "<FlexStatementResponse><Status>Warn</Status><ErrorCode>1019</ErrorCode></FlexStatementResponse>";
// 用同一种文本响应模拟提交阶段的 XML 和轮询成功后的竖线分隔报表。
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

test("preserves reported FIFO profit and zero with extra columns and no trades", () => {
  const report = parseStatement(`CurrencyPrimary|NetCashBalanceSLB
BASE_SUMMARY|100
HKD|-0.01
USD|100.01
Symbol|Quantity|MarkPrice|PositionValue|CostBasisMoney|Weight|FifoPnlUnrealized
AAA|2|50|100|80|0|19.99
BBB|3|100|300|300|0|0
Buy/Sell|Symbol|TradePrice|Quantity|Weight`);
  assert.equal(report.cashBalances.length, 3);
  assert.deepEqual(report.holdings.map(row => row.fifoPnlUnrealized), [19.99, 0]);
  assert.equal(report.holdings[1].weight, .75);
  assert.deepEqual(report.trades, []);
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
    now, wait: async () => {}, fetcher: async (url, options) => { calls.push(JSON.parse(options.body)); return reply(calls.length === 1 ? success : statement); }
  });
  assert.equal(calls[0].td, "20261207");
  assert.equal(calls[0].fd, "20261015");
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

test("frontend posts credentials in the body, follows reference code and retries pending reports", async () => {
  // 依次模拟提交成功、生成中、生成完成；记录等待时长而不实际延时。
  const calls = [], waits = [], responses = [success, pending, statement];
  const result = await fetchFrontendStatement({ token: "test&token", queryId: "77" }, {
    fetcher: async (url, options) => { calls.push({ url: new URL(url), params: JSON.parse(options.body), options }); return reply(responses.shift()); },
    wait: async ms => waits.push(ms), now: new Date(2026, 11, 9)
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].params.t, "test&token");
  assert.equal(calls[0].params.q, "77");
  assert.equal(calls[1].params.q, "123456");
  assert.equal(calls[0].params.fd, "20261108");
  assert.equal("fd" in calls[1].params, false);
  assert.equal("td" in calls[1].params, false);
  assert.ok(calls.every(call => call.url.protocol === "https:" && call.url.pathname.startsWith("/ibkr-flex/") && !call.url.search));
  assert.ok(calls.every(call => call.options.credentials === "omit" && call.options.method === "POST"));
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
  // 总请求数包含一次提交和六次轮询，不能在轮询超时后重新提交。
  assert.equal(count, 7);
});

test("SendRequest 1003 explains the failed stage and does not invent a reference code", async () => {
  const calls = [];
  await assert.rejects(fetchFrontendStatement({ token: "test", queryId: "77" }, {
    fetcher: async url => { calls.push(url); return reply("<Status>Fail</Status><ErrorCode>1003</ErrorCode>"); },
    wait: async () => {}
  }), { code: "IBKR 1003", stage: "SendRequest" });
  assert.equal(calls.length, 1);
  assert.ok(new URL(calls[0]).pathname === "/ibkr-flex/SendRequest");
});

test("refresh keeps an unrecorded selected range even when other dates are cached", async () => {
  const calls = [];
  const report = await fetchFrontendStatement({ token: 'test', queryId: '77', fromDate: '2026-11-01', toDate: '2026-12-07' }, {
    now: new Date(2026, 11, 11), history: [{ date: '2026-12-10', value: 100 }], currentReport: { toDate: '20261210' },
    wait: async () => {}, fetcher: async (url, options) => { calls.push(JSON.parse(options.body)); return reply(calls.length === 1 ? success : statement); }
  });
  assert.equal(calls[0].fd, '20261101');
  assert.equal(calls[0].td, '20261207');
  assert.equal(report.toDate, '20261207');
});

test("a recorded date advances to the latest eligible day and always makes both requests", async () => {
  // 当前报表和有效的净值历史都能证明该日已查过，净值为零也应命中。
  for (const options of [
    { history: [{ date: '2026-12-07', value: 0 }] },
    { history: [], currentReport: { toDate: '20261207' } },
    { history: [{ date: '20261207', value: 100 }, { date: '20261210', value: 200 }] }
  ]) {
    const credentials = { token: 'test', queryId: '77', fromDate: '2026-11-01', toDate: '2026-12-07' };
    const calls = [];
    const report = await fetchFrontendStatement(credentials, {
      ...options, now: new Date(2026, 11, 11), wait: async () => {},
      fetcher: async (url, request) => { calls.push({ url, body: JSON.parse(request.body) }); return reply(calls.length === 1 ? success : statement); }
    });
    assert.equal(calls.length, 2);
    assert.ok(calls[0].url.endsWith('/SendRequest'));
    assert.equal(calls[0].body.fd, '20261210');
    assert.equal(calls[0].body.td, '20261210');
    assert.ok(calls[1].url.endsWith('/GetStatement'));
    assert.equal(calls[1].body.q, '123456');
    assert.equal(report.fromDate, '20261210');
    assert.equal(report.toDate, '20261210');
    assert.equal(credentials.toDate, '2026-12-07', 'date resolution must not mutate saved credentials before success');
  }
});

test("already cached latest day still refreshes, skipping weekends and handling year boundaries", async () => {
  for (const [now, latest] of [
    [new Date(2026, 11, 12), '20261211'],
    [new Date(2026, 11, 13), '20261211'],
    [new Date(2026, 11, 14), '20261211'],
    [new Date(2027, 0, 1), '20261231']
  ]) {
    const iso = latest.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const calls = [];
    const report = await fetchFrontendStatement({ token: 'test', queryId: '77', toDate: iso }, {
      now, history: [{ date: iso, value: 100 }], wait: async () => {},
      fetcher: async (url, options) => { calls.push(JSON.parse(options.body)); return reply(calls.length === 1 ? success : statement); }
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].fd, latest);
    assert.equal(calls[0].td, latest);
    assert.equal(report.toDate, latest);
  }
});

test("invalid history cannot advance the requested day; failed refresh does not change credentials", async () => {
  const credentials = { token: 'test', queryId: '77', fromDate: '2026-11-01', toDate: '2026-12-07' };
  const calls = [];
  await assert.rejects(fetchFrontendStatement(credentials, {
    now: new Date(2026, 11, 11), history: [null, { date: '20261207', value: Infinity }],
    fetcher: async (url, options) => { calls.push(JSON.parse(options.body)); throw new TypeError('offline'); }
  }), { code: 'directNetwork', stage: 'SendRequest' });
  assert.equal(calls[0].fd, '20261101');
  assert.equal(calls[0].td, '20261207');
  assert.equal(credentials.toDate, '2026-12-07');
});
