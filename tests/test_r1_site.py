"""Regression checks for the exact HTML people take into the classroom."""
import json
from pathlib import Path
import re
from unittest import TestCase

from tools.export_public_site import generate
from tools.site_nav import navbar


class R1SiteTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = generate()
        cls.data = json.loads(cls.files['portfolio-data.json'])

    def test_shared_navigation_on_every_offline_page(self):
        for name, data in self.files.items():
            if not name.endswith('.html'):
                continue
            key = {'course.html': 'index', 'index.html': 'alpha'}.get(name, Path(name).stem)
            expected = navbar(key).replace('index.html', 'course.html').encode()
            self.assertEqual(data.count(b'id="sf-global"'), 1, name)
            self.assertTrue(expected in data, name)

    def test_all_three_views_use_the_same_r1_snapshot(self):
        self.assertEqual(self.data['meta']['baseline'], 'four_iv_k6_r1')
        self.assertTrue(self.files['index.html'] == self.files['alpha.html'])
        for page in ('alpha', 'portfolio', 'evaluation'):
            body = self.files[page + '.html']
            result = re.search(rb'<script id="r1-data" type="application/json">(.*?)</script>', body)
            self.assertIsNotNone(result)
            self.assertTrue(json.loads(result.group(1)) == self.data, page)
        self.assertTrue(b'alpha_r1' in self.files['strategies.html'])

    def test_comparisons_and_short_window_stay_separate(self):
        plans = self.data['plans']
        self.assertEqual(len(plans), 36)
        self.assertTrue(all(len(p['nav']) == 131 for p in plans))
        base = next(p for p in plans if p['account'] == 'V10' and p['bp'] == 10 and not p['drop'])
        reduced = next(p for p in plans if p['account'] == 'V10' and p['bp'] == 10
                       and p['drop'] == 'ipca' and p['policy'] == 'iv')
        self.assertGreater(reduced['cagr'], base['cagr'])
        self.assertLess(reduced['mdd'], base['mdd'])
        self.assertLess(reduced['sharpe'], base['sharpe'])
        self.assertEqual(len(self.data['oos']['dates']), 10)
        for p in self.data['oos']['plans']:
            if p['bp'] == 20:
                self.assertIsNone(p['nav'])
            else:
                self.assertEqual(len(p['nav']), 10)

    def test_legacy_results_have_warnings_and_separate_downloads(self):
        for name in ('legacy-alpha.html', 'legacy-portfolio.html', 'capacity.html'):
            html = self.files[name]
            self.assertTrue(b'class="sf-archive-warning"' in html, name)
            self.assertFalse(b'portfolio-data.json' in html, name)
        self.assertFalse(self.files['portfolio-data.json'] == self.files['legacy-data.json'])

    def test_teaching_exhibits_preserve_tested_sizes_and_distinct_denominators(self):
        x = self.data['exhibits']
        self.assertEqual(x['budget']['pages'], [13])
        self.assertEqual(x['restore']['offset'], [11, 32, 45])
        self.assertEqual(x['net']['gain'], 39.16)
        self.assertEqual([r[:2] for r in x['five']['fixed']], [[4209,90.12],[4370,89.93]])
        self.assertEqual([r[:2] for r in x['five']['reinvest']], [[3000,90.11],[3115,89.92]])
        self.assertEqual((x['adjust']['original'][1],x['adjust']['revised'][1]), (50.48,98.78))
        self.assertEqual(x['short']['pages'][0],38)

    def test_capacity_uses_usd_for_break_even_and_order_value_for_coverage(self):
        x = self.data['exhibits']
        five, auction = x['five'], x['auction']
        self.assertEqual(five['pages'], [34,55,56])
        self.assertEqual(auction['pages'], [57])
        self.assertEqual(five['unconstrained'], [373.5152, .004968765])
        intercept, slope = five['unconstrained']
        self.assertAlmostEqual((intercept/slope)**2 / 1e8, 56.51, places=2)
        self.assertEqual(five['amounts'], [[100,7033.03,164.12,36.35],
                                           [10000,713390.16,125165.53,93.04]])
        reference = auction['rates'].index(10)
        for i, (_, demand, unfilled, _) in enumerate(five['amounts']):
            coverage = 100*(demand-unfilled)/demand
            self.assertAlmostEqual(coverage, auction['coverage'][i][reference], places=3)
            self.assertAlmostEqual(coverage, [97.67,82.45][i], places=2)

    def test_presentation_and_review_are_offline_capable(self):
        html = self.files['portfolio.html'].decode()
        sections = re.findall(r'<section id="([^"]+)" data-label="[^"]+"[^>]*>(.*?)</section>', html, re.S)
        self.assertEqual([k for k, _ in sections], [
            'overview','strategies','allocation','performance','costs',
            'execution','loss','optimize','conclusion'])
        for i, (_, slide) in enumerate(sections, 1):
            self.assertIn(f'rs-heading">{i:02d}　/', slide)
            self.assertNotIn('？', slide)
            self.assertNotIn('data-demo=', slide)
        self.assertIn('demo=compare', sections[-1][1])
        self.assertIn('demo=monthly', sections[-1][1])
        self.assertNotIn('data-exhibit="short"', html)
        self.assertIn('data-view="short"', self.files['evaluation.html'].decode())
        for name in ('portfolio.html','evaluation.html','strategies.html'):
            self.assertNotRegex(self.files[name].decode(),r'#present=(maintenance|evidence|netting|savings)\b')
        self.assertIn('id="rs-continue"',html)
        self.assertIn('tab=evolve',html)
        self.assertIn('data-demo="walk"',html)
        self.assertIn('data-demo="value"',html)
        for name in ('index.html','portfolio.html','evaluation.html','strategies.html'):
            doc=self.files[name].decode()
            self.assertNotRegex(doc,r'<script[^>]*\bsrc=|<link[^>]*rel="stylesheet"|<img\b')
        evaluation = self.files['evaluation.html'].decode()
        self.assertEqual(len(re.findall(r'<button data-view="[^"]+"',evaluation)),12)
        self.assertIn('id="capture"',evaluation)

    def test_server_and_browser_share_public_results_without_shared_private_records(self):
        from tools.export_strategy_workspace import render_workspace
        local,portable=render_workspace(public=False),self.files['strategies.html'].decode()
        self.assertIn('id="strategy-seed"',portable)
        self.assertNotIn('id="strategy-seed"',local)
        for source in (local,portable):
            payload=re.search(r'<script type="application/json" id="r1-data">(.*?)</script>',source)
            self.assertIsNotNone(payload)
            data=json.loads(payload.group(1))
            self.assertEqual(set(data.pop('course')),{'five_day_reversal','twenty_day_breakout'})
            self.assertEqual(data,self.data)
            self.assertIn('id="monitor"',source)
            self.assertNotIn('api.openai.com',source)
            self.assertNotIn('Authorization: Bearer',source)

    def test_workbench_combines_the_original_tools_and_one_shared_archive(self):
        from tools.export_strategy_workspace import render_workspace
        for html in (render_workspace(public=False), self.files['strategies.html'].decode()):
            tabs = re.findall(r'<button role="tab" data-tab="([^"]+)"',html)
            self.assertEqual(set(tabs), {'overview','watch','tune','archive','memory',
                       'review','journal','results','context','versions','evolve'})
            self.assertEqual(html.count('id="r1-data"'), 1)
            self.assertEqual(html.count('id="r1-care"'), 1)
            self.assertIn('id="workspace-dialog"',html)
            self.assertIn('id="care-shell"',html)
            self.assertIn('portfolio.html#present',html)
            self.assertNotIn('<!-- CARE CSS -->',html)
            self.assertNotIn('<!-- SCRIPT -->',html)
            self.assertNotIn('id="monthly"',html)
