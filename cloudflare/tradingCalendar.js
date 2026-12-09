// Full-day US equity market closures. Early-close sessions remain trading dates.
// Source: https://www.nyse.com/trade/hours-calendars (checked 2026-12-09).
const closures = {
  2026: ['01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25'],
  2027: ['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24'],
  2028: ['01-17', '02-21', '04-14', '05-29', '06-19', '07-04', '09-04', '11-23', '12-25']
};

export function previousTradingDate(now) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const part = name => parts.find(item => item.type === name).value;
  const cursor = new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`);
  for (let i = 0; i < 15; i++) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const year = cursor.getUTCFullYear();
    // Do not guess trading dates after the verified calendar expires.
    if (!closures[year]) throw new Error('Trading calendar needs updating');
    const iso = cursor.toISOString().slice(0, 10);
    if (![0, 6].includes(cursor.getUTCDay()) && !closures[year].includes(iso.slice(5))) return iso;
  }
  throw new Error('No eligible trading date');
}
