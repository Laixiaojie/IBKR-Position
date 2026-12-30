import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker, { forwardRequest } from '../cloudflare/worker.js';
import { fetchFrontendStatement } from '../src/flexClient.js';
import { recordEquity, readEquityHistory, saveEquityHistory } from '../src/equityHistory.js';

const origin = 'https://laixiaojie.github.io';
const env = { ALLOWED_ORIGINS: `${origin},http://localhost:5173` };
const params = { t: '123456', q: '77', v: '3', fd: '20261108', td: '20261208' };
// 默认构造一份合法的提交请求，各用例只覆盖要验证的路径、参数或请求头。
const request = (path = '/ibkr-flex/SendRequest', body = params, extra = {}) => new Request(`https://proxy.example${path}`, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...extra
});
// 预检和非法请求都应在 Worker 内结束，不能向上游发起请求。
const unexpected = async () => { assert.fail('Upstream must not be called'); };

test('CORS allows the configured site and local dev; rejects unrelated sites and preflight headers', async () => {
  for (const allowed of [origin, 'http://localhost:5173']) {
    const response = await forwardRequest(request(undefined, undefined, { method: 'OPTIONS', body: undefined,
      headers: { Origin: allowed, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' }
    }), env, unexpected);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), allowed);
    assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'POST');
    assert.equal(response.headers.get('Vary'), 'Origin');
  }
  for (const headers of [{}, { Origin: 'https://evil.example' }, { Origin: 'null' }]) {
    const response = await forwardRequest(request(undefined, undefined, { headers }), env, unexpected);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  }
  const rejected = await forwardRequest(request(undefined, undefined, { method: 'OPTIONS', body: undefined,
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Authorization' }
  }), env, unexpected);
  assert.equal(rejected.status, 403);
});

test('forwards only allowed parameters to fixed IBKR upstream and streams raw response without cookies', async () => {
  const raw = '<Status>Success</Status><ReferenceCode>999</ReferenceCode>';
  const response = await forwardRequest(request(), env, async (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin, 'https://ndcdyn.interactivebrokers.com');
    assert.equal(target.pathname, '/AccountManagement/FlexWebService/SendRequest');
    assert.deepEqual(Object.fromEntries(target.searchParams), params);
    assert.equal(options.redirect, 'manual');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers['User-Agent'], 'Cloudflare-Workers/1.0');
    assert.equal(options.headers.Cookie, undefined);
    return new Response(raw, { headers: { 'Set-Cookie': 'upstream=secret', 'Cache-Control': 'public' } });
  });
  assert.equal(await response.text(), raw);
  assert.equal(response.headers.get('Set-Cookie'), null);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
});

test('rejects arbitrary hosts, extra parameters, query credentials, wrong methods and malformed or oversized bodies', async () => {
  for (const body of [null, [], { ...params, url: 'https://evil.example' }, { ...params, t: '' },
    { ...params, v: '4' }, { ...params, fd: '20260230' }, { ...params, fd: '20261209' }]) {
    assert.equal((await forwardRequest(request(undefined, body), env, unexpected)).status, 400);
  }
  assert.equal((await forwardRequest(request('/ibkr-flex/GetStatement', params), env, unexpected)).status, 400);
  assert.equal((await forwardRequest(request('/ibkr-flex/SendRequest?t=123456'), env, unexpected)).status, 400);
  assert.equal((await forwardRequest(request('/other'), env, unexpected)).status, 404);
  assert.equal((await forwardRequest(request(undefined, undefined, { method: 'GET', body: undefined }), env, unexpected)).status, 405);
  assert.equal((await forwardRequest(request(undefined, undefined, { body: '{' }), env, unexpected)).status, 400);
  assert.equal((await forwardRequest(request(undefined, { ...params, t: '1'.repeat(5000) }), env, unexpected)).status, 400);
});

test('upstream errors and redirects never expose credentials, response bodies or Location', async () => {
  for (const fetcher of [
    async () => { throw new Error('https://upstream/?t=123456'); },
    async () => new Response('123456', { status: 500 }),
    async () => new Response(null, { status: 302, headers: { Location: 'https://evil.example/?t=123456' } })
  ]) {
    const response = await forwardRequest(request(), env, fetcher);
    assert.equal(response.status, 502);
    assert.equal(await response.text(), 'Upstream unavailable');
    assert.equal(response.headers.get('Location'), null);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  }
});

test('exchange rate proxy has a fixed USD/CNY endpoint and no arbitrary URL forwarding', async () => {
  const response = await forwardRequest(request('/fx-rates/latest', undefined, { method: 'GET', body: undefined }), env,
    async (url) => {
      assert.equal(url, 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY');
      return Response.json({ rates: { CNY: 7.2 } });
    });
  assert.equal((await response.json()).rates.CNY, 7.2);
  assert.equal((await forwardRequest(request('/fx-rates/latest?url=https://evil.example', undefined,
    { method: 'GET', body: undefined }), env, unexpected)).status, 400);
});

test('frontend sends both requests, retries pending, parses locally and persists equity by date', async () => {
  const calls = [];
  const raw = 'CurrencyPrimary|NetCashBalanceSLB\nBASE_SUMMARY|50\nSymbol|Quantity|PositionValue\nAAA|2|100\n';
  const responses = ['<Status>Success</Status><ReferenceCode>987</ReferenceCode><Url>https://evil.example</Url>',
    '<ErrorCode>1019</ErrorCode>', raw];
  const report = await fetchFrontendStatement({ token: '123456', queryId: '77' }, {
    now: new Date(2026, 11, 9), wait: async () => {}, proxyBase: 'https://proxy.example',
    // 把前端请求交给真实的 Worker 处理，只在访问上游时依次返回引用码、等待状态和报表。
    fetcher: (url, options) => {
      assert.equal(new URL(url).search, '');
      return forwardRequest(new Request(url, { ...options, headers: { ...options.headers, Origin: origin } }), env,
        async upstream => { calls.push(new URL(upstream)); return new Response(responses.shift()); });
    }
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].searchParams.get('q'), '77');
  assert.equal(calls[1].searchParams.get('q'), '987');
  assert.equal(calls[2].pathname, '/AccountManagement/FlexWebService/GetStatement');
  assert.equal(report.rawStatement, raw);
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  saveEquityHistory('77', recordEquity([], report), storage);
  assert.deepEqual(readEquityHistory('77', storage), [
    { date: '2026-12-08', value: 150, securities: 100, cashByCurrency: null }
  ]);
  assert.ok([...data.values()].every(value => !value.includes('123456')));
});

test('deployment has no database or scheduler; health check needs no credentials', async () => {
  const config = JSON.parse(readFileSync(new URL('../cloudflare/wrangler.jsonc', import.meta.url)));
  assert.equal(config.workers_dev, true);
  assert.deepEqual(config.triggers.crons, []);
  assert.equal(config.d1_databases, undefined);
  assert.equal(worker.scheduled, undefined);
  assert.equal(config.observability.traces.enabled, false);
  const response = await worker.fetch(new Request('https://proxy.example/health'), env, {});
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ok');
});
