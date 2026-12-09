import { fetchFrontendStatement } from '../src/flexClient.js';
import { portfolioEquity } from '../src/equityHistory.js';
import { previousTradingDate } from './tradingCalendar.js';
import { saveSnapshot } from './storage.js';

const IBKR_ORIGIN = 'https://ndcdyn.interactivebrokers.com';

function validateReport(report) {
  // Never turn a missing/partial report into an apparently valid zero balance.
  const hasHoldingsSection = report.rawStatement.split(/\r?\n/).some(line => {
    const fields = line.split('|').map(field => field.trim());
    return ['Symbol', 'Quantity', 'PositionValue'].every(field => fields.includes(field));
  });
  const baseCash = report.cashBalances.find(row => row.currencyPrimary === 'BASE_SUMMARY')
    || report.cashBalances.find(row => row.currencyPrimary === 'USD');
  if (!hasHoldingsSection || !baseCash || !Number.isFinite(baseCash.netCashBalanceSLB)
      || report.holdings.some(row => !Number.isFinite(row.positionValue))) {
    throw new Error('Missing cash summary or invalid position values');
  }
  const value = portfolioEquity(report);
  if (!Number.isFinite(value)) throw new Error('Invalid equity');
  // Keep comfortably below D1's per-row/string size limits, measured in UTF-8.
  if (new TextEncoder().encode(JSON.stringify(report)).byteLength > 1_500_000) {
    throw new Error('Report too large for snapshot storage');
  }
  return value;
}

export async function collectSnapshot(env, {
  now = new Date(), fetcher = fetch, wait
} = {}) {
  if (!env.DB || !/^\d+$/.test(env.FLEX_TOKEN || '') || !/^\d+$/.test(env.FLEX_QUERY_ID || '')) {
    throw new Error('Configure DB, FLEX_TOKEN and FLEX_QUERY_ID');
  }
  const reportDate = previousTradingDate(now);
  const report = await fetchFrontendStatement({
    token: env.FLEX_TOKEN,
    queryId: env.FLEX_QUERY_ID,
    fromDate: reportDate,
    toDate: reportDate
  }, {
    now, wait,
    fetcher: async (path, options) => {
      const upstream = new URL(path, IBKR_ORIGIN);
      if (upstream.origin !== IBKR_ORIGIN || !/^\/ibkr-flex\/(SendRequest|GetStatement)$/.test(upstream.pathname)) {
        throw new Error('Unexpected upstream');
      }
      upstream.pathname = upstream.pathname.replace('/ibkr-flex/', '/AccountManagement/FlexWebService/');
      // Fixed upstream only; never follow the URL returned in XML or redirects.
      return fetcher(upstream.href, { ...options, redirect: 'error' });
    }
  });
  const value = validateReport(report);
  await saveSnapshot(env.DB, env.FLEX_QUERY_ID, reportDate, value, report, now.toISOString());
  return { reportDate };
}

export function safeFailure(error) {
  if (/^(IBKR \d{4}|HTTP \d{3}|directPending|directNetwork|directFormat|directResponse)$/.test(error?.code || '')) return error.code;
  const messages = [
    'Configure DB, FLEX_TOKEN and FLEX_QUERY_ID', 'Trading calendar needs updating',
    'No eligible trading date', 'Missing cash summary or invalid position values',
    'Invalid equity', 'Report too large for snapshot storage', 'Database write failed'
  ];
  return messages.includes(error?.message) ? error.message : 'Unexpected collection or database failure';
}

export default {
  async scheduled(controller, env) {
    try {
      const result = await collectSnapshot(env, { now: new Date(controller.scheduledTime) });
      // Only the report date is logged, never credentials, URLs, or financial data.
      console.log('IBKR snapshot saved', result.reportDate);
    } catch (error) {
      // Network/D1 exceptions can contain URLs or SQL values. Do not emit them.
      const reason = safeFailure(error);
      console.error('IBKR snapshot failed; existing data retained:', reason);
      throw new Error(`IBKR snapshot failed: ${reason}`);
    }
  },
  async fetch() {
    return new Response('Not found', { status: 404 });
  }
};
