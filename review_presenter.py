"""Private, operator-confirmed classroom adapter for the Stoneflow public demo.
Run from a trusted terminal. The web page never receives a provider credential.
Only a numeric review request can leave the device, after per-call approval.
"""
from __future__ import annotations
from datetime import datetime, timezone, timedelta
from getpass import getpass, GetPassWarning
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import json
import mimetypes
import re
import os
import secrets
import sqlite3
import subprocess
import sys
import threading
import time
import warnings
import webbrowser
from urllib.parse import urlsplit

from strategy_reviewer import (ALLOCATION_MODE, OPENAI_MODEL, OPENAI_EFFORT,
                               PROVIDERS, request_once, validate_packet)


ROOT=Path(__file__).resolve().parent
PORT=8766
HOST='127.0.0.1'
PUBLIC='https://stoneflow-alpha.pkucoecourse.chatgpt.site'
LOCAL=f'http://{HOST}:{PORT}'
LAB='/strategies.html#project=alpha_r1&tab=evolve&month=2020-03&demo=live'
API='/api/presenter'
LEDGER=ROOT/'local_notes'/'presenter-usage.sqlite3'
# This limits review submissions across providers, not provider-side dollar spend.
MONTHLY_REQUESTS=80
MAX_BODY=4096
TZ=timezone(timedelta(hours=8))
FILES={'index.html','alpha.html','strategies.html','evaluation.html','portfolio.html',
       'legacy-alpha.html','legacy-portfolio.html','legacy-data.json','portfolio-data.json',
       'capacity.html','5dr.html','breakout.html','analysis.html','full.html','factors.html',
       'evolution.html','evolution-20261030.html','course.html'}


def quota(path, *, reserve=False, now=None):
    """One counter across all sessions in this project. No prompts or secrets."""
    period=(now or datetime.now(TZ)).astimezone(TZ).strftime('%Y-%m')
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    if path.is_symlink() or path.parent.is_symlink():
        raise OSError('Invalid usage path')
    db=sqlite3.connect(path,timeout=4)
    try:
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS calls(month TEXT PRIMARY KEY, n INTEGER NOT NULL)')
            if reserve:
                db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT n FROM calls WHERE month=?',(period,)).fetchone()
            count=row[0] if row else 0
            if type(count) is not int or count<0:
                raise RuntimeError('次数记录异常，已停止调用。')
            if reserve:
                if count>=MONTHLY_REQUESTS:
                    raise RuntimeError('本机本月复核次数已用完。')
                count+=1
                db.execute('INSERT OR REPLACE INTO calls(month,n) VALUES(?,?)',(period,count))
        return {'month':period,'used':count,'max':MONTHLY_REQUESTS}
    finally:
        db.close()


APPROVE_SCRIPT = """
on run argv
    set info to item 1 of argv
    set answer to display dialog info with title "穿石 · 本机授权" buttons {"拒绝", "仅允许一次"} default button "拒绝" cancel button "拒绝" giving up after 60 with icon caution
    if gave up of answer then return "cancel"
    return button returned of answer
end run
"""


def model_label(name, model):
    detail = f' · 推理强度 {OPENAI_EFFORT}' if model == OPENAI_MODEL else ''
    return f'{name} · {model}{detail}'


def native_approval(provider,packet,used,*,configured_model=None):
    """Independent local action: no browser can confirm for the presenter."""
    name,model,_,_=PROVIDERS[provider]
    model=configured_model or model
    details=('含逐一移除四项子策略的回测差值。' if packet.get('mode')==ALLOCATION_MODE
             else f'含 {len(packet["prior"])} 条此前试验差值。')
    message=(f'本次将发送至 {model_label(name,model)}\n检查月 {packet["month"]}，市场收益 {packet["marketReturn"]:.2%}，'
             f'{details}\n\n仅发送复核说明和数字摘要，不含持仓与日志。'
             f'本次可能计费。本机已预留 {used["used"]}/{used["max"]} 次，含失败请求。\n\n'
             '仅在你刚刚亲自发起复核时允许。')
    if sys.platform=='darwin':
        try:
            r=subprocess.run(['/usr/bin/osascript','-e',APPROVE_SCRIPT,message],
                             capture_output=True,timeout=65,check=False,text=True)
            return r.returncode==0 and r.stdout.strip()=='仅允许一次'
        except (OSError,subprocess.TimeoutExpired,UnicodeError):
            return False
    return False


