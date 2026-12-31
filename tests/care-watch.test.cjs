const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const W = require('../web/dist/r1-watch.js');
const E = require('../web/dist/r1-engine.js');
const A = require('../web/dist/r1-allocation.js');
const data = require('../results/r1_review/review.json');
const date = '2020-03';

test('browser API loads offline with its two dependencies', () => {
  const box = vm.createContext({});
  for (const file of ['r1-engine.js','r1-allocation.js','r1-watch.js']) {
    vm.runInContext(fs.readFileSync(require.resolve('../web/dist/'+file),'utf8'),box);
  }
  assert.equal(box.SFWatch.scan(data,date).counts,3);
});

test('scan agrees with the existing V10 inspection and returns aligned month ends', () => {
  for (const month of [data.dates[36],date,data.dates.at(-1)]) {
    const {counts,months,nav,under,market,...obs} = W.scan(data,month);
    const ref = E.inspect(E.fromReview(data),month);
    const run = A.run(data,month,A.base);
    assert.deepEqual(obs,ref);
    assert.equal(counts,ref.triggers.filter(t=>t.hit).length);
    assert.deepEqual(months,run.dates);
    assert.deepEqual(nav,run.base.curve.slice(1));
    assert.deepEqual(under,run.base.under.slice(1));
    const i = data.dates.indexOf(month);
    assert.deepEqual(market,data.benchmarks.market.returns.slice(i-36,i));
    assert.equal(under.at(-1),ref.drawdown);
    assert.equal(market.at(-1),ref.last);
  }
});

test('timeline records a persistent warning once and resolves it only on disappearance', () => {
  const all = W.timeline(data,data.dates.at(-1));
  assert.deepEqual(all.map(a=>a.month),data.dates.slice(36));
  const byMonth = m=>all.find(t=>t.month===m);
  const march = byMonth(date);
  assert.equal(march.count,3);
  assert.deepEqual(march.opened,march.names);
  assert.deepEqual(byMonth('2020-04').resolved,['大盘月收益','V10 当前回撤']);
  assert.deepEqual(byMonth('2020-05'),{month:'2020-05',count:1,names:['波动放大倍数'],opened:[],resolved:[]});
  assert.deepEqual(byMonth('2020-09').resolved,['波动放大倍数']);
  assert.deepEqual(byMonth('2020-10').opened,['V10 当前回撤']);
  const custom = structuredClone(data);
  custom.benchmarks.market.returns[35] = -.12;
  const first = W.timeline(custom,data.dates[36]);
  assert.equal(first.length,1);
  assert.deepEqual(first[0].opened,first[0].names);
  assert.ok(first[0].count > 0);
  assert.deepEqual(first[0].resolved,[]);
});

test('no dates or returns after the cutoff are accessed, even during replay', () => {
  const guarded = structuredClone(data);
  const end = guarded.dates.indexOf(date);
  const fail = {get(){throw Error('lookahead');}};
  Object.defineProperty(guarded.dates,end+1,fail);
  for (const p of [...guarded.plans,...Object.values(guarded.benchmarks)]) {
    Object.defineProperty(p.returns,end,fail);
  }
  assert.deepEqual(W.scan(guarded,date),W.scan(data,date));
  const timeline = W.timeline(guarded,date);
  assert.deepEqual(timeline,W.timeline(data,data.dates.at(-1)).slice(0,timeline.length));
  assert.equal(timeline.at(-1).month,date);
});

test('incomplete months and corrupt data fail explicitly', () => {
  const gap = structuredClone(data), bad = structuredClone(data);
  gap.dates[42]=gap.dates[41];
  bad.benchmarks.market.returns[44]=null;
  for (const run of [W.scan,W.timeline]) {
    assert.throws(()=>run(data,data.dates[35]));
    assert.throws(()=>run(data,'2100-01'));
    assert.throws(()=>run(gap,date));
    assert.throws(()=>run(bad,date));
  }
});

const row = (month,changes,id=month,createdAt=month) =>
  ({month,id,createdAt,params:{...A.base,...changes}});
test('related prioritizes exact settings, then shared dimensions and date, limiting results to three', () => {
  const params = {...A.base,weight:5,cash:10};
  const rows = [
    row('2020-02',{weight:5}), row('2019-10',{cash:5,weight:15}),
    row('2019-11',{cash:15,weight:0}), row('2019-05',params),
    row('2020-01',{cash:10}), row('2019-12',{weight:42,cash:10}),
    {month:date,get params(){throw Error('same month');}},
    {month:'2020-04',get params(){throw Error('future');}}
  ];
  const result = W.related(Object.freeze(rows),date,params);
  assert.deepEqual(result.map(x=>x.record.id),['2019-05','2019-11','2019-10']);
  assert.equal(result[0].match,'相同参数');
  assert.match(result[1].match,/大盘比例、额外现金/);
  const tied = [row('2020-02',params,'a','2020-02-01'),row('2020-02',params,'b','2020-02-14')];
  assert.equal(W.related(tied,date,params)[0].record.id,'b');
});

test('base defaults and redistribution alone do not link unrelated trials', () => {
  const p = {...A.base,drop:'core',policy:'iv'};
  const unrelated = [row('2020-02',{drop:'ibes',policy:'iv'}),row('2019-10',{cash:5}),row('2019-05',{})];
  assert.deepEqual(W.related(unrelated,date,p),[]);
  assert.deepEqual(W.related(unrelated,date,{...A.base,weight:0}),[]);
  assert.deepEqual(W.related(unrelated,date,A.base),[{record:unrelated[2],match:'相同参数'}]);
  const earlier = row('2019-09',{drop:'core',policy:'cash'});
  const match = W.related([...unrelated,earlier],date,p);
  assert.equal(match.length,1);
  assert.match(match[0].match,/暂停核心动量/);
});
