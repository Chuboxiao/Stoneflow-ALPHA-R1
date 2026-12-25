const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../web/dist/r1-engine.js');
const data = require('../results/r1_review/review.json');
const rows = E.fromReview(data);
const date = '2020-03';
const through = rows.findIndex(r=>r[0]===date);
const proposal = {action:'test', weight:5, reason:'复核风险', challenge:'检查最大回撤'};
const near = (a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance, a+' vs '+b);

test('reconstruction agrees with the published V10 book, both fee schedules and all 130 months',()=>{
  assert.equal(rows.length,130);
  assert.equal(rows[0][0],'2015-02');
  for(const bp of [10,20]){
    const source=data.plans.find(p=>p.account==='V10'&&p.bp===bp&&!p.drop);
    const r=E.metrics(rows,10,bp);
    r.curve.forEach((value,i)=>near(value,source.nav[i]));
    for(const k of ['vol','sharpe','cagr'])near(r[k],source[k]);
    near(r.dd,source.mdd);near(r.ret,source.total);
  }
});

test('observation, proposal, prior feedback and selection are invariant to changes after the cutoff',()=>{
  const changed=rows.map((r,i)=>i<=through?r:[r[0],.04,-.02,.4,.01]);
  const context=input=>{
    const a=E.inspect(input,date),trial=E.trial(input,date,5);
    return [a,trial,E.packet(a,[trial]),E.heuristic(a,[trial]),E.evidence(input,date,false),E.walk(input,date)];
  };
  assert.deepEqual(context(rows),context(changed));
  assert.deepEqual(context(rows),context(rows.slice(0,through+1)));
  assert.notEqual(E.followup(rows,date,5).candidate.ret,E.followup(changed,date,5).candidate.ret);
  const packet=E.packet(E.inspect(rows,date),[]);
  assert.deepEqual(Object.keys(packet).sort(),['month','vol6','vol24','excess12','marketReturn','currentDrawdown','prior'].sort());
  assert.equal(JSON.stringify(packet).includes('2020-04'),false);
});

test('March 2020 triggers review and fails despite a higher Sharpe ratio',()=>{
  const a=E.inspect(rows,date), t=E.trial(rows,date,5), f=E.followup(rows,date,5);
  assert.equal(a.triggers.filter(x=>x.hit).length,3);
  assert.equal(a.start,'2017-04');
  assert.equal(E.heuristic(E.inspect(rows,'2019-12'),[]).action,'hold');
  assert.equal(E.heuristic(a,[]).weight,5);
  assert.equal(E.heuristic(a,[t]).weight,0);
  assert.equal(t.n,36);assert.equal(t.passed,false);
  assert.deepEqual(t.checks.map(c=>c[1]),[false,true,true,true]);
  assert.equal(t.base.sharpe.toFixed(2),'1.39');assert.equal(t.candidate.sharpe.toFixed(2),'1.50');
  assert.equal((100*t.base.dd).toFixed(2),'-1.17');assert.equal((100*t.candidate.dd).toFixed(2),'-1.26');
  assert.deepEqual([f.from,f.to,f.n],['2020-04','2020-09',6]);
  assert.equal(E.followup(rows.slice(0,through+6),date,5),null);
  assert.throws(()=>E.trial(rows,'2015-02',5));assert.throws(()=>E.trial(rows,date,10));
});

test('CSV intake rejects gaps, invalid returns and executable content, zero volatility stays undefined',()=>{
  const csv=E.sample(rows);assert.deepEqual(E.parse('\uFEFF'+csv),rows);
  for(const bad of [csv.replace('2015-03','2015-05'), csv.replace('2015-03','2015-02'),csv.replace('market','marketX'),E.sample(rows.slice(0,35)),
                    ...['=1+3','', '-1', '12', 'Infinity','0.2%'].map(x=>csv.replace(/2015-02,[^,]+/,'2015-02,'+x))]){
    assert.throws(()=>E.parse(bad));
  }
  const flat=rows.map(([date])=>[date,0,0,0,0]);
  assert.equal(E.inspect(flat,date).ratio,null);assert.equal(E.metrics(flat,10).sharpe,null);
  assert.equal(E.metrics([['x',-.1,-.1,0,0],['y',.05,.05,0,0]],0).dd.toFixed(3),'-0.100');
});

test('model output cannot introduce new parameters, duplicate candidates or exceed search budget',()=>{
  assert.deepEqual(E.proposal(JSON.stringify(proposal)),proposal);
  for(const changes of [{action:'hold'},{weight:10},{weight:'5'},{weight:4},{action:'trade'},{reason:''},{challenge:'a'.repeat(451)},{signal:'unused'}]){
    assert.throws(()=>E.proposal({...proposal,...changes}));
  }
  assert.throws(()=>E.proposal(proposal,[{w:5}]));
  assert.throws(()=>E.proposal(proposal,[{w:0},{w:15},{w:20}]));
  assert.equal(E.proposal({...proposal,action:'hold',weight:10}).action,'hold');
});

