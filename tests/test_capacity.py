import csv
from pathlib import Path
import shutil
import tempfile
import unittest

from tools.export_capacity import SNAPSHOT, build_payload, legacy_curves, threshold


class CapacityEvidenceTests(unittest.TestCase):
    def test_evidence_is_version_specific(self):
        result = build_payload()
        old = result['legacy']['main|B2']['points']
        lookup = {row['aum']: row for row in old}
        self.assertAlmostEqual(lookup[10e6]['sharpe'], 1.1865089069)
        self.assertAlmostEqual(lookup[100e6]['cost'], 46.82733136)
        self.assertAlmostEqual(lookup[100e6]['high'], 16.05008694)
        self.assertAlmostEqual(threshold(old, 1) / 1e6, 26.43581568)
        self.assertAlmostEqual(threshold(result['legacy']['Y1|B2']['points'], 1) / 1e6, 6.256426)
        current = next(p for p in result['v0']['20']['points'] if p['aum'] == 100e6)
        self.assertAlmostEqual(current['sharpe'], 1.49484000745)
        self.assertNotIn('high', current)
        self.assertNotIn('v10', result)

    def test_bad_monthly_series_and_incomplete_grid_do_not_publish(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            for path in SNAPSHOT.glob('*.csv'):
                shutil.copy(path, d / path.name)
            file = d / 'capacity_monthly.csv'
            with file.open(encoding='utf-8') as stream:
                rows = list(csv.reader(stream))
            rows[1][rows[0].index('main|30000000|B2')] = '0.42'
            with file.open('w', encoding='utf-8', newline='') as stream:
                csv.writer(stream).writerows(rows)
            with self.assertRaisesRegex(ValueError, 'main.*B2'):
                legacy_curves(d)
            shutil.copy(SNAPSHOT / file.name, file)
            grid = d / 'cost_grid.csv'
            grid.write_text('\n'.join(grid.read_text(encoding='utf-8').splitlines()[:-1]), encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Incomplete'):
                legacy_curves(d)

    def test_realized_months_cannot_be_mispaired(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            for name in ('capacity_monthly.csv', 'p03_ledger_monthly.csv'):
                shutil.copy(SNAPSHOT / name, d / name)
            file = d / 'capacity_monthly.csv'
            file.write_text(file.read_text(encoding='utf-8').replace('2015-01-30', '2015-03-31'), encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Unaligned'):
                legacy_curves(d)
