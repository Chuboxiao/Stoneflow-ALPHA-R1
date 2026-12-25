"""Regression tests for the standalone monthly reproduction. No upstream files."""
import json
from pathlib import Path
import tempfile
import unittest

from strategy import reproduce as r


class ReproductionTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((r.TABLES / "review.json").read_bytes())
        self.exhibit = json.loads((r.TABLES / "exhibits.json").read_bytes())

    def test_published_results(self):
        stats = r.run(self.data, self.exhibit)
        self.assertAlmostEqual(stats["V10", 10]["nav"][-1], 2.22556990936, places=10)
        self.assertAlmostEqual(stats["V10", 20]["sharpe"], 1.6526576, places=6)
        self.assertAlmostEqual(stats["V0", 10]["cagr"], .0684374257, places=9)
        self.assertAlmostEqual(stats["V0", 20]["mdd"], -.0309660199, places=9)

    def test_bad_month_and_bad_prices_refused(self):
        self.data["dates"][8] = self.data["dates"][7]
        with self.assertRaisesRegex(ValueError, "日期"):
            r.run(self.data, self.exhibit)
        with self.assertRaises(ValueError):
            r.performance([.03, float("nan")], [0, 0])

    def test_altered_ablations_cannot_pass(self):
        v10 = next(p for p in self.data["plans"] if p["account"] == "V10"
                   and p["drop"] == "ipca" and p["policy"] == "iv" and p["bp"] == 20)
        v10["returns"][17] += .0001
        with self.assertRaisesRegex(ValueError, "收益"):
            r.run(self.data, self.exhibit)

    def test_budgets_exclude_present_and_future_returns(self):
        # Four standard deviations in the ratio 1:2:4:8.
        rows = [tuple((1 if i % 2 else -1) * .001 * m for m in (1, 2, 4, 8))
                for i in range(73)]
        rows[23] = (.75, .02, .03, .04)  # just before the first estimation window
        rows[60] = (.45, .02, .03, .04)  # current month, first available next reset
        weights = r.inverse_volatility(rows)
        self.assertEqual(len(weights), 13)
        for row in weights[:6]:
            for value, expected in zip(row, (8 / 15, 4 / 15, 2 / 15, 1 / 15)):
                self.assertAlmostEqual(value, expected)
        self.assertLess(weights[6][0], weights[0][0])
        self.assertEqual(weights[6], weights[11])
        with self.assertRaises(ValueError):
            r.inverse_volatility([(0, 0, 0, 0)] * 61)

    def test_account_does_not_double_charge(self):
        row = dict(ls_net=.01, trade_cost=.02, cash_interest=.003, proceeds_interest=.002,
                   short_margin_interest=.0001, futures_margin_interest=.0002,
                   financing_cost=.001, violation_spread_cost=.0001, borrow_fee=.001,
                   unborrowable_cost=.0004, futures_basis_roll_cost=.0003)
        self.assertAlmostEqual(r.account_return(row), .0125)

    def test_changed_aggregate_rejected_before_use(self):
        with self.assertRaisesRegex(ValueError, "risk_history"):
            r.parse_tables(lambda _: b"bad data")

    def test_wrong_archive_never_falls_back_to_public_mode(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "unknown.zip"
            path.write_bytes(b"not the pinned package")
            with self.assertRaisesRegex(ValueError, "固定版本"):
                r.read_tables(path)