class Denied(PermissionError):
    """Only public text may accompany this exception."""


class ReviewFailed(ValueError):
    """A sanitized adapter error after reservation, not a provider invoice."""
    def __init__(self, message, usage):
        super().__init__(message)
        self.usage = usage


def confirm_and_reserve(provider,packet,ledger,approve):
    try:
        usage=quota(ledger)
        if usage['used']>=usage['max']:
            raise RuntimeError('复核次数已达本机月度上限。')
        if not approve(provider,packet,usage):
            raise Denied('本机未授权或确认超时。本次没有发送。')
        # A network failure can still mean a charge. Reserve before sending.
        return quota(ledger,reserve=True)
    except Denied:
        raise
    except (OSError,sqlite3.Error):
        raise RuntimeError('无法确认本机用量，本次调用已停止。') from None


def approve_legacy(packet,model):
    try:
        return confirm_and_reserve('openai',packet,LEDGER,
            lambda p,data,counts: native_approval(p,data,counts,configured_model=model))
    except Denied as exc:
        raise ValueError(str(exc)) from None


class Gate:
    def __init__(self,credentials,ledger=LEDGER,approve=native_approval,review=request_once):
        self._credentials={p:credentials[p] for p in PROVIDERS if credentials.get(p)}
        self._ledger=ledger
        self._approve=approve
        self._review=review
        self._mutex=threading.Lock()
        self._tokens={}
        self._token_lock=threading.Lock()

    def options(self,origin):
        now=time.monotonic()
        with self._token_lock:
            self._tokens={k:v for k,v in self._tokens.items() if v[0]>now}
            while len(self._tokens)>=12:
                self._tokens.pop(next(iter(self._tokens)))
            token=secrets.token_urlsafe(24)
            self._tokens[token]=(now+600,origin)
        return {'ticket':token,'providers':[{'id':p,'model':PROVIDERS[p][1]} for p in self._credentials],
                'usage':quota(self._ledger)}

    def consult(self,origin,body):
        if not isinstance(body,dict) or set(body)!={'provider','ticket','packet'}:
            raise ValueError('请使用工作台的复核按钮。')
        provider=body['provider']
        if not isinstance(provider,str) or provider not in self._credentials:
            raise ValueError('所选平台没有在本次汇报中启用。')
        packet=validate_packet(body['packet'])
        token=body['ticket']
        with self._token_lock:
            item=self._tokens.pop(token,None) if isinstance(token,str) else None
        if not item or item[0]<=time.monotonic() or item[1]!=origin:
            raise Denied('复核会话已使用或过期，请重新连接。')
        if not self._mutex.acquire(blocking=False):
            raise RuntimeError('已有一次复核正在等待，请勿重复发送。')
        try:
            usage=confirm_and_reserve(provider,packet,self._ledger,self._approve)
            try:
                result=self._review(provider,self._credentials[provider],packet)
            except ValueError as exc:
                raise ReviewFailed(str(exc),usage) from None
            return {'model':PROVIDERS[provider][1],'proposal':result['proposal'],'usage':usage}
        finally:
            self._mutex.release()

    def close(self):
        self._credentials.clear()
        self._tokens.clear()


