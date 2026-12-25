"""Offline-only presenter and provider regression tests. No operator interaction."""
from datetime import datetime
from email.message import Message
from io import BytesIO
import json
import os
import socket
import ssl
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import Mock, patch
from concurrent.futures import ThreadPoolExecutor

import review_presenter as presenter
import strategy_reviewer as adapter

SAMPLE={'month':'2020-03','marketReturn':-.1318,'vol6':.2427,'vol24':.1514,
        'currentDrawdown':-.0117,'excess12':.0117,'prior':[]}
DECISION={'action':'test','weight':5,'reason':'检验回撤','challenge':'检查双倍费率结果'}
KEY='DUMMY_TEST_INPUT_ONLY'
P=presenter.PUBLIC
L=presenter.LOCAL


class PlatformTests(TestCase):
    @patch('strategy_reviewer._local_proxy',return_value=None)
    @patch('strategy_reviewer.http.client.HTTPSConnection')
    def test_three_formats_match_endpoints_and_data(self,https,proxy):
        for provider,(name,model,host,path) in adapter.PROVIDERS.items():
            with self.subTest(provider=provider):
                https.reset_mock()
                conn=https.return_value
                resp=conn.getresponse.return_value
                resp.status=200
                encoded=json.dumps(DECISION)
                reply={'choices':[{'finish_reason':'stop','message':{'content':encoded}}]}
                if provider=='openai':
                    reply={'status':'completed','output':[{'type':'message','content':[
                        {'type':'output_text','text':encoded}]}]}
                resp.read.return_value=json.dumps(reply).encode()
                r=adapter.request_once(provider,KEY,SAMPLE)
                self.assertEqual(r,{'model':model,'proposal':DECISION})
                https.assert_called_once_with(host,timeout=32)
                conn.request.assert_called_once()
                method,url,data,headers=conn.request.call_args.args
                self.assertEqual((method,url,headers['Authorization']),('POST',path,'Bearer '+KEY))
                self.assertLessEqual(len(data),6000)
                body=json.loads(data)
                self.assertNotIn('tools',body)
                self.assertNotIn(KEY,repr((data,r)))
                self.assertEqual(body['model'],model)
                if provider=='openai':
                    self.assertEqual(model,'gpt-6.3-astra')
                    self.assertEqual((host,url),('api.openai.com','/v1/responses'))
                    self.assertEqual(body['reasoning'],{'effort':'low'})
                    self.assertTrue(body['text']['format']['strict'])
                    self.assertFalse(body['store'])
                    self.assertEqual(json.loads(body['input']),SAMPLE)
                    self.assertLessEqual(body['max_output_tokens'],1600)
                else:
                    self.assertNotIn('reasoning',body)
                    self.assertFalse(body['stream'])
                    self.assertLessEqual(body['max_tokens'],600)
                    self.assertEqual(json.loads(body['messages'][1]['content']),SAMPLE)
                    self.assertEqual(body['response_format']['type'],'json_object')
                    if provider=='qwen':
                        self.assertEqual(body['model'],'qwen4-max')
                        https.assert_called_once_with('dashscope.aliyuncs.com',timeout=32)
                        self.assertEqual(url,'/compatible-mode/v1/chat/completions')
                        self.assertIs(body['enable_thinking'],False)
                    else:self.assertEqual(body['thinking'],{'type':'disabled'})
                conn.close.assert_called_once()

    @patch('strategy_reviewer.sys.platform','darwin')
    @patch('strategy_reviewer.urllib.request.proxy_bypass_macosx_sysconf',create=True,return_value=False)
    @patch('strategy_reviewer.urllib.request.getproxies_macosx_sysconf',create=True)
    @patch('strategy_reviewer.http.client.HTTPSConnection')
    def test_system_proxy_only_tunnels_to_fixed_provider(self,https,settings,bypass):
        settings.return_value={'https':'http://127.0.0.1:1234'}
        conn=https.return_value
        conn.getresponse.return_value.status=401
        with self.assertRaisesRegex(ValueError,'401'):
            adapter.request_once('openai',KEY,SAMPLE)
        https.assert_called_once_with('127.0.0.1',1234,timeout=32)
        conn.set_tunnel.assert_called_once_with('api.openai.com',443)
        conn.connect.assert_called_once_with()
        conn.request.assert_called_once()
        self.assertNotIn(KEY,repr(conn.set_tunnel.call_args))
        bypass.return_value=True
        self.assertIsNone(adapter._local_proxy('api.openai.com'))
        bypass.return_value=False
        for url in ('http://example.invalid:1234','http://user:pass@localhost:1234',
                    'http://127.0.0.1:88/x','https://localhost:81',''):
            settings.return_value={'https':url}
            self.assertIsNone(adapter._local_proxy('api.openai.com'))

    @patch('strategy_reviewer._connection')
    def test_failures_distinguish_unsent_from_uncertain_delivery(self,make):
        conn=make.return_value
        for exc,reason in [(socket.timeout(KEY),'超时'),(socket.gaierror(KEY),'解析'),
                           (ssl.SSLCertVerificationError(KEY),'证书'),(ConnectionRefusedError(KEY),'拒绝')]:
            conn.connect.side_effect=exc
            with self.assertRaisesRegex(ValueError,reason) as failure:
                adapter.request_once('qwen',KEY,SAMPLE)
            self.assertIn('未发送',str(failure.exception))
            self.assertNotIn(KEY,str(failure.exception))
            conn.request.assert_not_called()
        conn.connect.side_effect=None
        conn.getresponse.side_effect=socket.timeout(KEY)
        with self.assertRaisesRegex(ValueError,'可能已发送') as failure:
            adapter.request_once('qwen',KEY,SAMPLE)
        conn.request.assert_called_once()
        self.assertNotIn(KEY,str(failure.exception))

    @patch('strategy_reviewer.http.client.HTTPSConnection')
    def test_no_forwarding_no_retry_no_error_body_echo(self,https):
        conn=https.return_value
        resp=conn.getresponse.return_value
        for code in (301,401,402,403,404,429,500):
            https.reset_mock()
            resp.status=code
            with self.assertRaisesRegex(ValueError,str(code)):
                adapter.request_once('qwen',KEY,SAMPLE)
            conn.request.assert_called_once()
            resp.read.assert_not_called()
        resp.status=200
        for msg in (KEY,{'action':'test','weight':10},dict(DECISION,reason=KEY),dict(DECISION,ticker='XYZ')):
            resp.read.return_value=json.dumps({'choices':[{'finish_reason':'stop','message':{
                'content':json.dumps(msg)}}]}).encode()
            with self.assertRaises(ValueError) as err:
                adapter.request_once('deepseek',KEY,SAMPLE)
            self.assertNotIn(KEY,str(err.exception))
        https.reset_mock()
        for pkt in (dict(SAMPLE,notes='private'),dict(SAMPLE,month='bad'),dict(SAMPLE,future=[0.1])):
            with self.assertRaises(ValueError):adapter.request_once('deepseek',KEY,pkt)
        with self.assertRaises(ValueError):adapter.request_once('other',KEY,SAMPLE)
        https.assert_not_called()

    @patch.dict(os.environ,{'OPENAI_API_KEY':KEY,'STONEFLOW_OPENAI_MODEL':KEY})
    def test_misconfigured_legacy_model_is_never_exposed(self):
        self.assertEqual(adapter.settings(),{'enabled':False,'model':''})

    @patch('strategy_reviewer.http.client.HTTPSConnection')
    @patch.dict(os.environ,{'OPENAI_API_KEY':KEY,'STONEFLOW_OPENAI_MODEL':'gpt-6.3-astra'})
    def test_legacy_path_cannot_bypass_confirmation(self,https):
        with TemporaryDirectory() as folder,patch.object(presenter,'LEDGER',Path(folder)/'usage.db'),\
             patch.object(presenter,'native_approval',return_value=False):
            with self.assertRaisesRegex(ValueError,'未授权'):adapter.propose(SAMPLE)
            https.assert_not_called()
            self.assertEqual(presenter.quota(presenter.LEDGER)['used'],0)

    @patch('review_presenter.sys.platform','darwin')
    @patch('review_presenter.subprocess.run')
    def test_native_default_cancel_or_timeout(self,run):
        for code,result,ok in [(0,'仅允许一次\n',True),(0,'cancel',False),(1,'仅允许一次',False),(0,'',False)]:
            run.return_value=SimpleNamespace(returncode=code,stdout=result)
            self.assertEqual(presenter.native_approval('qwen',SAMPLE,{'used':0,'max':80}),ok)
        command=run.call_args.args[0]
        self.assertEqual(command[0],'/usr/bin/osascript')
        self.assertIn('default button "拒绝"',command[2])
        self.assertIn('giving up after 60',command[2])
        self.assertIn('qwen4-max',command[3])
        self.assertNotIn(KEY,repr(run.call_args))
        presenter.native_approval('openai',SAMPLE,{'used':0,'max':80})
        self.assertIn('gpt-6.3-astra · 推理强度 low',run.call_args.args[0][3])
        run.side_effect=OSError()
        self.assertFalse(presenter.native_approval('openai',SAMPLE,{'used':0,'max':80}))

    @patch('review_presenter.sys.stderr.isatty',return_value=True)
    @patch('review_presenter.sys.stdin.isatty',return_value=True)
    def test_hidden_prompt_can_skip_and_reject_duplicate(self,*_):
        q='sk-'+'q'*23
        o='sk-proj-'+'o'*20
        with patch('review_presenter.getpass',side_effect=[o,q,q,'',o]),patch('builtins.print') as display:
            self.assertEqual(presenter.read_credentials(),{'qwen':q,'openai':o})
            self.assertNotIn(q,repr(display.mock_calls))
            self.assertNotIn(o,repr(display.mock_calls))