test('frozen records are restored by recomputation and can mature as new months arrive',()=>{
  const original=rows.slice(0,through+1);
  const study={method:E.protocol,productionChanged:false,evidence:E.evidence(original,date,false),
    observedThrough:date,attempts:[{proposal,screen:{ret:99}}],frozen:{action:'freeze',trial:1},review:null};
  const open=E.resume(original,{...study,frozen:null}), reopened=E.resume(rows,study);
  assert.equal(open.locked,false);assert.equal(reopened.locked,true);
  assert.equal(reopened.fixed,0);assert.equal(reopened.trials[0].source,'导入记录');
  assert.deepEqual(reopened.trials[0].result,E.trial(rows,date,5));
  const revised=structuredClone(rows);revised[through-25][1]+=.01;
  assert.throws(()=>E.resume(revised,study),/不一致/);
  assert.throws(()=>E.resume(rows,{...study,attempts:[{proposal},{proposal}]}));
  assert.throws(()=>E.resume(rows,{...study,frozen:{action:'freeze',trial:2}}));
  const done={...study,evidence:E.evidence(rows,date,true),review:{ret:99}};
  assert.equal(E.resume(rows,done).locked,true);
  assert.throws(()=>E.resume(original,done));
  const hold={...study,attempts:[],frozen:{action:'hold',proposal:{...proposal,action:'hold',weight:10}}};
  assert.equal(E.resume(rows,hold).hold.action,'hold');
});

const hold={...proposal,action:'hold',weight:10,reason:'证据不足'};
const alternative={...proposal,weight:15,reason:'检验市场敞口'};
function opinions(qwen=proposal,openai=alternative){
  return {qwen:{origin:'live',proposal:{...qwen}},openai:{origin:'manual',proposal:{...openai}}};
}
function pairRecord(answers){
  const pair=E.pairReview(rows,date,answers);
  return {method:E.protocol,productionChanged:false,observedThrough:date,
    evidence:E.evidence(rows,date,false),comparison:{answers:pair.answers},
    attempts:pair.trials.map(t=>({proposal:{...t.idea},screen:{ret:99}})),frozen:null,review:null};
}

test('agreement keeps both opinions but screens a shared candidate just once',()=>{
  const answers=opinions(proposal,{...proposal,reason:'复核波动',challenge:'检验成本'});
  const pair=E.pairReview(rows,date,answers);
  assert.deepEqual(pair.answers,answers);
  assert.deepEqual(pair.trials.map(t=>[t.w,t.ids]),[[5,['qwen','openai']]]);
  assert.deepEqual(pair.trials[0].result,E.trial(rows,date,5));
  const reopened=E.resume(rows,pairRecord(answers));
  assert.equal(reopened.trials.length,1);
  assert.equal(reopened.comparison.openai.proposal.reason,'复核波动');
});

test('only distinct non-baseline opinions generate trials, without reading future months',()=>{
  const answers=opinions(),pair=E.pairReview(rows,date,answers);
  assert.deepEqual(pair.trials.map(t=>[t.w,t.ids]),[[5,['qwen']],[15,['openai']]]);
  const cutoff=rows.slice(0,through+1);
  const changed=rows.map((r,i)=>i<=through?r:[r[0],-.5,-.4,.8,0]);
  assert.deepEqual(E.pairReview(cutoff,date,answers),pair);
  assert.deepEqual(E.pairReview(changed,date,answers),pair);
  for(const t of pair.trials){
    assert.deepEqual(t.result,E.trial(cutoff,date,t.w));
    assert.notEqual(E.followup(rows,date,t.w).candidate.ret,E.followup(changed,date,t.w).candidate.ret);
  }
  for(const [mixed,id,w] of [[opinions(hold,alternative),'openai',15],[opinions(proposal,hold),'qwen',5]]){
    assert.deepEqual(E.pairReview(rows,date,mixed).trials.map(t=>[t.w,t.ids]),[[w,[id]]]);
  }
});

test('two hold opinions preserve the baseline without fabricating a trial or a future return',()=>{
  const study=pairRecord(opinions(hold,hold));
  assert.deepEqual(study.attempts,[]);
  const open=E.resume(rows,study);
  assert.equal(open.locked,false);
  assert.deepEqual(open.trials,[]);
  const closed=E.resume(rows,{...study,frozen:{action:'hold',proposal:hold}});
  assert.equal(closed.locked,true);
  assert.equal(closed.fixed,-1);
  assert.deepEqual(closed.hold,hold);
  assert.throws(()=>E.resume(rows,{...study,frozen:{action:'freeze',trial:1}}));
});

