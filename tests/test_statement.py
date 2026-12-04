import unittest

from server import parse_statement_sections


class StatementParsingTests(unittest.TestCase):
    def test_added_column_preserves_sections_and_reported_profit(self):
        report = parse_statement_sections(
            "CurrencyPrimary|NetCashBalanceSLB|NetCashBalanceSLBSecurities|NetCashBalanceSLBCommodities\n"
            "BASE_SUMMARY|100|100|0\nHKD|-0.01|-0.01|0\nUSD|100.01|100.01|0\n"
            "Symbol|Quantity|MarkPrice|PositionValue|CostBasisPrice|CostBasisMoney|Weight|FifoPnlUnrealized\n"
            "AAA|2|50|100|40|80|0|19.99\nBBB|3|100|300|110|330|0|-30.01\n"
            "Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity|IBCommission|Proceeds|Weight\n"
        )
        self.assertEqual(len(report["cashBalances"]), 3)
        self.assertEqual(len(report["holdings"]), 2)
        self.assertEqual(report["holdings"][0]["fifoPnlUnrealized"], 19.99)
        self.assertEqual(report["holdings"][1]["weight"], .75)
        self.assertEqual(report["trades"], [])

    def test_legacy_reordered_and_repeated_headers(self):
        report = parse_statement_sections(
            "Symbol|Quantity|MarkPrice|PositionValue|CostBasisPrice|CostBasisMoney|Weight\n"
            "AAA|1|100|100|90|90|0\n"
            "Extra|PositionValue|Symbol|Quantity|FifoPnlUnrealized\n"
            "ignored|200|BBB|2|0\n"
            "Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity\n"
            "BUY|AAA|20260101|20260101|100|1\n"
        )
        self.assertIsNone(report["holdings"][0]["fifoPnlUnrealized"])
        self.assertEqual(report["holdings"][1]["symbol"], "BBB")
        self.assertEqual(report["holdings"][1]["fifoPnlUnrealized"], 0)
        self.assertEqual(report["trades"][0]["side"], "BUY")


if __name__ == "__main__":
    unittest.main()
