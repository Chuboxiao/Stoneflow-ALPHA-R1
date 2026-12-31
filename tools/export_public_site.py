"""Build the static public Stoneflow ALPHA demo without the local backtest API."""
import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_report_site import build


# Only rendered, read-only reports. Never copy the full workspace or local notes.
PAGES = ('alpha', 'portfolio', 'evaluation', 'legacy-alpha', 'legacy-portfolio', 'capacity', 'strategies', 'index', '5dr', 'breakout',
         'analysis', 'full', 'factors', 'evolution', 'evolution-20261030')


def public_html(key, source):
    html = source.replace('index.html', 'course.html')
    # These choices belong to the browser. Avoid sending them to the static host.
    html = html.replace('new URLSearchParams(location.search)', 'new URLSearchParams(location.hash.slice(1))')
    html = html.replace('?project=', '#project=')
    html = html.replace('<head>', '<head><meta name="robots" content="noindex">', 1)
    # Course links refer to the A-share studies. Their offline equivalent is
    # the course report, distinct from the R1 presentation and trial workspace.
    html = html.replace('href="http://127.0.0.1:8765/backtest"', 'href="full.html"')
    html = html.replace('href="full.html">本机回测 ↗', 'href="full.html">A 股回测报告')
    html = html.replace('可运行的实验室在本机：双击仓库中的Start.command，再访问 http://127.0.0.1:8765/backtest 。', '')
    if key == 'legacy-alpha':
        html = html.replace('portfolio.html?present=1', 'portfolio.html#present')
        html = re.sub(r'portfolio\.html\?leg=(\d)#strategies', r'portfolio.html#leg=\1', html)
        html = html.replace("'legacy-portfolio.html?leg='+i+'&month='+row.month+'&variant='+v.label+'#strategies'",
                            "'legacy-portfolio.html#leg='+i+'&month='+row.month+'&variant='+v.label")
        html = html.replace("if (v.weight === 0.1) current.searchParams.delete('variant');\n"
                            "      else current.searchParams.set('variant', v.label);",
                            "current.hash = v.weight === 0.1 ? '' : 'variant=' + v.label;")
        html = html.replace('<title>', '<meta name="description" content="穿石 ALPHA 美股多策略组合。切换市场配置，复盘每月收益和回撤，查看五策略资金预算与交易成本。"><title>', 1)
        html = html.replace('id="lab">A 股实验室', 'id="lab">课程报告')
    if key in ('legacy-alpha', 'capacity', 'strategies'):
        html = re.sub(r"const (localReport|local)\s*=\s*\[[^\n]*location\.hostname[^\n]*?;",
                      r'const \1 = false;', html)
    if key == 'legacy-portfolio':
        html = html.replace("if (params.get('present')==='1') togglePresentation();",
                            "if (location.hash === '#present') togglePresentation();\n"
                            "  else if (params.has('leg')) updateChapter(1,true);")
        html = re.sub(r"  if \(\['localhost'[^\n]+\n[^\n]+\n  \}\n", '', html)
    if key == 'strategies':
        html = html.replace('href="full.html">回测实验室', 'href="full.html">A 股回测报告')
        html = html.replace('<a href="http://127.0.0.1:8765/strategies">打开本机工作台 ↗</a>', '')
        html = html.replace('这是公开的策略目录快照。编辑、工作记录和上下文版本保存在本机，不随报告自动发布。',
                            '这里可以查阅策略说明、版本背景和已保存的结果。个人工作记录仅保存在研究者本机。')
        html = html.replace('本机工作台</span></header>', '公开只读快照</span></header>')
    if key == 'evolution':
        for path, target in [('/', 'alpha.html'), ('/backtest', 'full.html'),
                             ('/factors', 'factors.html'), ('/factors/improve', 'evolution.html')]:
            html = html.replace('href="' + path + '"', 'href="' + target + '"')
        html = html.replace('href="/reports/', 'href="')
        html = html.replace('href="full.html">策略回测', 'href="full.html">A 股回测报告')
    return html


class LinkCheck(HTMLParser):
    def __init__(self, names):
        super().__init__()
        self.names = names

    def handle_starttag(self, tag, attrs):
        if tag != 'a':
            return
        url = urlsplit(dict(attrs).get('href') or '')
        if not url.scheme and url.query:
            raise ValueError(f'Query passed to static host: {url.path}')
        if not url.scheme and url.path and url.path not in self.names:
            raise ValueError(f'Unresolved public link: {url.path}')


def generate():
    reports = build()
    files = {}
    for name in PAGES:
        target = 'course' if name == 'index' else name
        files[target + '.html'] = public_html(name, reports[name + '.html'].decode()).encode()
    files['index.html'] = files['alpha.html']
    files['portfolio-data.json'] = reports['portfolio-data.json']
    files['legacy-data.json'] = reports['legacy-data.json']
    assert len(json.loads(files['portfolio-data.json'])['weights']) == 130
    for name, data in files.items():
        text = data.decode()
        # Exact opt-in presenter bridge, only in the ALPHA workspace.
        # No other address, filesystem path or credential may pass this check.
        if name == 'strategies.html':
            presenter = "const localOrigin='http://127.0.0.1:8766';"
            if text.count(presenter) != 1:
                raise ValueError('Unexpected presenter origin')
            text = text.replace(presenter, '', 1)
        if re.search(r'/Users/|/private/tmp|/home/|local_notes|file://|localhost|127\.0\.0\.1|'
                     r'sk-[a-zA-Z0-9_.-]{18,}|github_pat_|gh[pousr]_[a-zA-Z0-9]{25}|-----BEGIN [A-Z ]*PRIVATE KEY', text):
            raise ValueError(f'Review unexpected local reference in {name}')
        if name.endswith('.html'):
            LinkCheck(files).feed(text)
    return files


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    files = generate()
    args.destination.mkdir(parents=True, exist_ok=True)
    extra = set(p.name for p in args.destination.iterdir()) - set(files)
    if extra:
        parser.error('Unexpected files in public output directory: ' + str(extra))
    for name, content in files.items():
        (args.destination / name).write_bytes(content)
    print(f'Checked and exported {len(files)} public files.')
