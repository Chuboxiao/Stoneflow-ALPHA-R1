"""Regression tests for the standalone monthly reproduction. Uses only bundled data."""
import json
from pathlib import Path
import tempfile
import unittest

from strategy import reproduce as r
from tools import build_r1_review as review


class ReproductionTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((r.TABLES / "review.json").read_bytes())
        self.exhibit = json.loads((r.TABLES / "exhibits.json").read_bytes())

    def test_snapshot_matches_data_version(self):
        self.assertEqual(review.COMMIT, r.REV)
        self.assertEqual(self.data['meta']['commit'], review.COMMIT)
        for source in self.data['sources']:
            self.assertTrue((r.ROOT / source['path']).is_file(), source["path"])
            self.assertNotIn("url", source)

    @unittest.skipUnless(review.WITH_RESEARCH_FILES, "需要课程包的汇总表")
    def test_rebuild_from_local_csv(self):
        def equal(actual, expected):
            if isinstance(expected, dict):
                self.assertEqual(actual.keys(), expected.keys())
                for key in expected:
                    equal(actual[key], expected[key])
            elif isinstance(expected, list):
                self.assertEqual(len(actual), len(expected))
                for a, b in zip(actual, expected):
                    equal(a, b)
            elif isinstance(expected, float):
                self.assertAlmostEqual(actual, expected, delta=1e-12)
            else:
                self.assertEqual(actual, expected)
        equal(review.snapshot(), self.data)

    @unittest.skipUnless(review.WITH_RESEARCH_FILES, "需要课程包的汇总表")
    def test_bundled_accounts(self):
        tables = r.parse_tables(lambda name: (review.SOURCE / name).read_bytes())
        out = r.run(self.data, self.exhibit, tables)
        self.assertAlmostEqual(out["V10", 10]["sharpe"], 1.80343071617892)

    @unittest.skipUnless(review.WITH_RESEARCH_FILES, "需要课程包的汇总表")
    def test_rejects_wrong_forecast_contribution(self):
        tables = r.parse_tables(lambda name: (review.SOURCE / name).read_bytes())
        self.exhibit["budget"]["forecast"][0] += .01
        self.exhibit["budget"]["forecast"][3] -= .01
        with self.assertRaisesRegex(ValueError, "预测方差贡献"):
            r.run(self.data, self.exhibit, tables)

    def test_corrupt_source_fails_before_rebuild(self):
        with tempfile.TemporaryDirectory() as folder:
            name = review.EVIDENCE + 'wealth.csv'
            path = Path(folder) / name
            path.parent.mkdir(parents=True)
            path.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'wealth.csv'):
                review.snapshot(Path(folder))

    def test_capacity_limits_and_participation(self):
        rows = self.data['oos']['capacity']
        review.check_capacity(rows)
        for field in ('conditional_aum_5pct_p90', 'worst_order_aum_5pct',
                      'participation_max', 'weighted_participation_p90', 'orders'):
            with self.subTest(field=field):
                changed = [dict(row) for row in rows]
                changed[2][field] *= 1.05
                with self.assertRaises(ValueError):
                    review.check_capacity(changed)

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
