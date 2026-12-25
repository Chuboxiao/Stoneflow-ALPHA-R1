"""One navigation bar for standalone HTML, the published demo and local lab."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
import re

STYLE = Path(__file__).resolve().parents[1] / 'web/dist/site-nav.css'
PRIMARY = [('alpha', '组合总览'), ('portfolio', '策略详解'), ('evaluation', '策略评价'),
           ('strategies', '研究工作台')]
ARCHIVE = [('index', '课程实验'), ('5dr', '5DR 反转'), ('breakout', '20 日突破'),
           ('analysis', '策略分析'), ('full', 'A 股完整报告'), ('factors', '因子观测台'),
           ('evolution', '因子改进'), ('evolution-20261030', '因子演化初探'),
           ('legacy-alpha', '五策略归档'), ('legacy-portfolio', '五策略原版汇报'),
           ('capacity', '历史容量评审')]
LOCAL = [('backtest', '本机回测'), ('live-5dr', '5DR 研究'), ('live-breakout', '突破研究'),
         ('live-factors', '因子评价'), ('live-evolution', '因子改进实验')]
LIVE_ROUTES = {'backtest': '/backtest', 'live-5dr': '/5dr', 'live-breakout': '/breakout',
               'live-factors': '/factors', 'live-evolution': '/factors/improve'}
SYMBOL = """<svg class="sf-symbol" aria-hidden="true" viewBox="0 0 40 42" fill="none"><g stroke="currentColor" stroke-width="1.6"><rect x="2.8" y="2.8" width="34.4" height="36.4" rx="8"/><path d="M6.6 24c6-6.4 20.8-6.4 26.8 0M6.6 28c6-6.4 20.8-6.4 26.8 0M9.5 30c6-4.6 15-4.6 21 0" stroke-linecap="round"/></g><path d="M20 6c-1.1 2.7-4.1 5.1-4.1 7.4a4.1 4.1 0 0 0 8.2 0c0-2.3-3-4.7-4.1-7.4z" fill="currentColor"/></svg>"""
PROJECTOR = """<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="16" height="11" rx="1"/><path d="m8 6 4 2.5-4 2.5zM10 14v4m-4 0h8"/></svg>"""
CONTROLS = """<script>
(() => {
  const root = document.getElementById('sf-global');
  const menu = root.querySelector('.sf-menu'), archive = root.querySelector('.sf-archive button');
  const panel = root.querySelector('.sf-popup');
  const open = button => button.getAttribute('aria-expanded') === 'true';
  function set(button, value) {
    button.setAttribute('aria-expanded', String(value));
    if (button === archive) panel.hidden = !value;
  }
  function close() { set(archive, false); set(menu, false); }
  menu.addEventListener('click', () => { set(archive, false); set(menu, !open(menu)); });
  archive.addEventListener('click', () => set(archive, !open(archive)));
  document.addEventListener('click', e => {
    if (!root.contains(e.target) || e.target.closest('a')) close();
  });
  document.addEventListener('focusin', e => { if (!root.contains(e.target)) close(); });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const trigger = open(archive) ? archive : open(menu) ? menu : null;
    if (trigger) { e.stopPropagation(); set(trigger, false); trigger.focus(); }
  });
  window.addEventListener('pageshow', close);
})();
</script>"""
END = '<!-- /sf-global -->'


@lru_cache(maxsize=64)
def navbar(key: str, local: bool = False) -> str:
    prefix = '/reports/' if local else ''
    def link(item, label, primary=False):
        attrs = ' class="sf-item"' if primary else ''
        if key == item:
            attrs += ' aria-current="page"'
        if item in ('backtest', 'legacy-alpha'):
            attrs += ' data-sf-group'
        dest = LIVE_ROUTES.get(item, f'{prefix}{item}.html')
        if item == 'strategies':
            dest = '/strategies?project=alpha_r1' if local else 'strategies.html#project=alpha_r1'
            attrs += ' data-sf-local'
        return f'<a{attrs} href="{dest}">{label}</a>'
    primary = ''.join(link(k, label, True) for k, label in PRIMARY)
    items = ARCHIVE + (LOCAL if local else [])
    archive = ''.join(link(k, label) for k, label in items)
    selected = ' sf-selected' if key in dict(items) else ''
    return f'''<div id="sf-global" role="navigation" aria-label="穿石主导航">
<div class="sf-row">
<a class="sf-logo" href="{prefix}alpha.html" aria-label="穿石 Stoneflow 首页">{SYMBOL}<b>穿石</b><span>STONEFLOW</span></a>
<button class="sf-menu" type="button" aria-controls="sf-links" aria-label="导航菜单" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
<div class="sf-links" id="sf-links">{primary}<div class="sf-archive">
<button class="sf-item{selected}" type="button" aria-expanded="false" aria-controls="sf-archive">研究档案<svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="m1 1 5 5 5-5" stroke="currentColor" stroke-width="1.5" fill="none"/></svg></button>
<div class="sf-popup" id="sf-archive" hidden>{archive}</div>
</div></div>
<a class="sf-present" href="{prefix}portfolio.html#present">{PROJECTOR}进入汇报</a>
</div></div>{CONTROLS}{END}'''


def localize_nav(key: str, html: str) -> str:
    """Use local routes only in the HTTP response, never in exported files."""
    start = html.find('<div id="sf-global"')
    end = html.find(END, start)
    if start < 0 or end < 0:
        return html
    content = html[end + len(END):].replace('href="strategies.html#project=', 'href="/strategies#project=')
    return html[:start] + navbar(key, True) + content


def _old_tools(key: str, header: str) -> str:
    """Extract page-specific controls. Older scripts still set some link targets."""
    def keep(pattern):
        return re.search(pattern, header, flags=re.S).group(0)

    if key == 'capacity':
        controls = '<span hidden id="workbench"></span>' + keep(r'<div class="actions">.*?</div>')
    elif key == 'legacy-portfolio':
        controls = keep(r'<a [^>]+download[^>]*>.*?</a>') + keep(r'<button id="present".*?</button>')
        return '<div class="sf-page-tools topbar">' + controls.replace('进入汇报', '旧版汇报') + '</div>'
    elif key == 'strategies':
        controls = ('<div hidden><span id="home-link"></span><span id="lab-link"></span>'
                    '<span id="reports-link"></span></div>') + keep(r'<span id="mode-badge".*?</span>')
    elif key in ('evolution', 'factors', 'live-evolution', 'live-factors'):
        # The live factor renderer also binds #brand and #navigation.
        controls = keep(r'<span [^>]*id="mode".*?</span>')
        if key.endswith('factors'):
            controls += '<div hidden><span id="brand"></span><span id="navigation"></span></div>'
    elif key in ('live-5dr', 'live-breakout'):
        controls = keep(r'<a [^>]+target="_blank".*?</a>')
    else:
        return ''
    return f'<div class="sf-page-tools">{controls}</div>'


def with_nav(key: str, html: str, *, local: bool = False) -> str:
    """Decorate generated HTML before serialization, including legacy standalone reports."""
    if '<div id="sf-global"' in html:
        return localize_nav(key, html) if local else html
    css = STYLE.read_text(encoding='utf-8')
    if key == 'backtest':
        # Keep local history, data, and help controls in the research sidebar.
        html = re.sub(r'<div class="brand">.*?</small></div></div>', '', html, count=1)
        html = re.sub(r'<a class="nav"[^>]*>.*?</a>', '', html)
        html = re.sub(r'<nav class="module-nav".*?</nav>', '', html, count=1)
        css += '.sidebar{top:72px;height:calc(100% - 72px);min-height:calc(100vh - 72px)}'
    elif key == 'legacy-alpha':
        html = re.sub(r'<div class="wrap bar">.*?</div>', '<div hidden><span id="workspace"></span>'
                      '<span id="lab"></span></div>', html, count=1, flags=re.S)
    elif key in ('index', '5dr', 'breakout', 'analysis', 'full'):
        html = re.sub(r'<nav class="site-nav".*?</nav>', '', html, count=1, flags=re.S)
    elif key == 'evolution-20261030' and '<body' not in html:
        html = html.replace('<meta charset=', '<head><meta charset=', 1)
        html = html.replace('<main>', '</head><body><main>', 1)
        html = html.replace('</html>', '</body></html>', 1)
    elif key not in ('alpha', 'portfolio', 'evaluation'):
        html = re.sub(r'<header\b[^>]*>.*?</header>', lambda m: _old_tools(key, m.group()),
                      html, count=1, flags=re.S)
    html = html.replace('</head>', f'<style>{css}</style></head>', 1)
    return re.sub(r'<body\b[^>]*>', lambda m: m.group() + navbar(key, local), html, count=1)
