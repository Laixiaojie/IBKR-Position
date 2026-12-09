CREATE TABLE IF NOT EXISTS equity_history (
  query_id TEXT NOT NULL,
  report_date TEXT NOT NULL,
  equity_usd REAL NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (query_id, report_date)
);

CREATE TABLE IF NOT EXISTS latest_report (
  query_id TEXT PRIMARY KEY,
  report_date TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  report_json TEXT NOT NULL
);
