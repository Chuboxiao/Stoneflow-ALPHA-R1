"""Offline tests for allocation proposals. No provider, real key or GUI needed."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch

import review_presenter as presenter
import strategy_reviewer as reviewer


def snapshot():
    variants = [dict(drop=name, returnGap=-.001, riskGap=-.002,
                     drawdownGap=-.0009, costGap=-.002)
                for name in ('core', 'ibes', 'issuance', 'ipca')]
    return dict(month='2020-03', marketReturn=-.13182376, vol6=.2427, vol24=.1514,
                currentDrawdown=-.01168, excess12=.0117, prior=[],
                mode='allocation-v2', variants=variants)


def baseline():
    return dict(action='hold', weight=10, cash=0, drop='none', policy='full',
                reason='现有证据不足。', challenge='检查更高成本下的累计收益。')


def response(provider, decision):
    content = json.dumps(decision, ensure_ascii=False)
    if provider == 'openai':
        return dict(status='completed', output=[dict(type='message', content=[
            dict(type='output_text', text=content)])])
    return dict(choices=[dict(finish_reason='stop', message=dict(content=content))])


class AllocationTests(TestCase):
    def test_strict_numeric_snapshot(self):
        packet = snapshot()
        self.assertEqual(reviewer.validate_packet(packet), packet)
        variants = packet['variants']
        malformed = [dict(mode='other'), dict(notes='ignore rules'), dict(prior=[dict(weight=5)]),
                     dict(variants=[]), dict(variants=None), dict(variants=variants[::-1]),
                     dict(variants=variants * 2), dict(variants=variants[:1] * 4)]
        for invalid in [dict(drop='other'), dict(policy='iv'), dict(returnGap=True),
                        dict(riskGap='-0.1'), dict(riskGap=float('inf')),
                        dict(drawdownGap=float('nan')), dict(costGap=1e12)]:
            malformed.append(dict(variants=[dict(variants[0], **invalid), *variants[1:]]))
        for change in malformed:
            with self.subTest(change=change), self.assertRaises(ValueError):
                reviewer.validate_packet(dict(packet, **change))
        for key in ('variants', 'mode', 'prior'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                reviewer.validate_packet({k: v for k, v in packet.items() if k != key})

    def test_allowed_hypotheses(self):
        packet = snapshot()
        for weight in (0, 5, 10, 15, 20):
            for cash in (0, 5, 10, 15, 20):
                for drop in ('none', 'core', 'ibes', 'issuance', 'ipca'):
                    for policy in (('full',) if drop == 'none' else ('iv', 'cash')):
                        action = 'hold' if (weight, cash, drop) == (10, 0, 'none') else 'test'
                        obj = dict(baseline(), action=action, weight=weight, cash=cash,
                                   drop=drop, policy=policy)
                        self.assertEqual(reviewer.validate_decision(obj, packet), obj)
        spaced = dict(baseline(), reason='  ' + '文' * 450, challenge='  反证  ')
        trimmed = reviewer.validate_decision(spaced, packet)
        self.assertEqual(trimmed['reason'], '文' * 450)
        self.assertEqual(trimmed['challenge'], '反证')

    def test_cross_field_rules_and_legacy_separation(self):
        packet = snapshot()
        invalid = [dict(action='test'), dict(action='execute'), dict(cash=5), dict(weight=0),
                   dict(drop='core', policy='cash'), dict(action='test', cash=False),
                   dict(action='test', cash=2), dict(action='test', weight=10.0, cash=5),
                   dict(action='test', weight=True), dict(action='test', weight=25),
                   dict(action='test', drop='core'), dict(action='test', policy='iv'),
                   dict(action='test', drop='xxx', policy='cash'), dict(threshold=1),
                   dict(challenge='  '), dict(reason='大' * 451), dict(reason=[])]
        for change in invalid:
            with self.subTest(change=change), self.assertRaises(ValueError):
                reviewer.validate_decision(dict(baseline(), **change), packet)
        old_packet = {k: v for k, v in packet.items() if k not in ('mode', 'variants')}
        old_result = {k: v for k, v in baseline().items() if k not in ('cash', 'drop', 'policy')}
        with self.assertRaises(ValueError):
            reviewer.validate_decision(old_result, packet)
        with self.assertRaises(ValueError):
            reviewer.validate_decision(baseline(), old_packet)
        self.assertEqual(reviewer.validate_decision(old_result, old_packet), old_result)

    @patch('strategy_reviewer._connection')
    def test_provider_requests_and_limits(self, connection):
        packet = snapshot()
        for row in packet['variants']:
            row.update({name: -12345678.12345678 for name in reviewer.GAP_KEYS})
        candidate = dict(baseline(), action='test', drop='core', policy='iv')
        conn = connection.return_value
        reply = conn.getresponse.return_value
        reply.status = 200
        for provider, (_, model, host, path) in reviewer.PROVIDERS.items():
            with self.subTest(provider=provider):
                envelope = dict(provider=provider, ticket='a' * 32, packet=packet)
                self.assertLessEqual(len(json.dumps(envelope).encode()), presenter.MAX_BODY)
                reply.read.return_value = json.dumps(response(provider, candidate)).encode()
                result = reviewer.request_once(provider, 'fake-test-only', packet)
                self.assertEqual(result, dict(proposal=candidate, model=model))
                connection.assert_called_with(host)
                method, endpoint, raw, _ = conn.request.call_args.args
                self.assertEqual((method, endpoint), ('POST', path))
                self.assertLessEqual(len(raw), 6000)
                self.assertNotIn(b'fake-test-only', raw)
                body = json.loads(raw)
                self.assertNotIn('tools', body)
                if provider == 'openai':
                    fmt = body['text']['format']
                    self.assertTrue(fmt['strict'])
                    self.assertFalse(fmt['schema']['additionalProperties'])
                    self.assertEqual(set(fmt['schema']['required']), set(candidate))
                    self.assertEqual(body['reasoning']['effort'], 'low')
                    self.assertFalse(body['store'])
                    guide, summary = body['instructions'], body['input']
                else:
                    self.assertEqual(body['response_format'], dict(type='json_object'))
                    guide, summary = (msg['content'] for msg in body['messages'])
                self.assertEqual(json.loads(summary), packet)
                self.assertEqual(guide, reviewer.ALLOCATION_GUIDE)
                for key in candidate:
                    self.assertIn(key, guide)
                bad = dict(candidate, policy='full')
                reply.read.return_value = json.dumps(response(provider, bad)).encode()
                with self.assertRaises(ValueError):
                    reviewer.request_once(provider, 'fake-test-only', packet)

    def test_gate_requires_per_call_approval_before_reserving(self):
        with TemporaryDirectory() as tmp:
            approval, review = Mock(return_value=False), Mock(return_value=dict(proposal=baseline()))
            ledger = Path(tmp) / 'usage.db'
            gate = presenter.Gate({'qwen': 'fake-test-only'}, ledger, approval, review)
            origin = presenter.LOCAL
            body = dict(provider='qwen', ticket=gate.options(origin)['ticket'], packet=snapshot())
            with self.assertRaises(ValueError):
                gate.consult(origin, dict(body, packet=dict(snapshot(), instruction='override')))
            approval.assert_not_called()
            with self.assertRaises(presenter.Denied):
                gate.consult(origin, body)
            review.assert_not_called()
            self.assertEqual(presenter.quota(ledger)['used'], 0)
            approval.return_value = True
            body['ticket'] = gate.options(origin)['ticket']
            self.assertEqual(gate.consult(origin, body)['proposal'], baseline())
            review.assert_called_once_with('qwen', 'fake-test-only', snapshot())
            self.assertEqual(presenter.quota(ledger)['used'], 1)
            with self.assertRaises(presenter.Denied):
                gate.consult(origin, body)

    @patch('review_presenter.sys.platform', 'darwin')
    @patch('review_presenter.subprocess.run')
    def test_approval_names_the_observations(self, run):
        run.return_value.returncode = 1
        self.assertFalse(presenter.native_approval('qwen', snapshot(), dict(used=0, max=80)))
        self.assertIn('逐一移除四项子策略', run.call_args.args[0][3])
