"""Optional local-only proposal adapter. No file, shell, account or order tools."""
from __future__ import annotations

import http.client
import json
import math
import os
import re
import socket
import ssl
import sys
import threading
import urllib.request
from urllib.parse import urlsplit

BUSY = threading.Lock()
OPENAI_MODEL = 'gpt-6.3-astra'
OPENAI_EFFORT = 'low'
WEIGHTS = (0, 5, 15, 20)
GUIDE = """你是穿石实验室的量化研究复核助手，只在历史实验中提议复查，不给实盘买卖指令。
V10 每月保持 10% 美股大盘、90% 已计模拟费用的主动组合 V0。只能改变已定义的市场资金权重。
分析时点 month 和之前的数据。收益和波动均为小数。marketReturn 是当月大盘收益，vol6 是最近 6 个月的年化波动，vol24 是此前 24 个月，currentDrawdown 是 V10 距 36 个月内净值高点的回撤，excess12 是近 12 个月相对现金的累计收益差。
prior 是已测试的候选。weight 是市场权重百分数，其余字段都是候选减基准的 36 个月结果差值。returnGap 是累计收益差，riskGap 是年化波动率差，drawdownGap 为正表示回撤减轻，costGap 是单边 20 bp 下累计收益差。筛选要求波动和最大回撤不恶化，10 bp 和 20 bp 的累计收益落后均不超 1 个百分点。
复核信号为大盘月收益 ≤ -8%、波动率比 ≥ 1.5、当前回撤 ≤ -1%、近一年未跑赢现金。信号只供复查。没有触发时也要进行月末定期复核，结合近半年与此前两年的波动差异、回撤和相对现金收益，评估维持 10% 与测试一个备选仓位的理由。不得单凭波动下降推断未来收益提高。证据不足或已有合适候选时维持当前权重。只使用所给月末指标与反馈，不补充外部新闻、实时行情或事后信息。
只返回一个 JSON 对象，严格包含 action、weight、reason、challenge 四个字段。
action 为字符串 hold 或 test，weight 为整数百分数。hold 表示停止搜索并保留 10，test 只能选尚未测试过的 0、5、15 或 20。
reason 给出一项有数字支持的判断，challenge 给出能推翻该判断的检验条件。两项均为中文字符串，各 100 字以内，勿使用 Markdown，勿引入外部仓位或交易权限。"""
SCHEMA = {
    'type':'object','additionalProperties':False,
    'properties':{'action':{'type':'string','enum':['hold','test']},
                  'weight':{'type':'integer','enum':[0,5,10,15,20]},
                  'reason':{'type':'string'},'challenge':{'type':'string'}},
    'required':['action','weight','reason','challenge']
}

ALLOCATION_MODE = 'allocation-v2'
SLEEVES = ('core', 'ibes', 'issuance', 'ipca')
PERCENTAGES = (0, 5, 10, 15, 20)
GAP_KEYS = ('returnGap', 'riskGap', 'drawdownGap', 'costGap')
ALLOCATION_GUIDE = """你是穿石实验室的量化研究复核助手。只提出一个供历史对照回测的假设，不替人决策，不给实盘交易指令。即使没有预警也做月末定期复核。证据有限，只使用截至检查月 month 的摘要，不引入外部行情、新闻或之后的数据，不把历史改善当成未来保证。
基准 V10 每月配置 10% 美股大盘、90% 主动组合 V0。marketReturn 是当月大盘收益，vol6 是近半年年化波动，vol24 是此前两年年化波动，currentDrawdown 是 V10 距近 36 个月净值高点的回撤，excess12 是近一年相对现金的累计收益差。
variants 依次从 V0 移除核心动量 core、盈利预期修正 ibes、净股权发行 issuance、OLS+IPCA6 ipca 中的一项，按逆波动率重分配，保持大盘 10%、额外现金 0%。各项为过去 36 个月候选减基准的差值，均为小数。returnGap 是单边 10 bp 的累计净收益差，riskGap 是年化波动率差，drawdownGap 为正表示最大回撤减轻，costGap 是单边 20 bp 的累计净收益差。不可将这些结果套用于其他配置。筛选标准固定，波动和最大回撤不恶化，两个成本下累计收益落后均不超 1 个百分点。
严格只返回 JSON 对象，包含 action、weight、cash、drop、policy、reason、challenge 七个字段。weight 是大盘占总资金的百分数，cash 是单独预留的额外现金百分数，两者都只能为整数 0、5、10、15、20。其余给所选 V0。drop 取 none 时 policy 必为 full。drop 取 core、ibes、issuance 或 ipca 时，policy 只能为 cash（删去的预算另留现金）或 iv（逆波动率重分配）。
证据不足时 action 为 hold，保持基准 weight 10、cash 0、drop none、policy full。action 为 test 时必须与基准不同，优先只调整一个变量。reason 用数字解释判断及证据局限，challenge 给出可推翻该判断的检验条件。均为简短中文，各 100 字以内，不使用 Markdown。"""
ALLOCATION_SCHEMA = {
    'type': 'object', 'additionalProperties': False,
    'properties': {
        'action': {'type': 'string', 'enum': ['hold', 'test']},
        'weight': {'type': 'integer', 'enum': list(PERCENTAGES)},
        'cash': {'type': 'integer', 'enum': list(PERCENTAGES)},
        'drop': {'type': 'string', 'enum': ['none', *SLEEVES]},
        'policy': {'type': 'string', 'enum': ['full', 'iv', 'cash']},
        'reason': {'type': 'string'}, 'challenge': {'type': 'string'},
    },
    'required': ['action', 'weight', 'cash', 'drop', 'policy', 'reason', 'challenge'],
}


