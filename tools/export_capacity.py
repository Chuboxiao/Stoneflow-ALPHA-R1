"""Build an offline expansion review. Source tables are versioned, not interchangeable."""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
import statistics

from tools.export_portfolio import SNAPSHOT as CURRENT, number, read_csv, statistics_for

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / 'results/alpha_capacity_snapshot'
ASSETS = [ROOT / 'web/dist' / ('capacity.' + ext) for ext in ('html', 'css', 'js')]
CORE = ROOT / 'web/dist/capacity-core.js'
MODELS = ('main', 'Y1', 'open10', 'hshalf')
BORROW = ('B0', 'B1', 'B2', 'B3')
AUMS = (1_000_000, 3_000_000, 10_000_000, 30_000_000, 50_000_000, 100_000_000, 300_000_000)


def source_paths():
    return [*sorted(SNAPSHOT.glob('*.csv')), SNAPSHOT / 'source.json', Path(__file__),
            *ASSETS, CORE, CURRENT / 'source.json', CURRENT / 'capacity_aum_sharpe.csv',
            CURRENT / 'capacity_summary.csv', CURRENT / 'adoption_monthly_ibes6.csv']


def check(got, expected, name):
    if not math.isclose(got, expected, rel_tol=1e-8, abs_tol=1e-10):
        raise ValueError(f'{name} mismatch: {got} vs {expected}')


def index_rows(rows, key):
    indexed = {key(r): r for r in rows}
    if len(indexed) != len(rows):
        raise ValueError('Duplicate scenario key')
    return indexed


def threshold(curve, level):
    """Upstream uses the first downward crossing, interpolated in log(AUM)."""
    for a, b in zip(curve, curve[1:]):
        if a['sharpe'] >= level > b['sharpe']:
            f = (a['sharpe'] - level) / (a['sharpe'] - b['sharpe'])
            return a['aum'] * (b['aum'] / a['aum']) ** f
    raise ValueError('No in-range Sharpe crossing')


def legacy_curves(directory):
    ledger = read_csv(directory, 'p03_ledger_monthly.csv')
    monthly = read_csv(directory, 'capacity_monthly.csv')
    months = [f'{y:04}-{m:02}' for y in range(2015, 2026) for m in range(1, 13)][1:]
    if [r['realized_month'][:7] for r in ledger] != months or len(monthly) != 131:
        raise ValueError('Expected the legacy 131-month window')
    for r, base in zip(monthly, ledger):
        if (r['formation_date'] != base['formation_date']
                or r['formation_date'][:7] >= base['realized_month'][:7]):
            raise ValueError('Unaligned capital ledger')
        check(number(r['flat10|B0']), number(base['total_net']), 'PB baseline')
    rf = [number(r['rf']) for r in ledger]
    costs = index_rows(read_csv(directory, 'cost_grid.csv'),
                       lambda r: (r['成本口径'], number(r['总资金'])))
    grid = index_rows(read_csv(directory, 'capacity_grid.csv'),
                      lambda r: (r['成本口径'], number(r['总资金']), r['借券口径'][:2]))
    keys = {('flat10', 0), ('zero', 0)} | {(model, a) for model in MODELS for a in AUMS}
    if set(costs) != keys or set(grid) != {(*k, b) for k in keys for b in BORROW}:
        raise ValueError('Incomplete capacity/cost grid')
    # The research branch publishes monthly series only for B0 and B2.
    for (model, aum, borrow), row in grid.items():
        if borrow not in ('B0', 'B2'):
            continue
        key = f'{model}|{int(aum)}|{borrow}' if aum else f'{model}|{borrow}'
        values = [number(r[key]) for r in monthly]
        stats = statistics_for(values, rf)
        for metric, col, scale in [('sharpe', '夏普(相对现金)', 1), ('vol', '波动%', 100), ('mdd', '最大回撤%', 100)]:
            check(stats[metric] * scale, number(row[col]), key + ' ' + metric)
        check(statistics.mean(v - r for v, r in zip(values, rf)) * 1200,
              number(row['超额年化%']), key + ' excess')

    models = {'主口径（Y=0.5）': 'main', '保守：冲击系数 Y=1': 'Y1',
              '小盘开盘只用 ADV 的 10%': 'open10', '半价差减半': 'hshalf'}
    thresholds = index_rows(read_csv(directory, 'thresholds.csv'),
                            lambda r: (models[r['成本口径']], r['借券口径'][:2]))
    curves = {}
    for model in MODELS:
        for borrow in BORROW:
            curve = []
            for aum in AUMS:
                g, c = grid[model, aum, borrow], costs[model, aum]
                share = number(c['参与率>10%的成交额占比'])
                if not 0 <= share <= 1:
                    raise ValueError('Invalid high-participation volume share')
                curve.append(dict(aum=aum, sharpe=number(g['夏普(相对现金)']),
                                  cost=number(c['每成交1美元成本bp']), high=share * 100,
                                  monthlyCost=number(c['月均交易成本bp']),
                                  borrow=number(g['借券费年化%']), mdd=number(g['最大回撤%'])))
            th = thresholds[model, borrow]
            check(threshold(curve, 1) / 1e6, number(th['夏普跌破1_百万美元']), 'Sharpe 1 crossing')
            half = number(grid['zero', 0, borrow]['夏普(相对现金)']) / 2
            check(threshold(curve, half) / 1e6, number(th['夏普降到无成本一半_百万美元']), 'half Sharpe')
            curves[model + '|' + borrow] = dict(points=curve,
                flatMonthlyCost=number(costs['flat10', 0]['月均交易成本bp']),
                flat=number(grid['flat10', 0, borrow]['夏普(相对现金)']))
    return curves


