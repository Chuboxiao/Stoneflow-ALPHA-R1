"""The CSV rebuild must preserve exported pages across Python versions."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless

from tools import build_r1_review as review


class SnapshotRebuildTests(TestCase):
    def test_only_float_roundoff_is_ignored(self):
        same = review.same_snapshot
        self.assertTrue(same({'x': [0.0]}, {'x': [1e-12]}))
        self.assertFalse(same(1e8, 1e8 + 1e-7))
        self.assertFalse(same(True, 1))
        self.assertFalse(same({'version': 'v0'}, {'version': 'v1'}))
        self.assertFalse(same([1, 2], [1]))
        self.assertFalse(same({'x': None}, {'y': None}))

    @skipUnless(review.WITH_RESEARCH_FILES, "需要课程包的九张实验汇总表")
    def test_rebuild_is_stable_and_repairs_changed_metrics(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'review.json'
            self.assertTrue(review.rebuild_snapshot(review.SOURCE, path))
            rebuilt = path.read_bytes()
            data = json.loads(rebuilt)
            data['plans'][0]['sharpe'] += 5e-15
            saved = json.dumps(data, ensure_ascii=False).encode()
            path.write_bytes(saved)
            self.assertFalse(review.rebuild_snapshot(review.SOURCE, path))
            self.assertEqual(saved, path.read_bytes())

            data['plans'][0]['sharpe'] += 1e-6
            path.write_bytes(json.dumps(data).encode())
            self.assertTrue(review.rebuild_snapshot(review.SOURCE, path))
            self.assertEqual(rebuilt, path.read_bytes())
            self.assertFalse(review.rebuild_snapshot(review.SOURCE, path))

    @skipUnless(review.WITH_RESEARCH_FILES, "需要课程包的九张实验汇总表")
    def test_no_cache_shortcut_when_source_is_corrupt(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / 'review.json'
            review.rebuild_snapshot(review.SOURCE, path)
            original = path.read_bytes()
            bad_csv = root / review.EVIDENCE / 'wealth.csv'
            bad_csv.parent.mkdir(parents=True)
            bad_csv.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'wealth.csv'):
                review.rebuild_snapshot(root, path)
            self.assertEqual(original, path.read_bytes())