def settings():
    # Setting a model is the local operator's explicit opt-in to the connector.
    model = os.environ.get('STONEFLOW_OPENAI_MODEL','').strip()
    enabled = bool(re.fullmatch(r'[a-zA-Z0-9._-]{1,96}',model) and
                   not model.startswith('sk-') and os.environ.get('OPENAI_API_KEY','').strip() and
                   os.environ['OPENAI_API_KEY'].strip() not in model)
    return {'enabled':enabled, 'model':model if enabled else ''}


def validate_packet(raw):
    keys={'month','marketReturn','vol6','vol24','currentDrawdown','excess12','prior'}
    errors='复核请求仅接受指定月份和有限的数值指标。'
    if not isinstance(raw,dict):
        raise ValueError(errors)
    allocation=raw.get('mode')==ALLOCATION_MODE
    if allocation:
        keys.update(('mode','variants'))
    if (set(raw)!=keys or not isinstance(raw['month'],str)
            or not re.fullmatch(r'(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])',raw['month'])):
        raise ValueError(errors)

    def numeric(k,v,lo,hi):
        if type(v) not in (float,int) or not lo<=v<=hi or not math.isfinite(v):
            raise ValueError(errors)
        return round(v,8)

    clean={'month':raw['month']}
    for k,lo,hi in [('marketReturn',-1,1),('vol6',0,6),('vol24',0,6),
                    ('currentDrawdown',-1,0),('excess12',-4096,4096)]:
        clean[k]=numeric(k,raw[k],lo,hi)
    prior=raw['prior']
    if not isinstance(prior,list) or len(prior)>2:
        raise ValueError('每项实验最多复核三个候选。')
    clean['prior']=[]

    def gaps(item):
        return {k:numeric(k,item[k],-1e11,1e11) for k in GAP_KEYS}

    if allocation:
        variants=raw['variants']
        if prior or not isinstance(variants,list) or len(variants)!=len(SLEEVES):
            raise ValueError(errors)
        clean.update(mode=ALLOCATION_MODE,variants=[])
        for drop,item in zip(SLEEVES,variants):
            if not isinstance(item,dict) or set(item)!={'drop',*GAP_KEYS} or item['drop']!=drop:
                raise ValueError(errors)
            clean['variants'].append({'drop':drop,**gaps(item)})
        return clean

    used=set()
    for item in prior:
        if not isinstance(item,dict) or set(item)!={'weight',*GAP_KEYS}:
            raise ValueError(errors)
        w=item['weight']
        if type(w) is not int or w not in WEIGHTS or w in used:
            raise ValueError(errors)
        used.add(w)
        clean['prior'].append({'weight':w,**gaps(item)})
    return clean


def validate_response(result,packet):
    message='模型未给出有效提案。可以按原规则继续验证。'
    if not isinstance(result,dict) or result.get('status')!='completed':
        raise ValueError(message)
    try:
        texts=[c['text'] for item in result['output'] if item['type']=='message'
               for c in item['content'] if c.get('type')=='output_text']
        if len(texts)!=1:
            raise ValueError(message)
        obj=json.loads(texts[0])
    except (KeyError,TypeError,ValueError,AttributeError):
        raise ValueError(message) from None
    return validate_decision(obj,packet)


