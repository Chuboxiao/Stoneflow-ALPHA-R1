const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const A = require('../web/dist/r1-allocation.js');
const E = require('../web/dist/r1-engine.js');
const data = require('../results/r1_review/review.json');
const month = '2020-03';
const mixed = {weight:5,cash:15,drop:'ipca',policy:'cash'};
const near = (x,y) => assert.ok(Math.abs(x-y) < 1e-12, x+' vs '+y);
const pathOf = (account,bp,params) => data.plans.find(p => p.account===account &&
  p.bp===bp && p.policy===params.policy && p.drop===(params.drop==='none'?null:params.drop));

test('allocation API is available in the offline browser bundle', () => {
  const box = vm.createContext({});
  for (const file of ['r1-engine.js','r1-allocation.js']) {
    vm.runInContext(fs.readFileSync(require.resolve('../web/dist/'+file),'utf8'),box);
  }
  assert.equal(box.SFAllocation.run(data,month,mixed).n,36);
});

test('one-parameter trials agree with legacy outcomes and screening in both windows', () => {
  const rows = E.fromReview(data);
  for (const weight of [0,5,15,20]) {
    for (const [phase,fn] of [['history',E.trial],['future',E.followup]]) {
      const current = A.run(data, month, {...A.base,weight}, phase);
      const old = fn(rows, month, weight);
      for (const key of ['candidate','cost','base','baseCost','checks','passed','from','to','n']) {
        assert.deepEqual(current[key],old[key]);
      }
    }
  }
  const ref = A.run(data, month, A.base);
  assert.deepEqual(ref.base,ref.candidate);
  assert.deepEqual(ref.baseCost,ref.cost);
});

test('all nine V0 policies replicate the published V10 path under each fee rate', () => {
  const start = data.dates.indexOf(month)-36;
  const paths = data.plans.filter(p => p.account==='V0' && p.bp===10);
  assert.equal(paths.length,9);
  for (const path of paths) {
    const params = {...A.base,drop:path.drop || 'none',policy:path.policy};
    const out = A.run(data,month,params);
    for (const [bp,stats] of [[10,out.candidate],[20,out.cost]]) {
      const source = pathOf('V10',bp,params).returns.slice(start,start+36);
      source.forEach((v,i)=>near(stats.curve[i+1]/stats.curve[i]-1,v));
    }
  }
});

test('cash applies to the whole account, separate from the budget of a removed sleeve', () => {
  const out = A.run(data,month,mixed);
  const start = data.dates.indexOf(month)-36;
  for (const [bp,stats] of [[10,out.candidate],[20,out.cost]]) {
    const sleeve = pathOf('V0',bp,mixed).returns;
    assert.equal(stats.curve[0],1);
    assert.equal(stats.under[0],0);
    assert.equal(stats.curve.length,out.n+1);
    assert.equal(stats.under.length,out.n+1);
    let nav=1;
    for (let i=start;i<start+36;i++) {
      nav *= 1 + .8*sleeve[i] + .05*data.benchmarks.market.returns[i] + .15*data.benchmarks.cash.returns[i];
      near(stats.curve[i-start+1],nav);
    }
    near(stats.ret,nav-1);
  }
  assert.notEqual(out.candidate.ret,A.run(data,month,{...mixed,policy:'iv'}).candidate.ret);
  assert.notEqual(out.candidate.ret,out.cost.ret);
});

test('history and follow-up are disjoint and never read incomplete or misaligned months', () => {
  const history = A.run(data,month,mixed);
  const next = A.run(data,month,mixed,'future');
  assert.deepEqual([history.from,history.to,history.dates.length],['2017-04',month,36]);
  assert.deepEqual([next.from,next.to,next.dates.length],['2020-04','2020-09',6]);
  assert.equal(A.run(data,data.dates[35],mixed),null);
  assert.equal(A.run(data,data.dates[36],mixed).n,36);
  assert.equal(A.run(data,data.dates.at(-6),mixed,'future'),null);
  assert.equal(A.run(data,data.dates.at(-7),mixed,'future').n,6);
  assert.throws(()=>A.run(data,'2026-03',mixed));
  assert.throws(()=>A.run(data,month,mixed,'all'));
  const damaged = structuredClone(data);
  damaged.dates[data.dates.indexOf(month)-3]='2014-12';
  assert.throws(()=>A.run(damaged,month,mixed));
  const missing = structuredClone(data);
  missing.plans.splice(missing.plans.indexOf(missing.plans.find(p=>p.drop==='ipca'&&p.bp===20&&p.policy==='cash'&&p.account==='V0')),1);
  assert.throws(()=>A.run(missing,month,mixed));
});

test('AI sees four historical IV contrasts only; no later observation can affect the inputs', () => {
  const protectedData = structuredClone(data);
  const cutoff=data.dates.indexOf(month);
  for (const p of [...protectedData.plans,...Object.values(protectedData.benchmarks)]) {
    // Accessing any return from the next month would fail the test.
    Object.defineProperty(p.returns,cutoff,{get(){throw Error('lookahead');}});
    p.nav = p.sharpe = p.vol = p.mdd = null;
  }
  protectedData.oos=null;
  assert.deepEqual(A.run(protectedData,month,mixed),A.run(data,month,mixed));
  const packet = A.packet(protectedData,month);
  assert.deepEqual(packet,A.packet(data,month));
  const {mode,variants,...obs} = packet;
  assert.equal(mode,'allocation-v2');
  assert.deepEqual(obs,E.packet(E.inspect(E.fromReview(data),month),[]));
  assert.deepEqual(variants.map(v=>v.drop),['core','ibes','issuance','ipca']);
  for (const v of variants) {
    const t=A.run(data,month,{...A.base,drop:v.drop,policy:'iv'});
    const round=n=>Number(n.toFixed(8));
    assert.deepEqual(v,{drop:v.drop,returnGap:round(t.candidate.ret-t.base.ret),
      riskGap:round(t.candidate.vol-t.base.vol),drawdownGap:round(t.candidate.dd-t.base.dd),
      costGap:round(t.cost.ret-t.baseCost.ret)});
  }
  assert.throws(()=>A.packet(data,'2015-03'));
});

test('invalid AI actions, unsupported controls, extra fields and mismatched policies fail closed', () => {
  const text = {reason:' 检查风险 ',challenge:' 回撤加深 '};
  const valid = {action:'test',...mixed,...text};
  assert.deepEqual(A.validate(JSON.stringify(valid)),{...valid,reason:'检查风险',challenge:'回撤加深'});
  assert.deepEqual(A.check(valid),mixed);
  assert.equal(A.validate({...valid,...A.base,action:'hold'}).action,'hold');
  for(const delta of [{...A.base},{weight:1},{weight:'5'},{cash:50},{cash:-5},{policy:'full'},
      {drop:'none'},{drop:'unknown'},{drop:['ibes']},{policy:'unknown'},{action:'hold'},
      {action:'trade'},{reason:'  '},{challenge:'字'.repeat(451)},{secret:true}]) {
    assert.throws(()=>A.validate({...valid,...delta}));
  }
  for(const bad of [null, [], {}, 0, 'not JSON']) assert.throws(()=>A.validate(bad));
});