def make_handler(gate,assets):
    class Handler(BaseHTTPRequestHandler):
        timeout=8
        def log_message(self,*args):
            pass

        def respond(self,code,body=b'',mime='application/json; charset=utf-8'):
            if not isinstance(body,bytes):
                body=json.dumps(body,ensure_ascii=False,allow_nan=False).encode()
            self.send_response(code)
            self.send_header('Content-Type',mime)
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(len(body)))
            self.send_header('X-Frame-Options','DENY')
            self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Referrer-Policy','no-referrer')
            if self.path==API:
                self.send_header('Vary','Origin')
                if self.headers.get('Origin')==PUBLIC and self.valid_host():
                    self.send_header('Access-Control-Allow-Origin',PUBLIC)
                    if self.command=='OPTIONS':
                        self.send_header('Access-Control-Allow-Methods','GET, POST')
                        self.send_header('Access-Control-Allow-Headers','Content-Type, X-Stoneflow')
                        self.send_header('Access-Control-Max-Age','120')
                        if self.headers.get('Access-Control-Request-Private-Network')=='true':
                            self.send_header('Access-Control-Allow-Private-Network','true')
            self.end_headers()
            if body:self.wfile.write(body)

        def valid_host(self):
            return self.headers.get_all('Host')==[f'{HOST}:{self.server.server_port}']

        def origin(self):
            local=f'http://{HOST}:{self.server.server_port}'
            origin=self.headers.get('Origin')
            if self.command=='GET' and not origin and self.headers.get('Sec-Fetch-Site')=='same-origin':
                return local
            if len(self.headers.get_all('Origin',[]))==1 and origin in (local,PUBLIC):
                return origin
            return None

        def do_OPTIONS(self):
            if (self.path!=API or not self.valid_host() or self.origin()!=PUBLIC or
                self.headers.get('Access-Control-Request-Method') not in ('GET','POST')):
                return self.respond(403)
            self.respond(204)

        def do_GET(self):
            if not self.valid_host() or not self.path.startswith('/'):return self.respond(403)
            if self.path==API:
                if not self.origin() or self.headers.get('X-Stoneflow')!='review-1':
                    return self.respond(403)
                try:return self.respond(200,gate.options(self.origin()))
                except (OSError,sqlite3.Error,RuntimeError):
                    return self.respond(503,{'error':'本机限额记录不可用，已停止调用。'})
            name=urlsplit(self.path).path.removeprefix('/') or 'index.html'
            if name not in FILES:return self.respond(404)
            if name not in assets:return self.respond(404)
            self.respond(200,assets[name],(mimetypes.guess_type(name)[0] or 'text/plain')+'; charset=utf-8')

        def do_POST(self):
            if (self.path!=API or not self.valid_host() or not self.origin() or
                self.headers.get('X-Stoneflow')!='review-1'):
                return self.respond(403)
            if self.headers.get_content_type()!='application/json':return self.respond(415)
            try:
                lengths=self.headers.get_all('Content-Length',[])
                if len(lengths)!=1 or not re.fullmatch('[0-9]{1,4}',lengths[0]):return self.respond(400)
                n=int(lengths[0])
                if not 0<n<=MAX_BODY or self.headers.get('Transfer-Encoding'):return self.respond(413)
                data=json.loads(self.rfile.read(n))
                return self.respond(200,gate.consult(self.origin(),data))
            except Denied as exc:
                return self.respond(403,{'error':str(exc)})
            except RuntimeError as exc:
                return self.respond(409,{'error':str(exc)})
            except (json.JSONDecodeError,UnicodeError,RecursionError):
                return self.respond(400,{'error':'请求格式有误。'})
            except ReviewFailed as exc:
                return self.respond(400,{'error':str(exc),'usage':exc.usage})
            except ValueError as exc:
                return self.respond(400,{'error':str(exc)})
            except (OSError,sqlite3.Error):
                return self.respond(503,{'error':'无法确认本机用量，本次调用已停止。'})
            except Exception:
                return self.respond(500,{'error':'处理失败，请检查本机服务。'})
    return Handler