def validate_decision(obj,packet):
    message='模型未给出有效提案。可以按原规则继续验证。'
    allocation=packet.get('mode')==ALLOCATION_MODE
    schema=ALLOCATION_SCHEMA if allocation else SCHEMA
    if not isinstance(obj,dict) or set(obj)!=set(schema['required']):
        raise ValueError(message)
    obj=obj.copy()
    for k in ['reason','challenge']:
        if not isinstance(obj[k],str) or not obj[k].strip():
            raise ValueError(message)
        if allocation:
            obj[k]=obj[k].strip()
        if len(obj[k])>450 or re.search(r'[\ud800-\udfff]',obj[k]):
            raise ValueError(message)
    weight=obj['weight']
    if allocation:
        if any(type(obj[k]) is not int or obj[k] not in PERCENTAGES for k in ('weight','cash')):
            raise ValueError(message)
        drop,policy=obj['drop'],obj['policy']
        if not ((drop=='none' and policy=='full') or
                (drop in SLEEVES and policy in ('cash','iv'))):
            raise ValueError(message)
        baseline=weight==10 and obj['cash']==0 and drop=='none'
        if obj['action']!=('hold' if baseline else 'test'):
            raise ValueError(message)
        return obj
    options=set(WEIGHTS)-{t['weight'] for t in packet['prior']}
    if type(weight) is not int or not ((obj['action']=='hold' and weight==10) or
                                      (obj['action']=='test' and weight in options)):
        raise ValueError('模型提出了重复或不受支持的仓位。请检查实验范围。')
    return obj


# Endpoints are server-owned. A page can submit only a provider label and
# validated numeric observations, never messages, HTTP headers or a base URL.
PROVIDERS = {
    'qwen': ('千问','qwen4-max','dashscope.aliyuncs.com','/compatible-mode/v1/chat/completions'),
    'deepseek': ('DeepSeek','deepseek-flash','api.deepseek.com','/chat/completions'),
    'openai': ('OpenAI',OPENAI_MODEL,'api.openai.com','/v1/responses'),
}


def build_request(provider, packet, model):
    summary=json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    allocation=packet.get('mode')==ALLOCATION_MODE
    guide=ALLOCATION_GUIDE if allocation else GUIDE
    schema=ALLOCATION_SCHEMA if allocation else SCHEMA
    if provider=='openai':
        body={'model':model,'store':False,'max_output_tokens':1600,'instructions':guide,
              'input':summary,
              'text':{'format':{'type':'json_schema','name':'strategy_review','schema':schema,'strict':True}}}
        if model==OPENAI_MODEL:
            body['reasoning']={'effort':OPENAI_EFFORT}
        return body
    if provider not in ('qwen','deepseek'):
        raise ValueError('未知的复核平台。')
    params={'model':model,'max_tokens':600,'stream':False,
            'messages':[{'role':'system','content':guide},
                        {'role':'user','content':summary}],
            'response_format':{'type':'json_object'}}
    if provider=='qwen':
        params['enable_thinking']=False
    else:
        params['thinking']={'type':'disabled'}
    return params


def chat_response(result,packet):
    try:
        choices=result['choices']
        if not isinstance(choices,list) or len(choices)!=1 or choices[0].get('finish_reason')!='stop':
            raise ValueError()
        obj=json.loads(choices[0]['message']['content'])
    except (KeyError, TypeError, ValueError, AttributeError, RecursionError):
        raise ValueError('模型回答不完整或格式错误，未写入提案。可改用手动提案。') from None
    return validate_decision(obj,packet)


def _local_proxy(host):
    """Respect a Mac's local HTTPS proxy and exceptions, never page input."""
    if sys.platform != 'darwin':
        return None
    # Only use an already configured on-device HTTP CONNECT listener. Do
    # not forward proxy credentials, read PAC scripts or change OS settings.
    proxies = getattr(urllib.request, 'getproxies_macosx_sysconf', urllib.request.getproxies)
    bypass = getattr(urllib.request, 'proxy_bypass_macosx_sysconf', urllib.request.proxy_bypass)
    try:
        url = proxies().get('https')
        if not url or bypass(host):
            return None
        address = urlsplit(url)
        if (address.scheme == 'http' and address.hostname in ('127.0.0.1', '::1', 'localhost')
                and address.port and address.username is None and address.password is None
                and address.path in ('', '/') and not address.query and not address.fragment):
            return address.hostname, address.port
    except (OSError, ValueError, UnicodeError):
        raise ValueError('无法读取 Mac 网络设置，请检查系统 HTTPS 代理。') from None
    return None


