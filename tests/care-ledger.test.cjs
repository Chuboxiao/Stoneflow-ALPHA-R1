'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {create,advance,verify,context}=require('../web/dist/r1-ledger.js');
const A=require('../web/dist/r1-allocation.js');
const data=require('../results/r1_review/review.json');
const params={...A.base,cash:5};
const make=(changes={})=>create(data,{id:'case-1',month:'2019-03',source:'手动输入',hypothesis:'多留 5% 现金以降低波动。',
  author:'甲',createdAt:'2026-01-01',params,...changes});
const move=(record,action,month,changes={})=>advance(record,{action,actor:action==='submit'?'甲':'乙',
  reason:action+'说明',at:'2026-01-02',month,...changes});

test('36 个月重算、基准拒绝、输入校验',()=>{
  const record=make();
  assert.deepEqual(record.result,A.run(data,'2019-03',params));
  assert.equal(record.result.n,36);
  assert.deepEqual(verify(data,JSON.parse(JSON.stringify(record))),record);
  for (const bad of [{params:A.base},{month:'2017-12'},{author:' '},{hypothesis:' '},{createdAt:'2026-02-31'},
                    {params:{...params,cash:2}},{source:' '},{sample:'false'},{id:'__proto__'}])
    assert.throws(()=>make(bad));
});

test('提交人、复核人、理由、月份和结案间隔',()=>{
  const draft=make();
  assert.equal(draft.result.passed,true);
  assert.throws(()=>move(draft,'submit','2019-03',{actor:'乙'}));
  assert.throws(()=>move(draft,'submit','2019-02'));
  assert.throws(()=>move(draft,'submit','2019-03',{reason:' '}));
  const pending=move(draft,'submit','2019-04');
  assert.deepEqual(draft.events,[]);
  assert.notEqual(pending.result,draft.result);
  for (const action of ['decline','approve']) {
    assert.throws(()=>move(pending,action,'2019-04',{actor:' 甲 '}));
    assert.throws(()=>move(pending,action,'2019-03'));
    assert.throws(()=>move(pending,action,'2019-04',{at:'2026-01-01'}));
  }
  const approved=move(pending,'approve','2019-08');
  assert.throws(()=>move(approved,'finish','2020-01'));
  const closed=move(approved,'finish','2020-02');
  assert.equal(closed.status,'closed');
  assert.deepEqual(verify(data,closed),closed);
  assert.throws(()=>move(closed,'finish','2020-03'));
  assert.deepEqual(A.base,{weight:10,cash:0,drop:'none',policy:'full'});
});

test('不通过不得批准，拒绝后不得改为批准',()=>{
  const pending=move(make({params:{...A.base,weight:5}}),'submit','2019-03');
  assert.equal(pending.result.passed,false);
  assert.throws(()=>move(pending,'approve','2019-04'));
  const declined=move(pending,'decline','2019-04');
  assert.equal(verify(data,declined).status,'declined');
  assert.throws(()=>move(declined,'approve','2019-04'));
});

test('导入重算可容忍微小舍入，但拒绝篡改结果、协议、事件和阶段',()=>{
  const clean=move(move(make(),'submit','2019-03'),'approve','2019-04');
  const rounded=structuredClone(clean);
  rounded.result.candidate.dd+=1e-12;
  assert.deepEqual(verify(data,rounded),clean);
  for(const change of [
    r=>r.status='draft',r=>r.commit='other',r=>r.protocol='other',r=>r.future={},
    r=>r.result.base.ret+=.01,r=>r.result.candidate.curve.pop(),r=>r.result.passed=false,
    r=>r.events.reverse(),r=>r.events[1].reason='',r=>r.events[1].month='2030-01',
    r=>r.events[1].actor=r.author,r=>r.events[0].action='approve',r=>r.events[0].unknown='value'
  ]) {
    const altered=structuredClone(clean);
    change(altered);
    assert.throws(()=>verify(data,altered));
  }
});

test('摘要排除当月及未来实验，隐藏未来决定，按匹配顺序限制三条',()=>{
  const earlier=move(move(make({sample:true}),'submit','2019-04'),'approve','2019-08',{reason:'未来意见'});
  const related=[earlier,make({id:'same',month:'2019-05',source:'当月信息'}),
    make({id:'later',month:'2019-07',source:'未来来源'}),
    ...[1,2,3].map(i=>make({id:'other'+i,source:'附加来源'+i}))].map(record=>({record,match:'相同参数'}));
  const summary=context(data,'2019-05',params,related);
  for (const part of ['2019-05',data.meta.commit,'V10','额外现金 5%','待复核','示例','手动记录','submit说明','附加来源2','事后回放'])
    assert.ok(summary.includes(part),part);
  assert.doesNotMatch(summary,/当月信息|未来来源|未来意见|附加来源3|已同意/);
  assert.match(context(data,'2019-08',params,related),/未来意见/);
});
