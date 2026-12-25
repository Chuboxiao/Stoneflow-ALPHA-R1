"""Reconcile the R1 review with a pinned Git tree. No stock data or model training.

Use --rebuild for a deliberate offline rebuild, or no flags to test the checked-in
snapshot alone. The website calls load_review() without needing the other repo.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
from pathlib import Path
import statistics
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / 'results/r1_review/review.json'
REPOSITORY = 'XinghaoCui/ALPHA-STRATEGY'
COMMIT = 'c9f7071aafc687b2a999a59191d8dfdac53366a2'
BASELINE = 'four_iv_k6_r1'
ACCOUNT = 'results/k6_repair_20261216/release/'
EVIDENCE = 'results/r1_evidence_20261217/exhibits/'
OOS = 'results/oos_2026_20261221/release/'
OOS_SAMPLE = 'provisional_oos_2026_01_09'
WEIGHT_COLUMNS = {'core': 'core_weight', 'ibes': 'weight_ibes',
                  'issuance': 'weight_neissQ', 'ipca': 'weight_ipca'}
# Upstream identifiers encode RETAINED sleeves as bits 1, 2, 4 and 8.
RETAINED = {'core': '14', 'ibes': '13', 'issuance': '11', 'ipca': '07'}
MODES = {10: 'fixed', 20: 'stress'}
BENCHMARKS = {'cash': 'RF', 'market': 'Market', 'passive': 'Passive10'}
PERIODS = [f'{y}-{m:02}' for y in range(2015, 2026) for m in range(1, 13)][:-1]
FUTURE = ['2025-12'] + [f'2026-{m:02}' for m in range(1, 10)]
REFERENCES = {
    '策略定义与限制': 'R1_CODE.md',
    '正式月账 · 10 bp': ACCOUNT + 'current_monthly.csv',
    '压力月账 · 20 bp': ACCOUNT + 'stress_monthly.csv',
    '删减实验与风险归因': 'results/r1_evidence_20261217/README.md',
    '历史净值': EVIDENCE + 'wealth.csv',
    '历史指标与费用': EVIDENCE + 'metrics.csv',
    '夏普差值区间': EVIDENCE + 'overview.csv',
    '风险贡献': EVIDENCE + 'risk.csv',
    '2026 样本外回放说明': 'results/oos_2026_20261221/REPORT.md',
    '2026 回放净值': OOS + 'wealth.csv',
    '2026 回放指标': OOS + 'summary.csv',
    '2026 V0 流动性情景': OOS + 'capacity.csv',
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def match(a, b, field):
    if a is None or b in (None, ''):
        require(a is None and b in (None, ''), f'Missing {field}')
    else:
        require(math.isclose(a, float(b), rel_tol=1e-9, abs_tol=1e-9),
                f'{field}: {a} vs {b}')


def read_rows(repo, path):
    raw = subprocess.check_output(['git', '-C', str(repo), 'show', f'{COMMIT}:{path}'])
    return list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))


def keyed(rows, *columns):
    result = {tuple(row[col] for col in columns): row for row in rows}
    require(len(result) == len(rows), f'Duplicate key in {columns}')
    return result


def returns_of(wealth, col):
    nav = [float(r[col]) for r in wealth]
    require(nav[0] == 1 and min(nav) > 0, f'Invalid NAV: {col}')
    return [b / a - 1 for a, b in zip(nav, nav[1:])]


def performance(ret, rf, market):
    """Annualise arithmetic excess, distinguish return volatility from excess risk."""
    require(len(ret) == len(rf) == len(market) and len(ret) >= 2, 'Unaligned returns')
    nav, drawdown, peak = [1.], [0.], 1.
    for r in ret:
        require(math.isfinite(r) and r > -1, 'Invalid return')
        nav.append(nav[-1] * (1 + r))
        peak = max(peak, nav[-1])
        drawdown.append(nav[-1] / peak - 1)
    excess = [a - b for a, b in zip(ret, rf)]
    mkt = [a - b for a, b in zip(market, rf)]
    me = statistics.mean(mkt)
    beta = sum(e * (m - me) for e, m in zip(excess, mkt)) / sum((m - me) ** 2 for m in mkt)
    risk = math.sqrt(12) * statistics.stdev(excess)
    avg = 12 * statistics.mean(excess)
    return dict(nav=nav, returns=ret, drawdown=drawdown, total=nav[-1] - 1,
                cagr=nav[-1] ** (12 / len(ret)) - 1, vol=math.sqrt(12) * statistics.stdev(ret),
                mdd=min(drawdown), excess_vol=risk, excess_ann=avg, beta=beta,
                sharpe=avg / risk if risk else None)


def curves(rows, names):
    rf, market, passive = (returns_of(rows, col) for col in names)
    return {k: performance(ret, rf, market)
            for k, ret in zip(BENCHMARKS, (rf, market, passive))}


def scenarios():
    yield BASELINE, None, 'full'
    for leg, mask in RETAINED.items():
        for policy in ('cash', 'iv'):
            yield policy + mask, leg, policy


def snapshot(repo):
    wealth = read_rows(repo, EVIDENCE + 'wealth.csv')
    require([r['month'] for r in wealth] == PERIODS, 'Historical months')
    metrics = keyed(read_rows(repo, EVIDENCE + 'metrics.csv'), 'mode', 'portfolio', 'spec')
    contrasts = keyed(read_rows(repo, EVIDENCE + 'overview.csv'), 'spec')
    risk = keyed(read_rows(repo, EVIDENCE + 'risk.csv'), 'mode', 'portfolio', 'term')
    benchmarks = curves(wealth, ('rf', 'market', 'mix'))
    plans, weights = [], []
    rf = benchmarks['cash']['returns']
    market = benchmarks['market']['returns']
    for bp, mode in MODES.items():
        book = read_rows(repo, ACCOUNT + ('current' if bp == 10 else 'stress') + '_monthly.csv')
        require([r['month'] for r in book] == PERIODS[1:], 'Monthly book dates')
        for i, row in enumerate(book):
            require(row['spec'] == BASELINE and row['mode'] == mode and
                    row['formation_date'][:7] == PERIODS[i], 'Unexpected book or formation date')
            match(rf[i], row['rf'], 'RF')
            match(market[i], row['mkt'], 'Market')
            budget = {k: float(row[col]) for k, col in WEIGHT_COLUMNS.items()}
            if bp == 10:
                weights.append(dict(month=row['month'], **budget))
            else:
                for leg in budget:
                    match(budget[leg], weights[i][leg], 'Stress uses the same budget')
        for account in ('v10', 'v0'):
            for spec, drop, policy in scenarios():
                published = metrics[mode, account, spec]
                values = performance(returns_of(wealth, f'{mode}_{account}_{spec}'), rf, market)
                for k in ('cagr', 'vol', 'mdd', 'excess_ann', 'sharpe', 'beta'):
                    match(values[k], published[k], f'{account} {mode} {spec} {k}')
                if not drop:
                    for r, row in zip(values['returns'], book):
                        match(r, row[account], 'Formal account')
                fees = {k: float(published[k]) for k in ('trade_cost', 'borrow_fee', 'turnover', 'fees_ann')}
                match(fees['fees_ann'], 12 * (fees['trade_cost'] + fees['borrow_fee'])
                      + float(published['financing_ann']) + float(published['other_ann']), 'Annual fees')
                delta = None
                if drop and account == 'v10' and bp == 10:
                    row = contrasts[spec,]
                    delta = dict(value=float(row['ds']), lo=float(row['ds_lo']),
                                 hi=float(row['ds_hi']), holm=float(row['holm']))
                plans.append(dict(account=account.upper(), bp=bp, drop=drop, policy=policy,
                                  **values, **fees, delta=delta))

    shares = {a.upper(): {k: float(risk['fixed', a, 'neissQ' if k == 'issuance' else k]['var_share'])
                          for k in (*WEIGHT_COLUMNS, 'market')} for a in ('v0', 'v10')}
    meta = dict(repository=REPOSITORY, commit=COMMIT, baseline=BASELINE, months=len(weights),
                start=PERIODS[1], end=PERIODS[-1], verified=True,
                verification='复算上游已发布的月度净值和汇总指标。未重跑逐股回测。')
    sources = [dict(name=label, url=f'https://github.com/{REPOSITORY}/blob/{COMMIT}/{path}')
               for label, path in REFERENCES.items()]
    review = dict(meta=meta, dates=PERIODS.copy(), plans=plans, benchmarks=benchmarks, weights=weights,
                  risk=shares, oos=out_of_sample(repo), sources=sources)
    validate(review)
    return review


def out_of_sample(repo):
    rows = read_rows(repo, OOS + 'wealth.csv')
    require([r['month'] for r in rows] == ['start', *FUTURE[1:]], 'OOS dates')
    benchmarks = curves(rows, BENCHMARKS.values())
    summary = keyed([r for r in read_rows(repo, OOS + 'summary.csv') if r['sample'] == OOS_SAMPLE],
                    'portfolio', 'mode')
    plans = []
    for bp, mode in MODES.items():
        for account in ('V10', 'V0'):
            row = summary[account, mode]
            require((row['start'], row['end'], row['n']) == ('2026-01', '2026-09', '9'), 'OOS sample')
            values = {k: float(row[k]) for k in ('sharpe', 'mdd', 'excess_ann', 'excess_vol', 'beta',
                                                 'cagr', 'trade_cost', 'borrow_fee', 'turnover')}
            values.update(vol=float(row['ann_vol']), total=float(row['total_return']))
            # The release exposes a path only for 10 bp. Do not reverse-engineer 20 bp.
            r = returns_of(rows, account) if bp == 10 else None
            trace = performance(r, benchmarks['cash']['returns'], benchmarks['market']['returns']) if r else {}
            plans.append(dict(account=account, bp=bp, policy='full', drop=None, **values,
                              nav=trace.get('nav'), returns=r, drawdown=trace.get('drawdown'),
                              delta=None, fees_ann=None))
    for k, col in BENCHMARKS.items():
        match(benchmarks[k]['total'], summary[col, 'fixed']['total_return'], f'OOS {col}')
    capacity = [{k: float(v) for k, v in r.items() if k != 'note'}
                for r in read_rows(repo, OOS + 'capacity.csv')]
    return dict(dates=FUTURE.copy(), plans=plans, benchmarks=benchmarks, capacity=capacity,
                provisional=True, note='2026 年 2–9 月使用临时 I/B/E/S 证券匹配，九个月仅供短期回放。')


def validate(data):
    meta = data['meta']
    require(meta['commit'] == COMMIT and meta['baseline'] == BASELINE and
            meta['months'] == 130 and meta['verified'] is True and
            (meta['start'], meta['end']) == (PERIODS[1], PERIODS[-1]), 'Wrong snapshot')
    require(data['oos']['provisional'] is True, 'OOS link caveat required')
    require([r['aum'] for r in data['oos']['capacity']] == [1e6, 1e7, 1e8, 1e9], 'V0 AUM scenarios')
    require([r['month'] for r in data['weights']] == PERIODS[1:], 'Budget dates')
    for row in data['weights']:
        values = [row[k] for k in WEIGHT_COLUMNS]
        require(min(values) > 0, 'Nonpositive budget')
        match(sum(values), 1, 'V0 budget')
    for account in ('V0', 'V10'):
        require(set(data['risk'][account]) == set(WEIGHT_COLUMNS) | {'market'}, 'Risk components')
        match(sum(data['risk'][account].values()), 1, 'Variance decomposition')
    for layer, dates in ((data, PERIODS), (data['oos'], FUTURE)):
        historical = layer is data
        require(layer['dates'] == dates, 'Unexpected window')
        benchmark = layer['benchmarks']
        require(set(benchmark) == set(BENCHMARKS), 'Missing benchmark')
        rf, market = benchmark['cash']['returns'], benchmark['market']['returns']
        require(len(rf) == len(dates) - 1, 'Incorrect number of returns')
        groups = keyed(layer['plans'], 'account', 'bp', 'drop', 'policy')
        expected = {(account, bp, drop, policy)
                    for account in ('V10', 'V0') for bp in MODES
                    for _, drop, policy in scenarios() if historical or not drop}
        require(set(groups) == expected, 'Unexpected scenarios')
        for p in layer['plans']:
            match(p['trade_cost'], 2 * p['turnover'] * p['bp'] / 10000, 'One-way trading fees')
            delta = p['delta']
            if historical and p['drop'] and p['account'] == 'V10' and p['bp'] == 10:
                require(delta and delta['lo'] <= delta['hi'] and 0 <= delta['holm'] <= 1,
                        'Invalid comparison interval')
                match(delta['value'], p['sharpe'] -
                      groups['V10', 10, None, 'full']['sharpe'], 'Change in Sharpe')
            else:
                require(delta is None, 'Unsupported comparison interval')
        for p in [*layer['plans'], *benchmark.values()]:
            if not historical and p.get('bp') == 20:
                require(p['nav'] is p['returns'] is p['drawdown'] is None, 'Unavailable OOS path')
                match(p['cagr'], (1 + p['total']) ** (12 / 9) - 1, 'Stress OOS CAGR')
                match(p['sharpe'], p['excess_ann'] / p['excess_vol'], 'Stress OOS Sharpe')
                continue
            for k, v in performance(p['returns'], rf, market).items():
                if isinstance(v, list):
                    require(len(p[k]) == len(v), 'Curve length')
                    for x, y in zip(v, p[k]):
                        match(x, y, k)
                else:
                    match(v, p[k], k)
            if p.get('account') == 'V10':
                v0 = groups['V0', p['bp'], p['drop'], p['policy']]
                for x, y, m in zip(v0['returns'], p['returns'], market):
                    match(y, .9 * x + .1 * m, 'V10 market blend')
        for x, y, m in zip(rf, benchmark['passive']['returns'], market):
            match(y, .9 * x + .1 * m, 'Passive benchmark')


def load_review(path=SNAPSHOT):
    review = json.loads(path.read_text(encoding='utf-8'))
    validate(review)
    return review


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--rebuild', action='store_true', help='Read the pinned Git tree and regenerate review.json')
    parser.add_argument('--repo', type=Path, default=ROOT.parent / 'ALPHA-STRATEGY')
    options = parser.parse_args()
    if options.rebuild:
        payload = snapshot(options.repo)
        body = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n'
        SNAPSHOT.parent.mkdir(exist_ok=True)
        SNAPSHOT.write_text(body, encoding='utf-8')
    report = load_review()
    print(f"Verified {report['meta']['baseline']}: 36 historical paths, 4 OOS summaries and 2 OOS paths.")