def _connection(host, timeout=32):
    proxy = _local_proxy(host)
    if not proxy:
        return http.client.HTTPSConnection(host, timeout=timeout)
    connection = http.client.HTTPSConnection(*proxy, timeout=timeout)
    # TLS (including certificate and host verification) terminates at the
    # fixed provider host. The CONNECT request carries no API authorization.
    connection.set_tunnel(host, 443)
    return connection


def request_once(provider,credential,packet,*,existing_model=None):
    """One bounded, non-streaming HTTPS request with no retries or redirects."""
    if provider not in PROVIDERS or (existing_model is not None and provider!='openai'):
        raise ValueError('不支持该模型。')
    if not isinstance(credential,str) or not re.fullmatch(r'[\x21-\x7e]{10,512}',credential):
        raise ValueError('此平台未配置有效的密钥。')
    _,model,host,path=PROVIDERS[provider]
    model=existing_model or model
    if not re.fullmatch(r'[a-zA-Z0-9._-]{1,96}',model) or model.startswith('sk-') or credential in model:
        raise ValueError('请检查模型标识。')
    packet=validate_packet(packet)
    body=build_request(provider,packet,model)
    encoded=json.dumps(body,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
    if len(encoded)>6000:
        raise ValueError('请求超过本次复核的大小限制。')
    connection=None
    sending=False
    try:
        connection=_connection(host)
        connection.connect()
        sending=True
        connection.request('POST',path,encoded,{'Content-Type':'application/json',
                                               'Authorization':'Bearer '+credential})
        response=connection.getresponse()
        if response.status!=200:
            note={400:'请核对模型的参数和开通情况。',401:'密钥或所属地域不匹配。',402:'余额或可用额度不足。',
                  403:'请检查账号地区、模型权限及密钥限制。',404:'模型未开通或不可用。',
                  429:'可能已达到预算、额度或速率限制。'}.get(response.status,'可改用其他提案方式。')
            raise ValueError('模型服务未接受请求（HTTP '+str(response.status)+'）。'+note+'本次不会自动重试。')
        try:
            raw=response.read(262145)
            if len(raw)>262144:
                raise ValueError()
            result=json.loads(raw)
        except (ValueError,UnicodeError,RecursionError):
            raise ValueError('模型返回格式异常，未写入提案。') from None
        decision=(validate_response if provider=='openai' else chat_response)(result,packet)
        if credential in decision['reason'] or credential in decision['challenge']:
            raise ValueError('回答未通过内容检查。')
        return {'proposal':decision,'model':model}
    except (OSError,http.client.HTTPException,UnicodeError) as err:
        if isinstance(err, ssl.SSLCertVerificationError):
            message='模型服务证书验证失败。'
        elif isinstance(err, socket.gaierror):
            message='无法解析模型服务域名，请检查网络。'
        elif isinstance(err, (socket.timeout, TimeoutError)):
            message='等待模型返回超时。' if sending else '连接模型服务超时，请检查 Mac 网络设置。'
        elif isinstance(err, ssl.SSLError):
            message='模型服务的安全连接中断。'
        elif isinstance(err, ConnectionRefusedError):
            message='连接被拒绝，请检查 Mac 网络设置及本机代理是否可用。'
        else:
            message='模型服务连接中断。' if sending else '未能建立模型连接，请检查 Mac 网络设置。'
        detail='本次可能已发送，请先核对平台用量。' if sending else '本次未发送复核内容。'
        raise ValueError(message+detail+'不会自动重试。') from None
    finally:
        if connection:
            connection.close()


def propose(payload):
    packet=validate_packet(payload)
    cfg=settings()
    if not cfg['enabled']:
        raise ValueError('本机尚未配置模型和密钥，请使用规则巡检或导入提案。')
    if not BUSY.acquire(blocking=False):
        raise RuntimeError('已有一次复核正在进行。')
    try:
        from review_presenter import approve_legacy
        approve_legacy(packet,cfg['model'])
        return request_once('openai',os.environ['OPENAI_API_KEY'].strip(),packet,existing_model=cfg['model'])
    finally:
        BUSY.release()
