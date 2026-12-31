"""Prepare the shared workspace shell. Embed only public research, never user journals."""
from __future__ import annotations
import csv
import json
from pathlib import Path

from tools.export_r1 import review_data

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT/'web/dist'
PORTFOLIOS = {'five_day_reversal':'5dr_review','twenty_day_breakout':'breakout_review'}


def index_series():
    out = {}
    for pid,name in PORTFOLIOS.items():
        directory=ROOT/'results'/name
        summary=json.loads((directory/'summary.json').read_text(encoding='utf-8'))
        key=summary['selected_key']
        row=next(r for r in summary['comparison'] if r['key']==key)
        path=directory/'evaluation'/key/'equity.csv'
        with path.open(encoding='utf-8-sig',newline='') as f:
            nav=[float(v['net_value']) for v in csv.DictReader(f)]
        if len(nav)!=row['trading_days'] or abs(nav[-1]-1-row['total_return'])>1e-6:
            raise ValueError('Invalid workspace chart for '+pid)
        out[pid]={'name':row['strategy'], 'from':row['start'], 'to':row['end'], 'nav':nav,
                  'ret':row['total_return'],'mdd':row['max_drawdown'],'sr':row['sharpe_zero_risk_free']}
    return out


def source_paths():
    paths = [ROOT / p for p in ('examples/strategy_projects.json', 'strategy_workspace.py',
             'tools/export_strategy_workspace.py', 'web/dist/strategies.html',
             'web/dist/strategies.css', 'web/dist/strategies.js',
             'web/dist/r1-tuner.js','web/dist/r1-tuner.css','web/dist/r1-advisor.js',
             'web/dist/r1-advisor.css','web/dist/r1-allocation.js','strategy_reviewer.py')]
    for name in PORTFOLIOS.values():
        path=ROOT/'results'/name/'summary.json'
        key=json.loads(path.read_text(encoding='utf-8'))['selected_key']
        paths.extend([path,path.parent/'evaluation'/key/'equity.csv'])
    return paths


def encoded(value):
    source=json.dumps(value,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    return source.replace('<',r'\u003c').replace('>',r'\u003e').replace('&',r'\u0026')


def render_workspace(public=True):
    from strategy_workspace import seed_projects
    read=lambda name:(ASSETS/name).read_text(encoding='utf-8')
    html=read('strategies.html')
    css='\n'.join(read(x) for x in ('strategies.css','r1-monitor.css','r1-tuner.css','r1-advisor.css','r1-desk.css'))
    html=html.replace('<!-- CSS -->',css)
    html=html.replace('<!-- CARE CSS -->',read('r1-care.css'))
    html=html.replace('<!-- INFORMATION -->','<script type="application/json" id="r1-data">'+
        encoded({**review_data(),'course':index_series()})+'</script>')
    # No application instance, local configuration or user directory is accessed.
    if public:
        html=html.replace('<!-- STRATEGY_SEED -->','<script type="application/json" id="strategy-seed">'+
                          encoded(seed_projects())+'</script>')
        html=html.replace('href="/reports/', 'href="')
    js='\n'.join(read(x) for x in ('r1-engine.js','r1-allocation.js','r1-lab.js','r1-monitor.js',
                                   'r1-advisor.js','r1-tuner.js','r1-watch.js','r1-ledger.js','r1-care.js','strategies.js'))
    from strategy_reviewer import ALLOCATION_GUIDE
    return html.replace('<!-- SCRIPT -->',js.replace('/*ALLOCATION_GUIDE*/null',encoded(ALLOCATION_GUIDE)))


def export_files():
    return {'strategies.html':render_workspace()}
