import { mergeEquityHistory } from './equityHistory.js';
import { fetchFrontendStatement } from './flexClient.js';

// Full NYSE closures only. Update from https://www.nyse.com/trade/hours-calendars
const closures = new Set([
  '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19',
  '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25'
]);

export function recentTradingDays(now = new Date()) {
  const cursor = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const days = [];
  while (days.length < 8) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const day = cursor.toISOString().slice(0, 10);
    if (![0, 6].includes(cursor.getUTCDay()) && !closures.has(day)) days.push(day);
  }
  return days;
}

export async function refreshHistory(credentials, history, onReport, { now = new Date(), fetcher, wait } = {}) {
  const known = new Set(mergeEquityHistory(history).map(entry => entry.date));
  const failures = [];
  for (const day of recentTradingDays(now)) {
    if (known.has(day)) continue;
    let report;
    try {
      // Finish polling this exact day before starting the next SendRequest.
      report = await fetchFrontendStatement({ ...credentials, fromDate: day, toDate: day }, { now, fetcher, wait });
    } catch (error) {
      failures.push({ day, error });
      if (['HTTP 401', 'HTTP 403', 'HTTP 429', 'IBKR 1012', 'IBKR 1015'].includes(error.code)) break;
      continue;
    }
    await onReport(report);
  }
  return failures;
}
