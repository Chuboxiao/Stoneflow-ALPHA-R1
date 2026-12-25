"""Local strategy projects, context snapshots and an append-only work journal.

Editing project context does not execute strategies or create backtest results.
Personal workspace state is kept outside the published report build inputs.
"""
from __future__ import annotations

from contextlib import contextmanager
from copy import deepcopy
from datetime import datetime
import json
import os
from pathlib import Path
import re
import threading
from urllib.parse import urlparse
import uuid
from zoneinfo import ZoneInfo

try:
    import fcntl
except ImportError:  # One-process locking on non-POSIX platforms.
    fcntl = None

ROOT = Path(__file__).resolve().parent
SEED_FILE = ROOT / 'examples/strategy_projects.json'
CONTEXT_FIELDS = ('objective', 'mechanism', 'rules', 'data', 'constraints', 'open_questions')


def now() -> str:
    return datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds')


def text(value, field: str, limit: int = 20000, required: bool = False) -> str:
    if not isinstance(value, str):
        raise ValueError(field + '需要文字')
    value = value.strip()
    if len(value) > limit or (required and not value):
        raise ValueError(field + '为空或过长')
    return value


def safe_link(value) -> str:
    value = text(value, '结果地址', 2000, True)
    if any(ord(c) < 32 for c in value):
        raise ValueError('结果地址包含无效字符')
    parsed = urlparse(value)
    if parsed.scheme in ('http', 'https') and parsed.hostname and not parsed.username and not parsed.password:
        return value
    if (not parsed.scheme and not parsed.netloc and value.startswith(('/reports/', '/files/', '/review-files/', '/breakout-files/'))
            and '..' not in parsed.path.split('/')):
        return value
    raise ValueError('结果地址需要 http(s) 链接或本机报告路径')


def seed_projects() -> list[dict]:
    seeds = json.loads(SEED_FILE.read_text(encoding='utf-8'))
    projects = []
    for item in seeds:
        p = deepcopy(item)
        p.update(revision=0, created_at=item['snapshot_date'], updated_at=item['snapshot_date'])
        p['entries'], p['history'] = [], []
        p['versions'] = [{'id': 'v001', 'title': '已登记的策略上下文',
                          'reason': '根据现有说明登记；结果保留各自来源与适用版本。',
                          'created_at': item['snapshot_date'], 'context': deepcopy(p['context']),
                          'kind': 'registered', 'source_ref': item.get('source_ref', ''),
                          'result_ids': [r['id'] for r in p['results']]}]
        projects.append(p)
    return projects


