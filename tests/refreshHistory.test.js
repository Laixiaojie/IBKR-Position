import test from 'node:test';
import assert from 'node:assert/strict';
import { recentTradingDays, refreshHistory } from '../src/refreshHistory.js';
import { recordEquity } from '../src/equityHistory.js';

// 固定在圣诞节后的周一，同时覆盖周末、全天休市和提前收市三种情况。
const now = new Date(2026, 11, 28);
const credentials = { token: 'test', queryId: '123', fromDate: '2026-10-01', toDate: '2026-10-30' };
const days = recentTradingDays(now);
const cached = days.map(date => ({ date, value: 0 }));
const success = '<Status>Success</Status><ReferenceCode>123</ReferenceCode>';
const statement = 'CurrencyPrimary|NetCashBalanceSLB\nUSD|500';
// 模拟代理的文本响应，让补查流程仍经过客户端的状态判断和报表解析。
const reply = text => ({ ok: true, text: async () => text });

test('eight prior sessions skip weekends and Christmas but include the early close', () => {
  assert.deepEqual(days, ['2026-12-24', '2026-12-23', '2026-12-22', '2026-12-21',
    '2026-12-18', '2026-12-17', '2026-12-16', '2026-12-15']);
  assert.equal(recentTradingDays(new Date(2027, 0, 4))[0], '2026-12-31');
});

test('refresh latest and fill only gaps, persisting each report before the next request', async () => {
  const events = [];
  let pending = true;
  // 首次轮询多等一次，把提交、轮询和保存放在同一事件序列里检查串行顺序。
  const fetcher = async (url, request) => {
    const { fd, td } = JSON.parse(request.body);
    if (url.endsWith('SendRequest')) {
      events.push([fd, td]);
      return reply(success);
    }
    events.push('poll');
    if (pending) { pending = false; return reply('<ErrorCode>1019</ErrorCode>'); }
    return reply(statement);
  };
  const history = [...cached.slice(0, 4), ...cached.slice(5), { date: days[4], value: null }];
  const failures = await refreshHistory(credentials, history, async report => {
    await Promise.resolve();
    events.push(`saved ${report.toDate}`);
  }, { now, fetcher, wait: async () => {} });
  assert.deepEqual(failures, []);
  assert.deepEqual(events, [['20261224', '20261224'], 'poll', 'poll', 'saved 20261224',
    ['20261218', '20261218'], 'poll', 'saved 20261218']);
});

test('retry a failed latest date and refresh it again even with a complete window', async () => {
  let history = cached.slice(2);
  const sent = [];
  // 仅让第一次提交失败，后续刷新即可验证失败日期会被重试。
  const fetcher = async (url, request) => {
    if (url.endsWith('GetStatement')) return reply(statement);
    sent.push(JSON.parse(request.body).td);
    return reply(sent.length === 1 ? '<ErrorCode>1004</ErrorCode>' : success);
  };
  // 连续刷新共用上次成功写入的历史，模拟用户多次点击刷新。
  const run = () => refreshHistory(credentials, history, data => {
    history = recordEquity(history, data);
  }, { now, fetcher, wait: async () => {} });
  assert.deepEqual((await run()).map(f => f.day), [days[0]]);
  assert.equal(history.length, 7);
  assert.deepEqual(await run(), []);
  assert.equal(history.length, 8);
  assert.deepEqual(await run(), []);
  assert.deepEqual(sent, ['20261224', '20261223', '20261224', '20261224']);
  assert.equal(history.length, 8);
});

test('a custom query ending on the latest day avoids a duplicate request but still fills gaps', async () => {
  const sent = [];
  // 每个日期只统计提交请求，避免把取报表的轮询误计为重复补查。
  const fetcher = async (url, request) => {
    if (url.endsWith('GetStatement')) return reply(statement);
    sent.push(JSON.parse(request.body).td);
    return reply(success);
  };
  const failures = await refreshHistory(credentials, cached.slice(0, 7), () => {}, {
    now, fetcher, wait: async () => {}, refreshedDay: days[0]
  });
  assert.deepEqual(failures, []);
  assert.deepEqual(sent, ['20261215']);
});

test('rate limiting stops further requests', async () => {
  let calls = 0;
  const failures = await refreshHistory(credentials, [], assert.fail, {
    now, fetcher: async () => { calls++; return { ok: false, status: 429 }; }
  });
  assert.equal(calls, 1);
  assert.equal(failures[0].error.code, 'HTTP 429');
});
