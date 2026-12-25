"""Offline checks. No key, network, broker, or user files required."""
import json
import os
from unittest import TestCase
from unittest.mock import patch

import strategy_reviewer as reviewer


def packet():
    return dict(month="2020-03", marketReturn=-.13182376, vol6=.2427, vol24=.1514,
                currentDrawdown=-.01168, excess12=.0117, prior=[])


def previous(weight=5):
    return dict(weight=weight, returnGap=-.001, riskGap=-.002, drawdownGap=-.0009, costGap=-.002)


def response(**changes):
    candidate=dict(action='test', weight=5, reason='波动上升，评估降仓。', challenge='检查回撤。')
    candidate.update(changes)
    return dict(status="completed",output=[dict(type="message",content=[
        dict(type="output_text",text=json.dumps(candidate))])])


class ReviewerTests(TestCase):
    ENV = {"OPENAI_API_KEY":"TEST_ONLY_DO_NOT_SEND","STONEFLOW_OPENAI_MODEL":"test-model"}

    @patch.dict(os.environ, {}, clear=True)
    @patch("strategy_reviewer.http.client.HTTPSConnection")
    def test_disabled_by_default(self, constructor):
        for key,value in self.ENV.items():
            with patch.dict(os.environ, {key:value}):
                self.assertEqual(reviewer.settings(), {"enabled":False,"model":""})
                with self.assertRaises(ValueError):
                    reviewer.propose(packet())
        constructor.assert_not_called()

    def test_calm_month_does_not_require_an_alert_or_a_change(self):
        observation = dict(month="2025-11", marketReturn=.00247491, vol6=.05842986,
                           vol24=.14328882, currentDrawdown=0, excess12=.06592821, prior=[])
        self.assertEqual(reviewer.validate_packet(observation), observation)
        self.assertIn("月末定期复核",reviewer.GUIDE)
        for action, weight in (("test",15),("hold",10)):
            output = reviewer.validate_response(response(action=action,weight=weight), observation)
            self.assertEqual(output["weight"], weight)

    def test_whitelist_and_candidate_budget(self):
        self.assertEqual(reviewer.validate_packet(packet()), packet())
        for changed in (dict(month="2020-13"),dict(prior=[previous()]*2),dict(vol6=float("nan")),
                        dict(marketReturn=7),dict(excess12=False),dict(currentDrawdown=.1),
                        dict(prior=[previous(5),previous(15),previous(0)]),
                        dict(prior=[dict(previous(),note='do not send')]),
                        dict(note='private notes'),dict(future=[.2]),dict(prior=[previous(10)])):
            with self.subTest(keys=list(changed)),self.assertRaises(ValueError):
                reviewer.validate_packet(dict(packet(),**changed))

    def test_hold_and_response_fields(self):
        self.assertEqual(reviewer.validate_response(response(action='hold',weight=10),packet())['action'],'hold')
        for bad in (response(action='hold'),response(weight=10),response(weight=True),response(weight=2),
                    response(order='ABC'),response(reason=''),response(challenge='a'*451),
                    {"status":"incomplete"}, {"status":"completed","output":[]},None):
            with self.assertRaises(ValueError):
                reviewer.validate_response(bad,packet())
        with self.assertRaises(ValueError):
            reviewer.validate_response(response(),dict(packet(),prior=[previous()]))

    def test_independent_reviews_share_instructions_and_observations(self):
        for prior in ([],[previous(5),previous(15)]):
            with self.subTest(prior=prior):
                snapshot=reviewer.validate_packet(dict(packet(),prior=prior))
                qwen=reviewer.build_request('qwen',snapshot,reviewer.PROVIDERS['qwen'][1])
                openai=reviewer.build_request('openai',snapshot,reviewer.PROVIDERS['openai'][1])
                self.assertEqual(qwen['messages'],[
                    {'role':'system','content':openai['instructions']},
                    {'role':'user','content':openai['input']}])
                self.assertEqual(json.loads(openai['input']),snapshot)
                guide=openai['instructions']
                self.assertIn('json',guide.lower())
                for field in openai['text']['format']['schema']['required']:
                    self.assertIn(field,guide)
                self.assertNotRegex(guide,r'"(weight|action)"\s*:')

    @patch('strategy_reviewer._local_proxy',return_value=None)
    @patch.dict(os.environ, ENV, clear=True)
    @patch("strategy_reviewer.http.client.HTTPSConnection")
    @patch("review_presenter.approve_legacy")
    def test_mocked_request_has_only_the_approved_summary_and_no_tools(self, approval, constructor, proxy):
        connection=constructor.return_value
        reply=connection.getresponse.return_value
        reply.status=200
        reply.read.return_value=json.dumps(response()).encode()
        result=reviewer.propose(packet())
        approval.assert_called_once_with(packet(),"test-model")
        self.assertEqual(result["proposal"]["weight"],5)
        self.assertEqual(result["model"],"test-model")
        constructor.assert_called_once_with("api.openai.com",timeout=32)
        method,path,raw,headers=connection.request.call_args.args
        self.assertEqual((method,path),("POST","/v1/responses"))
        body=json.loads(raw)
        self.assertEqual(json.loads(body["input"]),packet())
        self.assertNotIn("tools",body)
        self.assertFalse(body["store"])
        self.assertTrue(body["text"]["format"]["strict"])
        self.assertNotIn(self.ENV["OPENAI_API_KEY"],json.dumps([body,result,reviewer.settings()]))
        self.assertEqual(headers["Authorization"],"Bearer "+self.ENV["OPENAI_API_KEY"])
        connection.close.assert_called_once()
        self.assertFalse(reviewer.BUSY.locked())

    @patch.dict(os.environ, ENV, clear=True)
    @patch("strategy_reviewer.http.client.HTTPSConnection")
    @patch("review_presenter.approve_legacy")
    def test_service_errors_do_not_expose_raw_messages(self, approval, constructor):
        connection=constructor.return_value
        reply=connection.getresponse.return_value
        reply.status=429
        with self.assertRaisesRegex(ValueError,'429'):
            reviewer.propose(packet())
        reply.read.assert_not_called()
        connection.request.side_effect=TimeoutError('internal test marker')
        with self.assertRaises(ValueError) as failure:
            reviewer.propose(packet())
        self.assertNotIn("internal test marker",str(failure.exception))
        self.assertFalse(reviewer.BUSY.locked())
        with reviewer.BUSY,self.assertRaises(RuntimeError):
            reviewer.propose(packet())