class StrategyWorkspace:
    def __init__(self, directory: Path):
        self.directory = Path(directory)
        self.lock = threading.RLock()

    @contextmanager
    def locked(self):
        with self.lock:
            self.directory.mkdir(parents=True, exist_ok=True)
            with (self.directory / '.workspace.lock').open('a') as lockfile:
                if fcntl:
                    fcntl.flock(lockfile.fileno(), fcntl.LOCK_EX)
                try:
                    for p in seed_projects():
                        if not self.path(p['id']).exists():
                            self.write(p)
                    yield
                finally:
                    if fcntl:
                        fcntl.flock(lockfile.fileno(), fcntl.LOCK_UN)

    def path(self, project_id: str) -> Path:
        if not isinstance(project_id, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,63}', project_id):
            raise ValueError('无效策略项目编号')
        return self.directory / (project_id + '.json')

    def write(self, project: dict):
        destination = self.path(project['id'])
        temporary = destination.with_suffix('.' + uuid.uuid4().hex + '.tmp')
        try:
            with temporary.open('w', encoding='utf-8') as stream:
                json.dump(project, stream, ensure_ascii=False, allow_nan=False, indent=2)
                stream.write('\n')
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, destination)
        finally:
            temporary.unlink(missing_ok=True)

    def read_unlocked(self, project_id: str) -> dict:
        path = self.path(project_id)
        if not path.is_file():
            raise FileNotFoundError('未找到策略项目')
        return json.loads(path.read_text(encoding='utf-8'))

    def list(self) -> list[dict]:
        with self.locked():
            return sorted([json.loads(p.read_text(encoding='utf-8')) for p in self.directory.glob('*.json')],
                          key=lambda p: (p['updated_at'], p['id'] == 'alpha_strategy', p['title']), reverse=True)

    def read(self, project_id: str) -> dict:
        with self.locked():
            return self.read_unlocked(project_id)

    def create(self, payload: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValueError('项目请求需要对象')
        title = text(payload.get('title'), '策略名称', 120, True)
        market = text(payload.get('market', ''), '市场', 80)
        objective = text(payload.get('objective', ''), '目标')
        stamp = now()
        project = {'id': 'strategy_' + uuid.uuid4().hex[:12], 'title': title, 'market': market,
                   'source_ref': '', 'source_url': '', 'revision': 0, 'created_at': stamp, 'updated_at': stamp,
                   'context': {key: objective if key == 'objective' else '' for key in CONTEXT_FIELDS},
                   'versions': [], 'entries': [], 'history': [], 'results': []}
        with self.locked():
            if len(list(self.directory.glob('*.json'))) >= 200:
                raise ValueError('项目数量已达上限')
            self.write(project)
        return project

    def apply(self, project_id: str, payload: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValueError('更新请求需要对象')
        with self.locked():
            project = self.read_unlocked(project_id)
            expected = payload.get('expected_revision')
            if type(expected) is not int or expected != project['revision']:
                raise RuntimeError('项目已在其他窗口更新。请重新载入后再保存，避免覆盖已有记录。')
            action, stamp = payload.get('action'), now()
            event = {'action': action, 'created_at': stamp}
            if action == 'save_context':
                incoming = payload.get('context')
                if not isinstance(incoming, dict) or set(incoming) != set(CONTEXT_FIELDS):
                    raise ValueError('策略上下文字段不完整')
                context = {key: text(incoming[key], key) for key in CONTEXT_FIELDS}
                changes = {key: {'before': project['context'][key], 'after': context[key]}
                           for key in CONTEXT_FIELDS if project['context'][key] != context[key]}
                if not changes:
                    return project
                event.update(changes=changes, reason=text(payload.get('reason', '更新策略上下文'), '调整理由', 4000))
                project['context'] = context
            elif action == 'add_entry':
                kind = payload.get('kind')
                if kind not in ('note', 'decision', 'todo', 'experiment'):
                    raise ValueError('未知工作记录类型')
                if len(project['entries']) >= 2000:
                    raise ValueError('工作记录数量已达上限，请先导出归档')
                entry = {'id': uuid.uuid4().hex[:12], 'kind': kind, 'body': text(payload.get('body'), '记录', 20000, True),
                         'created_at': stamp, 'done': False, 'context_revision': project['revision']}
                project['entries'].append(entry)
                event['entry_id'] = entry['id']
            elif action == 'toggle_task':
                entry = next((e for e in project['entries'] if e['id'] == payload.get('entry_id') and e['kind'] == 'todo'), None)
                if entry is None:
                    raise ValueError('未找到待办')
                entry['done'] = not entry['done']
                event.update(entry_id=entry['id'], done=entry['done'])
            elif action == 'snapshot':
                version = {'id': f"v{len(project['versions']) + 1:03d}",
                           'title': text(payload.get('title'), '版本名称', 120, True),
                           'reason': text(payload.get('reason'), '版本说明', 4000, True),
                           'created_at': stamp, 'context': deepcopy(project['context']),
                           'kind': 'context_only', 'source_ref': project.get('source_ref', ''), 'result_ids': []}
                project['versions'].append(version)
                event['version_id'] = version['id']
            elif action == 'attach_result':
                result = {'id': uuid.uuid4().hex[:12], 'title': text(payload.get('title'), '结果名称', 120, True),
                          'url': safe_link(payload.get('url')), 'summary': text(payload.get('summary', ''), '结果说明', 4000),
                          'kind': 'manual_link', 'created_at': stamp, 'context_revision': project['revision']}
                project['results'].append(result)
                event['result_id'] = result['id']
            else:
                raise ValueError('未知项目操作')
            project['history'].append(event)
            project['revision'] += 1
            project['updated_at'] = stamp
            self.write(project)
            return project
