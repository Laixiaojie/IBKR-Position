import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker, { collectSnapshot, safeFailure } from '../cloudflare/worker.js';
import { previousTradingDate } from '../cloudflare/tradingCalendar.js';

const now = new Date('2026-12-09T14:00:00Z');
const success = '<Status>Success</Status><ReferenceCode>123456</ReferenceCode><Url>https://untrusted.invalid</Url>';
const pending = '<ErrorCode>1019</ErrorCode>';
const statement = 'CurrencyPrimary|NetCashBalanceSLB\nUSD|200\nBASE_SUMMARY|200\nSymbol|Quantity|PositionValue\nTEST|2|1000\n';
function database() {
  const batches = [];
  return { batches,
    prepare: sql => ({ bind: (...values) => ({ sql, values }) }),
    batch: async statements => { batches.push(statements); return statements.map(() => ({ success: true })); }
  };
}
const envFor = db => ({ DB: db, FLEX_TOKEN: '12345', FLEX_QUERY_ID: '77' });

test('schedule is daily 22:00 Shanghai and has no public data routes', async () => {
  const config = JSON.parse(readFileSync(new URL('../cloudflare/wrangler.jsonc', import.meta.url)));
  assert.deepEqual(config.triggers.crons, ['0 14 * * *']);
  assert.equal(config.workers_dev, false);
  assert.equal((await worker.fetch()).status, 404);
});

test('calendar skips weekends and US holidays, keeps early-close trading days', () => {
  for (const [timestamp, expected] of [
    ['2026-12-09T14:00:00Z', '2026-12-08'],
    ['2026-12-07T14:00:00Z', '2026-12-04'],
    ['2026-12-06T14:00:00Z', '2026-12-04'],
    ['2026-12-28T14:00:00Z', '2026-12-24'],
    ['2027-01-04T14:00:00Z', '2026-12-31'],
    ['2027-03-29T14:00:00Z', '2027-03-25'],
    ['2028-01-03T14:00:00Z', '2027-12-31'],
    ['2026-11-28T14:00:00Z', '2026-11-27']
  ]) assert.equal(previousTradingDate(new Date(timestamp)), expected);
  assert.throws(() => previousTradingDate(new Date('2029-01-03T14:00:00Z')), /calendar needs updating/);
});

test('requests report then reference code, retries pending and saves raw report plus USD equity atomically', async () => {
  const db = database(), calls = [], replies = [success, pending, statement];
  const result = await collectSnapshot(envFor(db), { now, wait: async () => {},
    fetcher: async (url, options) => { calls.push({ url: new URL(url), options }); return new Response(replies.shift()); }
  });
  assert.deepEqual(result, { reportDate: '2026-12-08' });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.url.origin === 'https://ndcdyn.interactivebrokers.com' && call.options.redirect === 'error'));
  assert.equal(calls[0].url.searchParams.get('q'), '77');
  assert.equal(calls[0].url.searchParams.get('fd'), '20261208');
  assert.equal(calls[0].url.searchParams.get('td'), '20261208');
  assert.equal(calls[1].url.searchParams.get('q'), '123456');
  assert.equal(calls[1].url.searchParams.has('td'), false);
  assert.equal(db.batches.length, 1);
  assert.equal(db.batches[0].length, 3);
  assert.deepEqual(db.batches[0][0].values, ['77', '2026-12-08', 1200, now.toISOString()]);
  assert.equal(JSON.parse(db.batches[0][1].values[3]).rawStatement, statement);
  assert.ok(!JSON.stringify(db.batches).includes('12345"'));
});

test('failed, incomplete and invalid reports never write zero equity or prune history', async () => {
  for (const report of [
    '<ErrorCode>1003</ErrorCode>',
    'CurrencyPrimary|NetCashBalanceSLB\nUSD|200\n',
    'Symbol|Quantity|PositionValue\nTEST|2|1000\n',
    statement.replace('TEST|2|1000', 'TEST|2|bad'),
    statement.replace('BASE_SUMMARY|200', 'BASE_SUMMARY|bad')
  ]) {
    const db = database(); let count = 0;
    await assert.rejects(collectSnapshot(envFor(db), { now, wait: async () => {}, fetcher: async () => new Response(count++ ? report : success) }));
    assert.equal(db.batches.length, 0);
  }
});

test('legitimate empty holdings and zero cash can be saved', async () => {
  const db = database(); let count = 0;
  await collectSnapshot(envFor(db), { now, wait: async () => {}, fetcher: async () => new Response(count++ ? 'CurrencyPrimary|NetCashBalanceSLB\nBASE_SUMMARY|0\nSymbol|Quantity|PositionValue\n' : success) });
  assert.equal(db.batches[0][0].values[2], 0);
});

test('pending polling is bounded and network errors do not expose token-bearing URLs', async () => {
  const db = database(); let count = 0;
  await assert.rejects(collectSnapshot(envFor(db), { now, wait: async () => {}, fetcher: async () => new Response(count++ ? pending : success) }), { code: 'directPending' });
  assert.equal(count, 7);
  assert.equal(db.batches.length, 0);
  await assert.rejects(collectSnapshot(envFor(db), { now, fetcher: async url => { throw new Error(url); } }), { code: 'directNetwork' });
  assert.equal(safeFailure(new Error('https://example.invalid/?t=private-value')), 'Unexpected collection or database failure');
  assert.equal(safeFailure({ code: 'IBKR 1015' }), 'IBKR 1015');
});

test('invalid secrets fail before any request or database mutation', async () => {
  let called = false;
  await assert.rejects(collectSnapshot({ DB: database() }, { now, fetcher: async () => { called = true; } }), /Configure DB/);
  assert.equal(called, false);
});
