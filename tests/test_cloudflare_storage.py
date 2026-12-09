import json
from pathlib import Path
import sqlite3
import subprocess
import unittest
from datetime import date, timedelta

ROOT = Path(__file__).resolve().parents[1]


class CloudflareStorageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        output = subprocess.check_output([
            'node', '--input-type=module', '-e',
            "import {SQL} from './cloudflare/storage.js'; process.stdout.write(JSON.stringify(SQL));"
        ], cwd=ROOT, text=True)
        cls.sql = json.loads(output)

    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript((ROOT / 'cloudflare/migrations/0001_snapshots.sql').read_text())

    def tearDown(self):
        self.db.close()

    def save(self, query, day, value, fetched='2026-12-09T14:00:00.000Z'):
        with self.db:
            self.db.execute(self.sql['history'], (query, day, value, fetched))
            self.db.execute(self.sql['latest'], (query, day, fetched, json.dumps({'value': value})))
            self.db.execute(self.sql['prune'], (query, query))

    def test_retention_upsert_query_isolation_and_late_runs(self):
        days = [(date(2026, 8, 1) + timedelta(days=i)).isoformat() for i in range(75)]
        for i, day in enumerate(days):
            self.save('a', day, i)
        self.save('b', days[0], 123)
        rows = self.db.execute('SELECT report_date FROM equity_history WHERE query_id=? ORDER BY report_date', ('a',)).fetchall()
        self.assertEqual([row[0] for row in rows], days[-60:])
        self.save('a', days[-1], 999, '2026-12-10T14:00:00.000Z')
        self.save('a', days[-1], -1)  # An older invocation cannot overwrite newer data.
        self.save('a', days[0], -2)  # Backdated writes cannot replace the latest report.
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM equity_history WHERE query_id="a"').fetchone()[0], 60)
        latest = self.db.execute('SELECT report_date, report_json FROM latest_report WHERE query_id="a"').fetchone()
        self.assertEqual(latest[0], days[-1])
        self.assertEqual(json.loads(latest[1])['value'], 999)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM equity_history WHERE query_id="b"').fetchone()[0], 1)

    def test_atomic_write_failure_keeps_existing_snapshot(self):
        self.save('a', '2026-12-08', 100)
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute(self.sql['history'], ('a', '2026-12-09', 200, '2026-12-10T14:00:00.000Z'))
                self.db.execute(self.sql['latest'], ('a', '2026-12-09', '2026-12-10T14:00:00.000Z', None))
        self.assertEqual(self.db.execute('SELECT report_date, equity_usd FROM equity_history').fetchall(), [('2026-12-08', 100)])
