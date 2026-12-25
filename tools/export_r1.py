"""Standalone R1 pages. Embed one verified snapshot for offline presentation."""
from __future__ import annotations
import json
from pathlib import Path

from tools.build_r1_review import load_review
from tools.alpha_exhibits import TARGET, load_exhibits

ROOT = Path(__file__).resolve().parents[1]
UI = ROOT / 'web/dist'
ACCOUNT = '''<div class="seg" role="group" aria-label="组合账户">
  <button data-account="V0">V0</button><button data-account="V10">V10</button></div>'''
MODES = '''<div class="seg" id="plot-controls" role="group" aria-label="图表指标">
  <button data-mode="nav">净值</button><button data-mode="drawdown">回撤</button></div>'''
PLOT = '''<div id="plot-view">
  <div id="plot"><svg id="curve" role="img" aria-label="历史曲线"></svg></div>
  <div class="scrub"><label for="month">回看月份</label><input type="range" min="1" max="130" id="month"><output for="month" id="date"></output></div>
</div>'''


def source_paths():
    return [Path(__file__), TARGET, ROOT/'tools/alpha_exhibits.py', ROOT/'tools/build_r1_review.py', ROOT/'results/r1_review/review.json',
            ROOT/'tools/site_nav.py', UI/'site-nav.css', *sorted(UI.glob('r1*.*'))]


def review_data():
    review=load_review()
    return {**review, 'exhibits':load_exhibits(review)}


def export_files():
    raw = json.dumps(review_data(), ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    embedded = raw.replace('<', r'\u003c').replace('>', r'\u003e').replace('&', r'\u0026')
    def read(name):
        return (UI / name).read_text(encoding='utf-8')
    def insert(html):
        html=html.replace('</head>','<style>'+read('r1-lab.css')+'</style></head>',1)
        html=html.replace('</script>\n<script>', '</script>\n<script>'+read('r1-lab.js')+'\n'+read('r1-engine.js')+'</script>\n<script>',1)
        return html.replace('<script id="r1-data" type="application/json"></script>',
                            '<script id="r1-data" type="application/json">'+embedded+'</script>')
    layout = read('r1-layout.html').replace('<!-- STYLE -->', read('r1.css')).replace('<!-- SCRIPT -->', read('r1.js'))
    result = {'portfolio-data.json': raw + '\n'}
    for page, name, title in [('alpha','home','ALPHA R1 多策略组合'),('evaluation','evaluation','策略评价 · ALPHA R1')]:
        html = layout.replace('<!-- TITLE -->',title).replace('<!-- PAGE -->',page)
        html = html.replace('<!-- CONTENT -->',read(f'r1-{name}.html'))
        for token, value in [('ACCOUNT',ACCOUNT),('MODES',MODES),('PLOT',PLOT)]:
            html = html.replace(f'<!-- {token} -->', value)
        result[page+'.html'] = insert(html)
    story = read('r1-story.html').replace('<link rel="stylesheet" href="r1-story.css">',
                                          '<style>'+read('r1-story.css')+'</style>')
    result['portfolio.html'] = insert(story.replace('<script src="r1-story.js"></script>',
                                                   '<script>'+read('r1-story.js')+'</script>'))
    return result


def legacy_reports(old):
    pages = {'legacy-data.json': old['portfolio-data.json']}
    for key in ('alpha', 'portfolio'):
        html = old[key+'.html'].replace('portfolio-data.json','legacy-data.json')
        for stem in ('alpha','portfolio'):
            html = html.replace(stem+'.html','legacy-'+stem+'.html')
        pages['legacy-'+key+'.html'] = html
    return pages


def mark_archive(html):
    warning = ('<div class="sf-archive-warning" style="padding:12px 4%;font:15px/1.6 system-ui;'
               'background:#f6ecd8;color:#654223;text-align:center">历史归档 · 五策略版本。'
               '旧容量估算曾漏计部分退出交易，这里的结果不能用于判断 R1 的表现与容量。'
               ' <a style="color:inherit" href="evaluation.html">查看 R1 评价 ↗</a></div>')
    return html.replace('<body>', '<body>'+warning, 1).replace('<title>', '<title>历史归档 · ',1)

