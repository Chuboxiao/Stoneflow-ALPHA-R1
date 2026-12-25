import json
from pathlib import Path
import tempfile
import unittest

from strategy_workspace import StrategyWorkspace, safe_link
from tools.export_portfolio import build_payload, statistics_for
from tools.export_strategy_workspace import export_files


class StrategyWorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.directory = Path(self.tmp.name)
        self.workspace = StrategyWorkspace(self.directory)
        self.project = self.workspace.read('alpha_strategy')

    def tearDown(self):
        self.tmp.cleanup()

    def update(self, action, **payload):
        self.project = self.workspace.apply(self.project['id'],
            dict(action=action, expected_revision=self.project['revision'], **payload))
        return self.project

    def test_context_version_is_immutable_and_does_not_inherit_backtest_results(self):
        original = self.project['context']['rules']
        self.update('snapshot', title='调仓实验前', reason='保存当前规则')
        version = self.project['versions'][-1]
        context = {**self.project['context'], 'rules': '计划调整调仓频率，尚未运行'}
        self.update('save_context', context=context, reason='比较换手成本')
        stored = StrategyWorkspace(self.directory).read('alpha_strategy')
        self.assertEqual(stored['versions'][-1]['context']['rules'], original)
        self.assertEqual(stored['versions'][-1]['result_ids'], [])
        self.assertEqual(stored['versions'][-1]['kind'], 'context_only')
        self.assertEqual(stored['results'][0]['source_ref'], self.project['source_ref'])
        self.assertEqual(stored['history'][-1]['changes']['rules']['before'], original)
        self.assertEqual(stored['versions'][-1]['id'], version['id'])

    def test_stale_window_cannot_overwrite_newer_work(self):
        old_revision = self.project['revision']
        self.update('add_entry', kind='decision', body='保留原始成本口径')
        other_window = StrategyWorkspace(self.directory)
        with self.assertRaises(RuntimeError):
            other_window.apply('alpha_strategy', dict(action='add_entry', expected_revision=old_revision,
                                                     kind='note', body='过期窗口的操作'))
        self.assertEqual(len(other_window.read('alpha_strategy')['entries']), 1)

    def test_todos_persist_and_projects_remain_separate(self):
        self.update('add_entry', kind='todo', body='向同学核对数据覆盖日期')
        entry = self.project['entries'][0]
        self.update('toggle_task', entry_id=entry['id'])
        reloaded = StrategyWorkspace(self.directory).read('alpha_strategy')
        self.assertTrue(reloaded['entries'][0]['done'])
        self.assertEqual(self.workspace.read('five_day_reversal')['entries'], [])

    def test_new_project_and_link_are_not_claimed_as_verified_results(self):
        p = self.workspace.create(dict(title='新策略', market='A 股', objective='测试假设'))
        self.assertEqual(p['results'], [])
        self.assertEqual(p['versions'], [])
        p = self.workspace.apply(p['id'], dict(action='attach_result', expected_revision=0,
            title='外部实验', url='https://example.com/report', summary='等待复核'))
        self.assertEqual(p['results'][0]['kind'], 'manual_link')
        self.assertEqual(p['results'][0]['context_revision'], 0)

    def test_invalid_paths_and_active_links_are_rejected(self):
        with self.assertRaises(ValueError):
            self.workspace.read('../outside')
        for value in ('javascript:alert(1)', 'file:///tmp/private', '//example.com', '/reports/../private'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                safe_link(value)

    def test_public_export_contains_only_seed_context(self):
        self.update('add_entry', kind='note', body='PRIVATE_CONTEXT_SENTINEL_92')
        exported = export_files()['strategies.html']
        self.assertNotIn('PRIVATE_CONTEXT_SENTINEL_92', exported)
        self.assertIn('strategy-seed', exported)


class PortfolioReportTests(unittest.TestCase):
    def test_initial_capital_is_included_in_drawdown(self):
        result = statistics_for([-0.1, 0.05], [0.0, 0.0])
        self.assertAlmostEqual(result['mdd'], -0.1)
        self.assertAlmostEqual(result['terminal_nav'], 0.945)

    def test_source_result_statistics_reconcile_and_stress_case_remains_visible(self):
        p = build_payload()
        self.assertEqual(len(p['monthly']), 130)
        self.assertEqual(p['meta']['fallback_months'], 81)
        v0, v10 = p['variants'][:2]
        self.assertAlmostEqual(v10['cagr'], 0.07240599730128472, places=10)
        self.assertAlmostEqual(v10['sharpe'], 1.7500030353871312, places=10)
        march = next(i for i, row in enumerate(p['monthly']) if row['month'] == '2020-03')
        self.assertLess(v10['returns'][march], v0['returns'][march])
        self.assertLess(v10['terminal_nav'], p['market']['terminal_nav'])
        self.assertEqual(v10['nav'][0], 1.0)

    def test_cash_sharpe_is_undefined_instead_of_fabricated(self):
        result = statistics_for([0.01, 0.02], [0.01, 0.02])
        self.assertIsNone(result['sharpe'])


if __name__ == '__main__':
    unittest.main()
