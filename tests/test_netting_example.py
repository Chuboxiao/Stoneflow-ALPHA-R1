import unittest
from dataclasses import replace

from strategy.netting_example import BOOK, Trade, execute, settle


class NettingExampleTests(unittest.TestCase):
    def test_limit_applies_to_net_order_and_pnl_to_filled_position(self):
        self.assertEqual(execute(BOOK[0]), Trade(1000, 800, 600, 200, 800, 60000, 2400))

    def test_short_sale_and_partial_fill_preserve_direction(self):
        short = replace(BOOK[1], limit=200)
        self.assertEqual(execute(short), Trade(-800, -500, -200, -300, -500, 10000, 1000))

    def test_offsetting_targets_close_existing_position_only(self):
        self.assertEqual(execute(BOOK[2]), Trade(0, -100, -100, 0, 0, 5000, 0))
        flat = execute(replace(BOOK[2], held=0))
        self.assertEqual(flat.turnover, 0)
        self.assertEqual(settle([flat], 20), (0, 0, 0))

    def test_unfilled_order_leaves_prior_position_and_costs_nothing(self):
        blocked = execute(replace(BOOK[0], limit=0))
        self.assertEqual(blocked.position, 200)
        self.assertEqual(settle([blocked], 10), (600, 0, 600))
        with self.assertRaises(ValueError):
            execute(replace(BOOK[0], limit=-1))

    def test_charge_both_directions_on_executed_amount_only(self):
        trades = [execute(s) for s in BOOK]
        self.assertEqual(sum(t.turnover for t in trades), 90000)
        self.assertEqual(settle(trades, 10), (4000, 90, 3910))
        self.assertEqual(settle(trades, 20), (4000, 180, 3820))
