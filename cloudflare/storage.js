export const SQL = {
  history: `INSERT INTO equity_history (query_id, report_date, equity_usd, fetched_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(query_id, report_date) DO UPDATE SET
      equity_usd = excluded.equity_usd, fetched_at = excluded.fetched_at
    WHERE excluded.fetched_at >= equity_history.fetched_at`,
  latest: `INSERT INTO latest_report (query_id, report_date, fetched_at, report_json)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(query_id) DO UPDATE SET
      report_date = excluded.report_date, fetched_at = excluded.fetched_at, report_json = excluded.report_json
    WHERE excluded.report_date > latest_report.report_date
       OR (excluded.report_date = latest_report.report_date AND excluded.fetched_at >= latest_report.fetched_at)`,
  prune: `DELETE FROM equity_history WHERE query_id = ? AND report_date NOT IN
    (SELECT report_date FROM equity_history WHERE query_id = ? ORDER BY report_date DESC LIMIT 60)`
};

export async function saveSnapshot(db, queryId, date, value, report, fetchedAt) {
  // D1 executes a batch atomically: failed writes never remove previous snapshots.
  const results = await db.batch([
    db.prepare(SQL.history).bind(queryId, date, value, fetchedAt),
    db.prepare(SQL.latest).bind(queryId, date, fetchedAt, JSON.stringify(report)),
    db.prepare(SQL.prune).bind(queryId, queryId)
  ]);
  if (results.some(result => !result.success)) throw new Error('Database write failed');
}