def read_credentials():
    """Hidden, transient operator input only. Never use general account defaults."""
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise RuntimeError('请在自己的 Mac 终端中打开启动文件。')
    credentials={}
    print('穿石实验室   /   ALPHA R1   ·   现场复核\n'
          '只粘贴已设置好预算的穿石专用密钥。输入不显示，回车可跳过。\n'
          '密钥只供本次进程使用，不写入网页或磁盘。启动不会请求模型。\n'
          '每次复核均需在 Mac 单独确认。每月三家共用 80 次，不等同于平台账单上限。\n')
    with warnings.catch_warnings():
        warnings.simplefilter('error',GetPassWarning)
        for provider,(name,model,_,_) in PROVIDERS.items():
            while True:
                key=getpass(f'{model_label(name,model)}  专用密钥（可跳过）  ').strip()
                if not key:
                    break
                if (not re.fullmatch(r'sk-[a-zA-Z0-9_.-]{10,509}',key) or
                    key.startswith('sk-sp-') or
                    (provider!='openai' and key.startswith(('sk-proj-','sk-svcacct-'))) or
                    (provider=='openai' and not key.startswith(('sk-proj-','sk-svcacct-'))) or
                    key in credentials.values()):
                    print('密钥格式不匹配或被另一平台使用。请核对平台，或直接回车跳过。')
                    continue
                credentials[provider]=key
                break
    return credentials


def public_files():
    """Freeze a read-only copy before accepting operator credentials."""
    folder=ROOT/'public'
    if folder.is_dir() and not folder.is_symlink() and all(
            (folder/name).is_file() and not (folder/name).is_symlink() for name in FILES):
        return {name:(folder/name).read_bytes() for name in FILES}
    if (ROOT/'tools'/'export_public_site.py').is_file():
        from tools.export_public_site import generate
        data=generate()
        if set(data)==FILES:
            return data
    raise RuntimeError('没有找到汇报网页。请保留完整的汇报包和 public 文件夹。')


def main():
    parser=argparse.ArgumentParser(prog='启动穿石AI汇报.command',description='穿石现场模型复核 · 本机使用')
    parser.add_argument('--preview',action='store_true',help='不读取密钥，仅演练')
    parser.add_argument('--no-open',action='store_true',help='不自动打开网页')
    args=parser.parse_args()
    os.umask(0o077)
    if not args.preview and sys.platform!='darwin':
        print('仅支持 macOS 现场授权。可用 --preview 演练或使用手动导入。')
        return 2
    try:
        assets=public_files()
        gate=Gate({})
        server=ThreadingHTTPServer((HOST,PORT),make_handler(gate,assets))
    except (RuntimeError,ValueError,ImportError) as exc:
        print(str(exc))
        return 1
    except OSError:
        print('无法在本机打开汇报服务。若上次窗口还在，请先按 Control+C 关闭，再重新启动。')
        return 1
    with server:
        try:
            usage=quota(LEDGER)
            if not args.preview:
                gate._credentials.update(read_credentials())
            enabled='、'.join(PROVIDERS[p][0] for p in gate._credentials) or '仅离线演练，可导入 AI 提案'
            lab=LAB.replace('demo=live','demo=compare') if {'qwen','openai'} <= gate._credentials.keys() else LAB
            print(f'\n本次启用  {enabled}\n本月已预留 {usage["used"]}/{usage["max"]} 次。'
                  f'\n本机汇报页  {LOCAL+lab}\n请保持本窗口打开。结束时按 Control+C 关闭，另在平台撤销专用密钥。',flush=True)
            if not args.no_open:
                webbrowser.open(LOCAL+lab)
            server.serve_forever()
        except (GetPassWarning,EOFError,RuntimeError,OSError,sqlite3.Error):
            print('安全输入或用量记录不可用。本次服务已关闭。')
            return 1
        except KeyboardInterrupt:
            print('\n本机服务已关闭。')
        finally:
            gate.close()
    return 0


if __name__=='__main__':
    raise SystemExit(main())