test('pair archives replay the original screen and restore the selected frozen trial',()=>{
  const study=pairRecord(opinions()),open=E.resume(rows,study);
  assert.equal(open.locked,false);
  assert.equal(open.fixed,-1);
  for(const id of ['qwen','openai'])assert.equal(open.comparison[id].origin,'archive');
  assert.deepEqual(open.trials.map(t=>t.result),[5,15].map(w=>E.trial(rows,date,w)));
  const frozen={...study,frozen:{action:'freeze',trial:2}};
  const pending=E.resume(rows.slice(0,through+1),frozen);
  assert.equal(pending.locked,true);
  assert.equal(pending.trials[pending.fixed].w,15);
  const done={...frozen,evidence:E.evidence(rows,date,true),review:{ret:99}};
  assert.deepEqual(E.resume(rows,done),pending);
  assert.throws(()=>E.resume(rows,{...done,frozen:null}));
  const altered=structuredClone(rows);altered[through+1][3]=-.85;
  assert.deepEqual(E.resume(altered,study),open);
  assert.throws(()=>E.resume(altered,done),/不一致/);
});

test('pair archives reject incomplete opinions, invalid sources and inconsistent trial records',()=>{
  const study=pairRecord(opinions());
  for(const edit of [
    r=>delete r.comparison.answers.openai,
    r=>r.comparison.answers.qwen.origin='unverified',
    r=>r.comparison.answers.openai.proposal.weight=3,
    r=>r.comparison.answers.qwen.proposal.reason='另一条理由',
    r=>r.attempts[1].proposal.weight=20,
    r=>r.attempts.reverse(),
    r=>r.attempts.pop()
  ]){
    const changed=structuredClone(study);edit(changed);
    assert.throws(()=>E.resume(rows,changed));
  }
});

test('walk-forward policies are fixed at month-end, before observing the next return',()=>{
  const w=E.walk(rows,'2025-11');
  assert.equal(w.n,94);
  assert.deepEqual(w.policies.map(p=>p.months),[0,26,0]);
  assert.equal(w.history.filter(t=>t.direct===5&&t.realized[1]>t.realized[0]).length,7);
  assert.equal(w.from,'2018-02');
  assert.equal(E.walk(rows,rows[35][0]),null);
  for(const [i,step] of w.history.entries()){
    const start=rows[i+35][0],next=rows[i+36];
    const inspection=E.inspect(rows,start);
    assert.equal(step.month,start);assert.equal(step.next,next[0]);
    assert.equal(step.direct,inspection.triggered?5:10);
    assert.equal(step.screened,inspection.triggered&&E.trial(rows,start,5).passed?5:10);
    near(step.realized[1],next[1]*(1-step.direct/100)+next[3]*step.direct/100);
  }
  const replacement=structuredClone(rows);replacement[through+1][3]=-.85;
  const step=input=>E.walk(input,'2020-04').history.at(-1);
  const a=step(rows),b=step(replacement);
  assert.deepEqual([a.direct,a.screened,a.failed],[b.direct,b.screened,b.failed]);
  assert.notEqual(a.realized[0],b.realized[0]);
  const good=rows.map(([month],i)=>[month,.01,.009,i%2?-.12:.12,0]);
  assert.ok(E.walk(good,good.at(-1)[0]).policies[2].months>0);
});


test('last full month allows a researcher trial even with no warning',()=>{
  const d=rows.at(-1)[0],a=E.inspect(rows,d), t=E.trial(rows,d,15);
  assert.equal(d,'2025-11');assert.equal(a.start,'2022-12');
  assert.equal(a.triggered,false);assert.equal(a.triggers.length,4);
  assert.equal(E.heuristic(a,[]).action,'hold');
  assert.equal((a.fast*100).toFixed(2),'5.84');
  assert.equal((a.slow*100).toFixed(2),'14.33');
  assert.equal((t.candidate.ret*100).toFixed(2),'35.66');
  assert.equal((t.base.ret*100).toFixed(2),'33.39');
  assert.deepEqual(t.checks.map(c=>c[1]),[false,false,true,true]);
  assert.equal(t.passed,false);assert.equal(E.followup(rows,d,15),null);
  assert.equal(JSON.stringify(E.packet(a,[t])).includes('2026'),false);
  assert.match(E.guide,/月末定期复核/);
});

test('a separate 10 bp replay cannot satisfy the two-fee followup',()=>{
  const current=E.recentReplay(data,15);
  assert.deepEqual([current.from,current.to,current.n],['2026-01','2026-09',9]);
  near(current.base.ret,data.oos.plans.find(p=>p.account==='V10'&&p.bp===10).total);
  assert.equal((current.candidate.ret*100).toFixed(2),'6.59');
  assert(!('passed' in current));assert(!('cost' in current));
  assert.equal(E.recentReplay(data,10),null);
  const changed=structuredClone(data);
  changed.oos.plans.find(p=>p.account==='V10'&&p.bp===10).returns[0]+=.01;
  assert.equal(E.recentReplay(changed,15),null);
  assert.deepEqual(E.fromReview(changed),rows);
});

