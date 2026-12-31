"""Verify the bundled monthly snapshot. Rebuilding requires nine additional research tables.

No Git, network, licensed data or model training required.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
from pathlib import Path
import statistics
from hashlib import sha256

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'strategy/r1_source'
SNAPSHOT = ROOT / 'results/r1_review/review.json'
PROJECT = 'Stoneflow-ALPHA-R1'
# Distribution profile is explicit: a damaged course copy must never silently downgrade.
WITH_RESEARCH_FILES = False
COMMIT = '60d87edb2b89da8dd29fafb392a6cb873addf0d4'
BASELINE = 'four_iv_k6_r1'
ACCOUNT = 'results/k6_repair_20261216/release/'
EVIDENCE = 'results/r1_evidence_20261217/exhibits/'
OOS = 'results/oos_2026_20261221/release/'
OOS_SAMPLE = 'provisional_oos_2026_01_09'
WEIGHT_COLUMNS = {'core': 'core_weight', 'ibes': 'weight_ibes',
                  'issuance': 'weight_neissQ', 'ipca': 'weight_ipca'}
# The experiment identifiers encode RETAINED sleeves as bits 1, 2, 4 and 8.
RETAINED = {'core': '14', 'ibes': '13', 'issuance': '11', 'ipca': '07'}
MODES = {10: 'fixed', 20: 'stress'}
BENCHMARKS = {'cash': 'RF', 'market': 'Market', 'passive': 'Passive10'}
PERIODS = [f'{y}-{m:02}' for y in range(2015, 2026) for m in range(1, 13)][:-1]
FUTURE = ['2025-12'] + [f'2026-{m:02}' for m in range(1, 10)]
REFERENCES = {
    '策略实现与复算范围': 'strategy/README.md',
    '正式月账 · 10 bp': ACCOUNT + 'current_monthly.csv',
    '压力月账 · 20 bp': ACCOUNT + 'stress_monthly.csv',
    '删减实验与风险归因': 'results/r1_review/README.md',
    '历史净值': EVIDENCE + 'wealth.csv',
    '历史指标与费用': EVIDENCE + 'metrics.csv',
    '夏普差值区间': EVIDENCE + 'overview.csv',
    '风险贡献': EVIDENCE + 'risk.csv',
    '2026 年回放脚本': 'results/oos_2026_20261221/oos_r1.py',
    '2026 年回放核验脚本': 'results/oos_2026_20261221/verify_oos.py',
    '2026 回放净值': OOS + 'wealth.csv',
    '2026 回放指标': OOS + 'summary.csv',
    '2026 V0 流动性情景': OOS + 'capacity.csv',
}


INPUT_HASHES = {
    'results/k6_repair_20261216/release/current_monthly.csv': 'e17e92a77e5264f972e74d7b4263e773dad46cb331bec91894ea40f42bad98e0',
    'results/k6_repair_20261216/release/stress_monthly.csv': '461d9dc2f89eaf26840ba8d112f82f83fa0a284d5f9936a17940dddaccdfea0e',
    'results/oos_2026_20261221/release/capacity.csv': '9f2a92bd268888e560f4f11e134a02478387aac42fbe6963e1d5ff0dca04bbb0',
    'results/oos_2026_20261221/release/summary.csv': 'ed2584f0dbde5ec227f49d5b4b8820ed2839c4e7af46c42188c32d5ef5eba6c8',
    'results/oos_2026_20261221/release/wealth.csv': 'cab0fcdde3eae0a5810a77e5c5b0eb43ac41e00e68cb3f8aa395996ee8dd87ea',
    'results/r1_evidence_20261217/exhibits/metrics.csv': '22fb52d7e1213415392f9e41fc413f99c26e407b6c5105f83f6f8b0287e49ece',
    'results/r1_evidence_20261217/exhibits/overview.csv': '480eba0279009b234fc9ed3eed3f0f8dc90e758c9c1dcc9b69361ef5b6edfeae',
    'results/r1_evidence_20261217/exhibits/risk.csv': '695d64913baf3af4c2dd74e79dcc0d9cd84dce6b9018ee3f5fa045ce86d2d5fe',
    'results/r1_evidence_20261217/exhibits/wealth.csv': '2bd738e510d234a65d0199364d9add9b22b4bf0d8ed0e688372c8fe5e368c534',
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
    raw = (repo / path).read_bytes()
    require(sha256(raw.replace(b"\r\n", b"\n")).hexdigest() == INPUT_HASHES[path],
            f"汇总表与作业版本不符 · {path}")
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


def snapshot(repo=SOURCE):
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
    meta = dict(project=PROJECT, inputs="tables" if WITH_RESEARCH_FILES else "snapshot",
                commit=COMMIT, baseline=BASELINE, months=len(weights),
                start=PERIODS[1], end=PERIODS[-1], verified=True,
                verification='依据本项目汇总表复算月度净值和绩效指标。未重跑逐股回测。')
    sources = [dict(name=label, path=path if path.endswith('.md') else 'strategy/r1_source/' + path)
               for label, path in REFERENCES.items()]
    if not WITH_RESEARCH_FILES:
        sources = [
            dict(name="策略复现指南", path="strategy/README.md"),
            dict(name="组合复算", path="strategy/reproduce.py"),
            dict(name="净额下单示例", path="strategy/netting_example.py"),
            dict(name="数据口径", path="results/r1_review/README.md"),
            dict(name="月度组合与删减实验", path="results/r1_review/review.json"),
            dict(name="容量与交易情景", path="results/r1_review/exhibits.json"),
        ]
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


def check_capacity(rows):
    # Nine-month V0 replay only. This is not the five-day execution experiment.
    require([r['aum'] for r in rows] == [1e6, 1e7, 1e8, 1e9], 'V0 AUM scenarios')
    first = rows[0]
    for row in rows:
        aum = row['aum']
        require(row['orders'] == first['orders'] > 0, 'V0 order count')
        for field in ('gross_notional', 'missing_adv_notional', 'participation_median',
                      'participation_p90', 'participation_p99', 'participation_max',
                      'weighted_participation_p90'):
            match(row[field], first[field] * (aum / first['aum']), 'V0 linear ADV ' + field)
        for part, limit in [('weighted_participation_p90', 'conditional_aum_5pct_p90'),
                            ('participation_max', 'worst_order_aum_5pct')]:
            require(math.isfinite(row[part]) and row[part] > 0, 'Invalid V0 participation')
            match(row[limit], .05 * aum / row[part], 'V0 ' + limit)


def validate(data):
    meta = data['meta']
    require(meta.get('inputs') == ('tables' if WITH_RESEARCH_FILES else 'snapshot'), 'R1 input profile')
    require(meta['commit'] == COMMIT and meta['baseline'] == BASELINE and
            meta['months'] == 130 and meta['verified'] is True and
            (meta['start'], meta['end']) == (PERIODS[1], PERIODS[-1]), 'Wrong snapshot')
    require(data['oos']['provisional'] is True, 'OOS link caveat required')
    check_capacity(data['oos']['capacity'])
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


def same_snapshot(saved, rebuilt):
    """Only floating-point roundoff may vary across Python versions."""
    if type(saved) is not type(rebuilt):
        return False
    if isinstance(rebuilt, dict):
        return saved.keys() == rebuilt.keys() and all(
            same_snapshot(saved[k], v) for k, v in rebuilt.items())
    if isinstance(rebuilt, list):
        return len(saved) == len(rebuilt) and all(
            same_snapshot(a, b) for a, b in zip(saved, rebuilt))
    if isinstance(rebuilt, float):
        return math.isclose(saved, rebuilt, rel_tol=0, abs_tol=1e-12)
    return saved == rebuilt


def rebuild_snapshot(repo, path=SNAPSHOT):
    """Always check the input CSVs. Keep a matching snapshot byte-for-byte."""
    payload = snapshot(repo)
    try:
        saved = json.loads(path.read_text(encoding='utf-8'))
        if same_snapshot(saved, payload):
            validate(saved)
            return False
    except (FileNotFoundError, ValueError):
        # A missing, unreadable JSON or invalid snapshot can be rebuilt from the CSVs.
        pass
    body = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n'
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body.encode('utf-8'))
    return True


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--rebuild', action='store_true', help='Read the bundled CSV files and regenerate review.json')
    parser.add_argument('--source-dir', '--repo', dest='repo', type=Path, default=SOURCE,
                        help='本地策略目录，默认为 strategy/r1_source')
    options = parser.parse_args()
    if options.rebuild:
        try:
            updated = rebuild_snapshot(options.repo)
        except (OSError, ValueError) as err:
            parser.exit(1, f"重建失败，请检查本地策略汇总表和快照路径。{err}\n")
        print('已从九张汇总表重建快照。' if updated else '九张汇总表复算一致，保留现有快照。')
    report = load_review()
    print(f"Verified {report['meta']['baseline']}: 36 historical paths, 4 OOS summaries and 2 OOS paths.")
