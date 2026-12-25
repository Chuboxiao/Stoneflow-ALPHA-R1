const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const calc = require('../web/dist/capacity-core.js');
const html = fs.readFileSync(path.resolve(__dirname, '../public/capacity.html'), 'utf8');
const payload = JSON.parse(html.match(/<script id="capacity-data" type="application\/json">([^<]+)<\/script>/)[1]);
const base = payload.legacy['main|B2'].points;

test('different budgets and costs change the decision, without mixing portfolios', () => {
  assert.equal(calc.assess(base,1e7,1,10).verdict, '通过初筛');
  assert.deepEqual(calc.assess(base,3e7,1,10).failed, ['夏普低于门槛']);
  assert.equal(calc.assess(base,1e8,1,10).failed.length, 2);
  assert.equal(calc.assess(payload.legacy['Y1|B2'].points,1e7,1,10).verdict, '未通过初筛');
  const v0 = payload.v0['20'];
  assert.equal(calc.assess(v0.points,1e8,1,10,v0).verdict, '证据不全');
  assert.ok(Math.abs(calc.assess(v0.points,1e8,1,10,v0).p.sharpe-1.49484000745) < 1e-9);
  assert.throws(()=>calc.assess(base,3.1e8,1,10),/外推/);
});
test('a missing cell, duplicate budget or invalid weight invalidates the entire import', () => {
  for (const line of ['2000,,12,6', '1000,1,12,6', '2000,NaN,12,1', '2000,1,12,101', '2000,=1+2,12,5']) {
    assert.throws(()=>calc.parseCurve(calc.header+'\n1000,1.2,10,5\n'+line));
  }
});
test('a team curve can fail for volume alone, and the first crossing is not a permanent cutoff', () => {
  const curve = calc.parseCurve(calc.header+'\n40000,1.1,20,15\n10000,1.3,10,5\n70000,1.2,25,7');
  const mid = calc.assess(curve, 20000, 1, 10);
  assert.equal(mid.p.exact, false);
  assert.equal(mid.p.high, 10);
  assert.equal(mid.verdict, '通过初筛');
  assert.equal(mid.bounds[1].aum, 20000);
  assert.equal(calc.assess(curve,40000,1,10).failed.length, 1);
  assert.equal(calc.assess(curve,70000,1,10).verdict,'通过初筛');
});