class GateTests(TestCase):
    def setUp(self):
        folder=TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.ledger=Path(folder.name)/'counts.sqlite3'
        self.approve=Mock(return_value=True)
        self.review=Mock(return_value={'proposal':DECISION})
        self.g=presenter.Gate({k:KEY+'_'+k for k in adapter.PROVIDERS},self.ledger,self.approve,self.review)
        self.addCleanup(self.g.close)

    def req(self,p='qwen',origin=P):
        result=self.g.options(origin)
        self.assertNotIn(KEY,json.dumps(result))
        return {'ticket':result['ticket'],'provider':p,'packet':SAMPLE}

    def test_approval_for_each_and_no_leaks(self):
        for i,p in enumerate(adapter.PROVIDERS,1):
            body=self.req(p)
            out=self.g.consult(P,body)
            self.assertEqual(out['usage']['used'],i)
            self.assertEqual(self.approve.call_count,i)
            self.review.assert_called_with(p,KEY+'_'+p,SAMPLE)
            self.assertNotIn(KEY,json.dumps(out))
            with self.assertRaises(presenter.Denied):self.g.consult(P,body)
            self.assertEqual(self.review.call_count,i)
        self.assertNotIn(KEY.encode(),self.ledger.read_bytes())
        self.assertNotIn(b'marketReturn',self.ledger.read_bytes())
        self.g.close()
        self.assertEqual(self.g.options(P)['providers'],[])

    def test_cancel_expiry_origin_and_busy(self):
        self.approve.return_value=False
        req=self.req()
        with self.assertRaisesRegex(presenter.Denied,'未授权'):self.g.consult(P,req)
        with self.assertRaisesRegex(presenter.Denied,'已使用'):self.g.consult(P,req)
        with self.assertRaises(presenter.Denied):self.g.consult(L,self.req())
        with patch('review_presenter.time.monotonic',return_value=0):request=self.req()
        with patch('review_presenter.time.monotonic',return_value=602),self.assertRaises(presenter.Denied):
            self.g.consult(P,request)
        with self.g._mutex,self.assertRaises(RuntimeError):self.g.consult(P,self.req())
        for body in (dict(self.req(),provider='stranger'),dict(self.req(),url='injected'),dict(self.req(),packet=dict(SAMPLE,holdings='x'))):
            with self.assertRaises(ValueError):self.g.consult(P,body)
        self.approve.assert_called_once()
        self.review.assert_not_called()
        self.assertEqual(presenter.quota(self.ledger)['used'],0)

    @patch('review_presenter.MONTHLY_REQUESTS',2)
    def test_budget_survives_restart_and_failed_calls(self):
        self.g.consult(P,self.req())
        self.review.side_effect=ValueError('timeout')
        with self.assertRaises(ValueError):self.g.consult(P,self.req('openai'))
        fresh=presenter.Gate({'deepseek':KEY},self.ledger,self.approve,self.review)
        with self.assertRaisesRegex(RuntimeError,'上限'):
            fresh.consult(P,{'provider':'deepseek','packet':SAMPLE,'ticket':fresh.options(P)['ticket']})
        self.assertEqual(self.approve.call_count,2)
        self.assertEqual(self.review.call_count,2)
        self.assertEqual(presenter.quota(self.ledger)['used'],2)
        self.assertEqual(presenter.quota(self.ledger,now=datetime(2099,1,1,tzinfo=presenter.TZ))['used'],0)

    def test_failed_review_reports_reservation_without_retry(self):
        self.review.side_effect=ValueError('连接超时')
        code,_,raw=self.request('POST',body=self.req('openai'))
        self.assertEqual(code,400)
        self.assertEqual(json.loads(raw),{'error':'连接超时','usage':presenter.quota(self.ledger)})
        self.assertEqual(json.loads(raw)['usage']['used'],1)
        self.assertNotIn(KEY.encode(),raw)
        self.review.assert_called_once()

    @patch('review_presenter.MONTHLY_REQUESTS',4)
    def test_atomic_reservation(self):
        def attempt(i):
            try:return presenter.quota(self.ledger,reserve=True)['used']
            except RuntimeError:return 0
        with ThreadPoolExecutor(max_workers=5) as pool:
            counts=list(pool.map(attempt,range(12)))
        self.assertEqual(sorted(n for n in counts if n),[1,2,3,4])

    def request(self,method='GET',origin=P,path=presenter.API,body=None,**fields):
        payload=json.dumps(body).encode()
        obj=object.__new__(presenter.make_handler(self.g,{'index.html':b'public','counts.sqlite3':b'private'}))
        obj.command=method
        obj.server=SimpleNamespace(server_port=presenter.PORT)
        obj.path=path
        normal={'Host':L.split('//')[1],'Origin':origin,'X-Stoneflow':'review-1',
                'Content-Type':'application/json','Content-Length':str(len(payload))}
        obj.headers=Message()
        for k,v in {**normal,**fields}.items():
            if v is not None:obj.headers[k]=v
        obj.rfile=BytesIO(payload)
        obj.wfile=BytesIO()
        obj.send_response=Mock()
        obj.send_header=Mock()
        obj.end_headers=Mock()
        getattr(obj,'do_'+method)()
        return (obj.send_response.call_args.args[0],
                dict(call.args for call in obj.send_header.call_args_list),obj.wfile.getvalue())

    def test_exact_origin_only_and_preflight(self):
        code,headers,data=self.request()
        self.assertEqual(code,200)
        self.assertEqual(headers['Access-Control-Allow-Origin'],P)
        self.assertNotIn('Access-Control-Allow-Credentials',headers)
        self.assertNotIn(KEY.encode(),data)
        self.assertEqual(headers['Cache-Control'],'no-store')
        self.assertEqual(self.request(origin=None,**{'Sec-Fetch-Site':'same-origin'})[0],200)
        args={'Access-Control-Request-Method':'POST','Access-Control-Request-Private-Network':'true'}
        code,headers,_=self.request('OPTIONS',**args)
        self.assertEqual(code,204)
        self.assertEqual(headers['Access-Control-Allow-Private-Network'],'true')
        for origin in [None,'null',P+'.other','http://example.org',L.replace('8766','8765')]:
            for method in ('GET','OPTIONS','POST'):
                code,headers,_=self.request(method,origin=origin,**args)
                self.assertEqual(code,403)
                self.assertNotIn('Access-Control-Allow-Origin',headers)
        self.assertEqual(self.request(Host='localhost:8766')[0],403)
        self.assertEqual(self.request(**{'X-Stoneflow':None})[0],403)
        self.approve.assert_not_called()
        self.review.assert_not_called()

    def test_post_once_and_isolated_files(self):
        body=self.req()
        for fields,expected in [({'Content-Type':'text/plain'},415),
                                ({'Content-Length':'4097'},413),({'Content-Length':'oops'},400),
                                ({'Transfer-Encoding':'chunked'},413),({'X-Stoneflow':None},403),
                                ({'Host':'not-local.test:8766'},403)]:
            code,_,data=self.request('POST',body=body,**fields)
            self.assertEqual(code,expected)
            self.assertNotIn(KEY.encode(),data)
        self.approve.assert_not_called()
        self.assertEqual(self.request('POST',body=body)[0],200)
        self.assertEqual(self.request('POST',body=body)[0],403)
        self.review.assert_called_once()
        for path in ('/.env','/.env.local','/local_notes/counts.sqlite3','/counts.sqlite3',
                     '/../counts.sqlite3','/.git/config','/strategy_reviewer.py','/review_presenter.py'):
            self.assertEqual(self.request(path=path)[0],404)
        self.assertEqual(self.request(path='/')[2],b'public')

    def test_private_errors_stay_on_the_device(self):
        self.review.side_effect=PermissionError('private file path')
        code,_,data=self.request('POST',body=self.req())
        self.assertEqual(code,503)
        self.assertNotIn(b'private',data)