def v0_sensitivity():
    """Reconcile the simplified V0 impact calculation independently of the legacy grid."""
    data = read_csv(CURRENT, 'adoption_monthly_ibes6.csv')
    excess = [number(r['net']) - number(r['rf']) for r in data]
    avg, sd = statistics.mean(excess), statistics.stdev(excess)
    coeff = read_csv(CURRENT, 'capacity_summary.csv')[0]
    curves = {}
    for c in (10, 20, 30):
        impact = number(coeff[f'c{c}_imp0'])
        curves[str(c)] = dict(impact=impact, base=math.sqrt(12) * avg / sd,
                              slope=impact / (math.sqrt(12) * sd), points=[])
    for row in read_csv(CURRENT, 'capacity_aum_sharpe.csv'):
        series = curves[row['c']]
        aum = number(row['AUM'])
        sharpe = series['base'] - series['slope'] * math.sqrt(aum)
        check(sharpe, number(row['sharpe_after']), 'V0 stress')
        if aum <= 1e9:
            series['points'].append(dict(aum=aum, sharpe=sharpe))
    for series in curves.values():
        if [p['aum'] for p in series['points']] != [1e7, 5e7, 1e8, 3e8, 1e9]:
            raise ValueError('Incomplete V0 curve')
    return curves


def build_payload(directory=SNAPSHOT):
    meta = json.loads((directory / 'source.json').read_text(encoding='utf-8'))
    base = 'https://github.com/' + meta['repository'] + '/blob/'
    legacy = base + meta['commit'] + '/' + meta['source_directory'] + '/'
    current = base + meta['main_commit'] + '/' + meta['main_directory'] + '/'
    sources = {f.name: {'sha256': hashlib.sha256(f.read_bytes()).hexdigest(),
                        'url': (base + meta['commit'] + '/' + meta['ledger'] if f.name == 'p03_ledger_monthly.csv'
                                else (legacy if f.parent == directory else current) + f.name)}
               for f in [*sorted(directory.glob('*.csv')), CURRENT / 'capacity_aum_sharpe.csv',
                         CURRENT / 'capacity_summary.csv', CURRENT / 'adoption_monthly_ibes6.csv']}
    return dict(meta=meta, legacy=legacy_curves(directory), v0=v0_sensitivity(), sources=sources,
                legacyNotes=legacy + 'README.md', currentNotes=current + 'orth_ibes_capacity.py')


def export_files():
    content = json.dumps(build_payload(), ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    content = content.replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
    html, css, js = [p.read_text(encoding='utf-8') for p in ASSETS]
    html = html.replace('<!-- STYLES -->', '<style>' + css + '</style>')
    html = html.replace('<!-- DATA -->', '<script id="capacity-data" type="application/json">' + content + '</script>')
    html = html.replace('<!-- REVIEW -->', '<script>' + CORE.read_text(encoding='utf-8') + '\n' + js + '</script>')
    return {'capacity.html': html}
