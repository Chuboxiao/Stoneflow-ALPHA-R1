"""Build an offline portfolio presentation from pinned, published result CSVs.

This recalculates summary statistics; it does not rerun the upstream backtest.
Only the Python standard library is needed. No network or licensed input data.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
from pathlib import Path
import statistics

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / 'results/alpha_strategy_snapshot'
PAGES = ('portfolio', 'alpha')
ASSETS = tuple(f'web/dist/{name}.{suffix}' for name in PAGES for suffix in ('html', 'css', 'js'))


def read_csv(directory: Path, name: str) -> list[dict]:
    with (directory / name).open(encoding='utf-8', newline='') as stream:
        return list(csv.DictReader(stream))


def number(value: str) -> float:
    result = float(value)
    if not math.isfinite(result):
        raise ValueError('Non-finite value in portfolio results')
    return result


def numeric_rows(directory: Path, name: str) -> list[dict]:
    rows = read_csv(directory, name)
    return [{key: (None if value == '' else number(value)) for key, value in row.items()}
            for row in rows]


def statistics_for(returns: list[float], rf: list[float]) -> dict:
    if len(returns) != len(rf) or len(returns) < 2:
        raise ValueError('Aligned return and cash series with at least two months required')
    if not all(math.isfinite(x) and x > -1 for x in returns + rf):
        raise ValueError('Invalid monthly return')
    nav, drawdowns, peak = [1.0], [0.0], 1.0
    for value in returns:
        nav.append(nav[-1] * (1 + value))
        peak = max(peak, nav[-1])
        drawdowns.append(nav[-1] / peak - 1)
    excess = [a - b for a, b in zip(returns, rf)]
    deviation = statistics.stdev(excess)
    return {
        'cagr': nav[-1] ** (12 / len(returns)) - 1,
        'sharpe': statistics.mean(excess) / deviation * math.sqrt(12) if deviation else None,
        'vol': statistics.stdev(returns) * math.sqrt(12),
        'mdd': min(drawdowns), 'terminal_nav': nav[-1],
        'nav': nav, 'drawdown': drawdowns, 'returns': returns,
    }


def source_paths(directory: Path = SNAPSHOT) -> list[Path]:
    meta = json.loads((directory / 'source.json').read_text(encoding='utf-8'))
    return [directory / 'source.json', *[directory / name for name in meta['files']],
            *[directory / Path(name).name for name in meta['budget_files']],
            ROOT / 'tools/export_portfolio.py', *[ROOT / p for p in ASSETS]]


def aligned_budgets(directory: Path, dates: list[str]) -> list[dict]:
    """Reconstruct H8 capital budgets from the two archived production controls.

    H8 fixed_allocations replaces 'small' with 'ibes' without changing its
    frozen allocation. These weights are neither P&L attribution nor holdings.
    """
    controls = (
        ('a2_weights.csv', {'cell_id': 'IV_ROLL'}),
        ('core_window_outer_weights.csv', {'variant': 'iv36_prod', 'outer_mode': 'adaptive_outer'}),
    )
    fields = ('core', 'small', 'wq40Q', 'neissQ', 'ipca')
    expected = set(dates)
    if len(expected) != len(dates):
        raise ValueError('Duplicate formation date')
    tables = []
    for name, filters in controls:
        table = {}
        for row in read_csv(directory, name):
            date = row['formation_date']
            if date not in expected or any(row[key] != value for key, value in filters.items()):
                continue
            values = [number(row[key]) for key in fields]
            if date in table or min(values) < 0 or not math.isclose(sum(values), 1, abs_tol=1e-10):
                raise ValueError(f'Invalid or repeated budget in {name} on {date}')
            table[date] = values
        if table.keys() != expected:
            raise ValueError(f'Missing budget formation date in {name}')
        tables.append(table)
    if tables[0] != tables[1]:
        raise ValueError('Production budget controls disagree')
    return [dict(zip(('momentum', 'ibes6', 'wq40', 'issuance', 'ipca'), tables[0][d])) for d in dates]


def build_payload(directory: Path = SNAPSHOT) -> dict:
    meta = json.loads((directory / 'source.json').read_text(encoding='utf-8'))
    raw = read_csv(directory, 'adoption_monthly_ibes6.csv')
    months = [row['realized_month'][:7] for row in raw]
    expected = [f'{year:04d}-{month:02d}' for year in range(2015, 2026)
                for month in range(1, 13) if '2015-02' <= f'{year:04d}-{month:02d}' <= '2025-11']
    if months != expected:
        raise ValueError('Expected exactly 130 ordered, unique months: 2015-02 through 2025-11')
    for row in raw:
        if row['formation_date'][:7] >= row['realized_month'][:7]:
            raise ValueError('Formation must precede the realized return month')
    fields = ('net', 'rf', 'mkt', 'trade_cost', 'borrow_fee', 'financing_cost',
              'cash_interest', 'turnover', 'long_notional', 'short_notional')
    budgets = aligned_budgets(directory, [row['formation_date'] for row in raw])
    monthly = [{**{key: number(row[key]) for key in fields}, 'month': month,
                'formation_date': row['formation_date'], 'v0_budget': budget}
               for row, month, budget in zip(raw, months, budgets)]
    net = [row['net'] for row in monthly]
    rf = [row['rf'] for row in monthly]
    market = [row['mkt'] for row in monthly]
    variants = []
    # These are the four published cases, not an optimizer or a new backtest.
    summary = numeric_rows(directory, 'blend_summary.csv')
    if [r['w_mkt'] for r in summary] != [0.0, 0.1, 0.2, 0.3]:
        raise ValueError('Unexpected upstream blend cases')
    for row in summary:
        w = row['w_mkt']
        values = [(1 - w) * a + w * b for a, b in zip(net, market)]
        computed = statistics_for(values, rf)
        for metric in ('cagr', 'sharpe', 'vol', 'mdd'):
            if not math.isclose(computed[metric], row[metric], rel_tol=1e-9, abs_tol=1e-10):
                raise ValueError(f'Published metric mismatch: weight={w}, {metric}')
        if row['n'] != len(monthly):
            raise ValueError('Blend sample length mismatch')
        cash_blend = [(1 - w) * a + w * b for a, b in zip(rf, market)]
        variants.append({'weight': w, 'label': f'V{round(w * 100)}', 'beta': row['beta'],
                         **computed, 'passive': statistics_for(cash_blend, rf)})
    cost = {key: statistics.mean(row[key] for row in monthly) * 12
            for key in ('trade_cost', 'borrow_fee', 'financing_cost', 'cash_interest')}
    fallback = sum(row['fallback_uniform'] == 'True' for row in raw)
    cash_stats, market_stats = statistics_for(rf, rf), statistics_for(market, rf)
    benchmarks = read_csv(directory, 'bench_summary.csv')
    targets = [variants[0], variants[1], cash_stats, variants[1]['passive'], market_stats]
    if len(benchmarks) != len(targets):
        raise ValueError('Unexpected benchmark table')
    for published, calculated in zip(benchmarks, targets):
        if not math.isclose(number(published['terminal_nav']), calculated['terminal_nav'], abs_tol=1e-9):
            raise ValueError('Benchmark NAV reconciliation failed')
    base_url = f"https://github.com/{meta['repository']}/blob/{meta['commit']}/{meta['source_directory']}"
    sources = [{'name': name, 'url': f'{base_url}/{name}',
                'sha256': hashlib.sha256((directory / name).read_bytes()).hexdigest()}
               for name in meta['files']]
    for path in meta['budget_files']:
        name = Path(path).name
        sources.append({'name': name,
                        'url': f"https://github.com/{meta['repository']}/blob/{meta['commit']}/{path}",
                        'sha256': hashlib.sha256((directory / name).read_bytes()).hexdigest()})
    adoption = []
    for row in read_csv(directory, 'adoption_summary.csv'):
        adoption.append({'variant': row['variant'], 'cagr': number(row['port_cagr']),
                         'sharpe': number(row['sharpe_rf_excess_STANDARD']),
                         'mdd': number(row['mdd'])})
    adoption_ci = []
    for row in read_csv(directory, 'adoption_bootstrap.csv'):
        adoption_ci.append({'comparison': row['comparison'],
                            **{k: number(row[k]) for k in ('d_sharpe', 'd_sharpe_ci_lo', 'd_sharpe_ci_hi')}})
    capacity = numeric_rows(directory, 'capacity_summary.csv')[0]
    return {
        'meta': {**meta, 'months': len(monthly), 'start': months[0], 'end': months[-1],
                 'reconciled': True, 'fallback_months': fallback,
                 'presentation_url': f'{base_url}/PRESENTATION_MAP.md'},
        'monthly': monthly, 'dates': ['2015-01', *months], 'variants': variants,
        'cash': cash_stats, 'market': market_stats, 'cost': cost,
        'blend_bootstrap': numeric_rows(directory, 'blend_bootstrap.csv'),
        'adoption': adoption, 'adoption_ci': adoption_ci,
        'capacity': {'old_small_participation': capacity['small_part_mean_A1e8'],
                     'ibes_participation': capacity['ibes6_part_mean_A1e8'],
                     'aum': 100_000_000},
        'sources': sources,
    }


def export_files() -> dict[str, str]:
    payload = build_payload()
    encoded = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    safe = encoded.replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
    files = {'portfolio-data.json': encoded + '\n'}
    for name in PAGES:
        template, css, js = ((ROOT / f'web/dist/{name}.{suffix}').read_text(encoding='utf-8')
                             for suffix in ('html', 'css', 'js'))
        template = template.replace(f'<link rel="stylesheet" href="{name}.css">', '<style>' + css + '</style>')
        template = template.replace('<!-- PORTFOLIO_DATA -->', '<script type="application/json" id="portfolio-data">' + safe + '</script>')
        files[name + '.html'] = template.replace(f'<script src="{name}.js"></script>', '<script>' + js + '</script>')
    return files


if __name__ == '__main__':
    # The five-sleeve snapshot is now archived. Use the shared renderer so a
    # manual refresh cannot replace the live R1 pages with the older version.
    import sys
    sys.path.insert(0, str(ROOT))
    from build_report_site import main
    main()
