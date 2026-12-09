import unittest
from unittest.mock import patch
from datetime import date
from server import app, flex_date_range


class EndDateTests(unittest.TestCase):
    def test_month_end(self):
        self.assertEqual(flex_date_range("2024-03-31"), ("20240229", "20240331"))

    def test_proxy_uses_selected_date(self):
        with patch("server.fetch_text", side_effect=[
            "<Status>Success</Status><ReferenceCode>123</ReferenceCode>",
            "Symbol|Quantity|PositionValue\nAAA|1|100\n",
        ]) as fetch:
            response = app.test_client().post("/api/flex-statement", json={
                "token": "test", "queryId": "77", "fromDate": "2024-01-15", "toDate": "2024-03-31",
            })
            self.assertEqual(response.status_code, 200)
            self.assertEqual(fetch.call_args_list[0].args[1]["td"], "20240331")
            self.assertEqual(fetch.call_args_list[0].args[1]["fd"], "20240115")
            self.assertEqual(response.json["fromDate"], "20240115")
            self.assertEqual(response.json["toDate"], "20240331")

    def test_invalid_dates_do_not_call_ibkr(self):
        with patch("server.fetch_text") as fetch:
            for value in ["2024-02-30", "bad", date.today().isoformat(), "9999-12-31"]:
                response = app.test_client().post("/api/flex-statement", json={
                    "token": "test", "queryId": "77", "toDate": value,
                })
                self.assertEqual(response.status_code, 400)
            fetch.assert_not_called()

    def test_custom_range_validation(self):
        self.assertEqual(flex_date_range("2025-12-31", "2025-01-01"), ("20250101", "20251231"))
        self.assertEqual(flex_date_range("2024-03-31", "2024-03-31"), ("20240331", "20240331"))
        with patch("server.fetch_text") as fetch:
            for start, end in [("2024-01-01", "2024-12-31"), ("2024-04-01", "2024-03-31"), ("2024-02-30", "2024-03-31")]:
                response = app.test_client().post("/api/flex-statement", json={
                    "token": "test", "queryId": "77", "fromDate": start, "toDate": end,
                })
                self.assertEqual(response.status_code, 400)
            fetch.assert_not_called()
