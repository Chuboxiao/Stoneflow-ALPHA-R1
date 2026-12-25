/* R1 portfolio-layer research. No security selection, live orders, or market
   fetch. A diagnosis can see only the specified 36 months and earlier trials. */
(function(host){
  'use strict';
  const weights=[0,5,15,20], round=v=>v==null?null:Number(v.toFixed(8));
  const sum=a=>a.reduce((n,v)=>n+v,0);
  const mean=a=>sum(a)/a.length;
  const sd=a=>{if(a.length<2)return 0;const m=mean(a);return Math.sqrt(sum(a.map(v=>(v-m)**2))/(a.length-1));};
  const vol=a=>sd(a)*Math.sqrt(12);
  const wealth=a=>a.reduce((w,v)=>w*(1+v),1);
  const columns=['month','v0_10bp','v0_20bp','market','rf'];
  const offset=month=>Number(month.slice(0,4))*12+Number(month.slice(5));
  function parse(text){
    if(typeof text!=='string'||text.length>200000)throw Error('请使用 200 KB 以内的月度 CSV。');
    const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    if(lines.shift().trim()!==columns.join(','))throw Error('表头应为 '+columns.join(',')+'，请下载示例核对。');
    if(lines.length<36||lines.length>600)throw Error('请提供连续 36 至 600 个月。另加六个月数据才能完成一次冻结回看。');
    let previous;
    return lines.map((line,i)=>{
      const values=line.split(',').map(s=>s.trim()),month=values.shift();
      if(!/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(month))throw Error('第 '+(i+2)+' 行需要 YYYY-MM 格式的月份。');
      if(previous&&offset(month)!==offset(previous)+1)throw Error('月份需要连续且升序。请核对 '+previous+' 和 '+month+'。');
      if(values.length!==4||values.some(s=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(s)||!Number.isFinite(+s)||+s<=-1||+s>1))throw Error(month+' 需要四项有效收益率，请用小数，如 1% 填 0.01。');
      previous=month;return [month,...values.map(Number)];
    });
  }
  function fromReview(data){
    const get=bp=>data.plans.find(p=>p.account==='V0'&&!p.drop&&p.bp===bp).returns;
    const a=get(10),b=get(20);
    return data.dates.slice(1).map((d,i)=>[d,a[i],b[i],data.benchmarks.market.returns[i],data.benchmarks.cash.returns[i]]);
  }
  function sample(rows){return [columns,...rows].map(a=>a.join(',')).join('\r\n');}
  function blend(row,w,fees=10){return (1-w/100)*row[fees===20?2:1]+w/100*row[3];}
  function metrics(rows,w,fees=10){
    if(!rows.length)throw Error('区间内没有完整月份。');
    const returns=rows.map((r,i)=>blend(r,Array.isArray(w)?w[i]:w,fees)),excess=returns.map((v,i)=>v-rows[i][4]);
    let high=1,nav=1,dd=0,drawdown=0;
    const curve=[1],under=[0];
    returns.forEach(v=>{nav*=1+v;high=Math.max(high,nav);drawdown=nav/high-1;
      dd=Math.min(dd,drawdown);curve.push(nav);under.push(drawdown);});
    return {ret:nav-1,cagr:nav**(12/rows.length)-1,vol:vol(returns),dd,drawdown,
      sharpe:sd(excess)>1e-10?mean(excess)/sd(excess)*Math.sqrt(12):null,curve,under,
      win:returns.filter(v=>v>0).length};
  }
  function inspect(rows,date){
    const end=rows.findIndex(r=>r[0]===date);
    if(end<35)throw Error('检查点之前至少需要 36 个完整月（含当月）。');
    const past=rows.slice(end-35,end+1),market=past.map(r=>r[3]);
    const fast=vol(market.slice(-6)),slow=vol(market.slice(-30,-6));
    const ref=metrics(past,10),last=market.at(-1),ratio=slow>1e-10?fast/slow:null;
    const excess=wealth(past.slice(-12).map(r=>blend(r,10)))-wealth(past.slice(-12).map(r=>r[4]));
    const triggers=[
      {name:'大盘月收益',value:last,hit:last<=-.08,rule:'月收益 ≤ −8%'},
      {name:'波动放大倍数',value:ratio,hit:ratio!==null&&ratio>=1.5,rule:'近 6 月 / 前 24 月 ≥ 1.5 倍'},
      {name:'V10 当前回撤',value:ref.drawdown,hit:ref.drawdown<=-.01,rule:'距 36 月内高点 ≤ −1%'},
      {name:'近一年相对现金',value:excess,hit:excess<=0,rule:'累计收益差 ≤ 0'}
    ];
    return {date,start:past[0][0],fast,slow,ratio,last,drawdown:ref.drawdown,excess,
      triggered:triggers.some(t=>t.hit),triggers,ref};
  }
  function compare(slice,w){
    if(!weights.includes(w))throw Error('市场仓位只能选 0、5、15、20，基准为 10。');
    const base=metrics(slice,10),candidate=metrics(slice,w),cost=metrics(slice,w,20),baseCost=metrics(slice,10,20);
    const checks=[
      ['最大回撤不加深',Math.abs(candidate.dd)<=Math.abs(base.dd)+1e-10],
      ['年化波动不增加',candidate.vol<=base.vol+1e-10],
      ['累计收益落后不超 1 个百分点',candidate.ret-base.ret>=-.01-1e-10],
      ['20 bp 下累计收益落后不超 1 个百分点',cost.ret-baseCost.ret>=-.01-1e-10]
    ];
    return {w,base,candidate,cost,baseCost,checks,passed:checks.every(t=>t[1]),from:slice[0][0],to:slice.at(-1)[0],n:slice.length};
  }
  function trial(rows,date,w){
    const i=rows.findIndex(r=>r[0]===date);
    if(i<35)throw Error('实验起点缺少完整的筛选历史。');
    return compare(rows.slice(i-35,i+1),w);
  }
  // The later release contains only the 10 bp path. Keep that short replay
  // separate from trial(), followup(), the AI packet and pass/fail checks.
  function recentReplay(data,w){
    const o=data.oos;
    if(!o?.provisional||!weights.includes(w))return null;
    const read=account=>o.plans.find(p=>p.account===account&&p.bp===10&&!p.drop)?.returns;
    const a=read('V0'),b=read('V10'),m=o.benchmarks.market.returns,c=o.benchmarks.cash.returns;
    const dates=o.dates.slice(1);
    if(!dates.length||![a,b,m,c].every(s=>s?.length===dates.length&&s.every(Number.isFinite)))return null;
    const rows=dates.map((month,i)=>[month,a[i],null,m[i],c[i]]);
    if(!rows.every((r,i)=>Math.abs(b[i]-blend(r,10))<1e-7))return null;
    return {from:dates[0],to:dates.at(-1),n:rows.length,w,
      base:metrics(rows,10),candidate:metrics(rows,w)};
  }
  function followup(rows,date,w){
    const i=rows.findIndex(r=>r[0]===date);
    if(i<35)throw Error('无法识别该次实验的观察日期。');
    if(i+6>=rows.length)return null;
    return compare(rows.slice(i+1,i+7),w);
  }
  // Each decision uses only the previous 36 closed months. These three fixed
  // policies are counterfactuals; no retrospective choice of model or size.
  function walk(rows,date){
    const end=rows.findIndex(r=>r[0]===date);
    if(end<35)throw Error('无法识别检查月份。');
    if(end<37)return null;
    const history=[];
    for(let i=36;i<=end;i++){
      const context=rows.slice(i-36,i),observation=inspect(context,rows[i-1][0]);
      const test=observation.triggered?compare(context,5):null;
      const direct=test?5:10,screened=test?.passed?5:10;
      const decision={month:observation.date,signals:observation.triggers.filter(t=>t.hit).map(t=>t.name),
        direct,screened,failed:test?test.checks.filter(t=>!t[1]).map(t=>t[0]):[]};
      const current=rows[i];
      history.push({...decision,next:current[0],realized:[10,direct,screened].map(w=>blend(current,w)),
        stress:[10,direct,screened].map(w=>blend(current,w,20))});
    }
    const period=rows.slice(36,end+1),policies=[
      ['始终维持 10%',history.map(()=>10)],
      ['触发就降到 5%',history.map(r=>r.direct)],
      ['通过初筛才降仓',history.map(r=>r.screened)]
    ].map(([label,w])=>({label,months:w.filter(v=>v===5).length,stats:metrics(period,w),stress:metrics(period,w,20)}));
    return {from:period[0][0],to:date,n:period.length,history,policies};
  }
  function packet(a,trials){
    return {month:a.date,marketReturn:round(a.last),vol6:round(a.fast),vol24:round(a.slow),
      currentDrawdown:round(a.drawdown),excess12:round(a.excess),
      prior:trials.map(t=>({weight:t.w,returnGap:round(t.candidate.ret-t.base.ret),
        riskGap:round(t.candidate.vol-t.base.vol),drawdownGap:round(t.candidate.dd-t.base.dd),
        costGap:round(t.cost.ret-t.baseCost.ret)}))};
  }
  function proposal(raw,log=[]){
    if(typeof raw==='string'){
      try{raw=JSON.parse(raw);}catch{throw Error('无法解析 JSON，请只粘贴一个提案对象。');}
    }
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='action,challenge,reason,weight'||
        !['hold','test'].includes(raw.action)||!Number.isInteger(raw.weight)||
        ![raw.reason,raw.challenge].every(v=>typeof v==='string'&&v.trim()&&v.length<=450)){
      throw Error('提案需要 action、weight、reason 和 challenge 四项，说明各不超过 450 字。');
    }
    if(raw.action==='hold'&&raw.weight!==10||raw.action==='test'&&!weights.includes(raw.weight))throw Error('维持时填 10，测试时只能选 0、5、15 或 20。');
    if(raw.action==='test'&&log.some(t=>t.w===raw.weight))throw Error('该仓位已测过，请根据反馈提出其他候选。');
    if(log.length>=3)throw Error('本轮已达到 3 个候选的预算。');
    return {action:raw.action,weight:raw.weight,reason:raw.reason.trim(),challenge:raw.challenge.trim()};
  }
  // The two opinions are independent first-round hypotheses. Only distinct
  // non-baseline allocations consume trials. Never take returns from a file.
  const reviewers=['qwen','openai'];
  function pairReview(rows,date,answers,restoring=false){
    const checked={},trials=[];
    for(const id of reviewers){
      const item=answers?.[id],p=proposal(item?.proposal);
      if(!['live','manual','archive'].includes(item.origin))throw Error('无法识别提案来源。');
      checked[id]={origin:restoring?'archive':item.origin,proposal:p};
      if(p.action==='hold')continue;
      const other=trials.find(t=>t.w===p.weight);
      if(other){other.ids.push(id);continue;}
      trials.push({w:p.weight,ids:[id],idea:p,result:trial(rows,date,p.weight)});
    }
    return {answers:checked,trials};
  }
  // Recompute every value from the user's current monthly book. An imported
  // archive is an experiment recipe, never proof of origin or an API request.
  const protocol='R1 月度组合复算 · 实验协议 1';
  function evidence(rows,date,revealed){
    const i=rows.findIndex(row=>row[0]===date);
    if(i<35)throw Error('请先导入覆盖该实验检查月和之前 35 个月的原月账。');
    return {observations:sample(rows.slice(i-35,i+1)),
      followup:revealed&&i+6<rows.length?sample(rows.slice(i+1,i+7)):null};
  }
  function resume(rows,record){
    const invalid='请选择工作台导出的完整实验 JSON。';
    if(!record||record.method!==protocol||record.productionChanged!==false||!Array.isArray(record.attempts)||
       record.attempts.length>3||!record.evidence||!Object.hasOwn(record,'frozen'))throw Error(invalid);
    const date=record.observedThrough,freeze=record.frozen,prior=[];
    const expected=evidence(rows,date,true);
    if(expected.observations!==record.evidence.observations||
       (record.evidence.followup!==null&&expected.followup!==record.evidence.followup)){
      throw Error('当前月账与实验保存的观察期或已复核月份不一致。请先切回同一份月账，或另开实验。');
    }
    const trials=record.attempts.map(t=>{
      const idea=proposal(t?.proposal,prior);
      if(idea.action!=='test')throw Error(invalid);
      const result=trial(rows,date,idea.weight);
      prior.push(result);return {w:idea.weight,source:'导入记录',idea,result};
    });
    let comparison=null;
    if(record.comparison!=null){
      const pair=pairReview(rows,date,record.comparison.answers,true);
      if(trials.length!==pair.trials.length||trials.some((t,i)=>t.w!==pair.trials[i].w||
        JSON.stringify(t.idea)!==JSON.stringify(pair.trials[i].idea)))throw Error('两份复核意见与候选记录不符。');
      comparison=pair.answers;
    }
    let fixed=-1,hold=null;
    if(freeze===null){
      if((!prior.length&&!comparison)||record.evidence.followup!==null||record.review!==null)throw Error(invalid);
    }else if(freeze?.action==='hold'){
      hold=proposal(freeze.proposal,prior);
      if(hold.action!=='hold'||record.evidence.followup!==null||record.review!==null)throw Error(invalid);
    }else if(freeze?.action==='freeze'&&Number.isInteger(freeze.trial)&&freeze.trial>=1&&freeze.trial<=prior.length){
      fixed=freeze.trial-1;
      if((record.evidence.followup===null)!==(record.review===null))throw Error(invalid);
    }else throw Error(invalid);
    return {date,trials,fixed,hold,locked:freeze!==null,...(comparison?{comparison}:{})};
  }
  function heuristic(a,trials){
    const hold={action:'hold',weight:10,reason:a.ratio==null?'基期波动过低，波动比无法比较。可用的观察值未触发，维持 V10。':'四项观察值没有触发复核，先维持 V10。',challenge:'没有触发信号不代表预期收益或未来回撤有保证。'};
    if(!a.triggered)return hold;
    if(trials.some(t=>t.passed))return {...hold,reason:'已有候选通过初筛。停止搜参，固定候选后检查后续表现。'};
    const pending=[5,0].find(v=>!trials.some(t=>t.w===v));
    if(pending===undefined)return {...hold,reason:'两档降低市场仓位的方案都未通过初筛，保留基准并复核风险来源。'};
    return {action:'test',weight:pending,reason:trials.length?'上次候选没有通过全部条件。再把市场底仓降至 '+pending+'%，检验风险是否仍来自主动部分。':'触发'+a.triggers.filter(t=>t.hit).map(t=>t.name).join('、')+'。可先把市场底仓从 10% 降至 '+pending+'%，观察回撤和波动。',challenge:'V0 也可能出现同步亏损，减少市场底仓还可能错过反弹。应同时检查收益损失和双倍费率。'};
  }
  const guide="你是穿石实验室的量化研究复核助手，只在历史实验中提议复查，不给实盘买卖指令。\nV10 每月保持 10% 美股大盘、90% 已计模拟费用的主动组合 V0。只能改变已定义的市场资金权重。\n分析时点 month 和之前的数据。收益和波动均为小数。marketReturn 是当月大盘收益，vol6 是最近 6 个月的年化波动，vol24 是此前 24 个月，currentDrawdown 是 V10 距 36 个月内净值高点的回撤，excess12 是近 12 个月相对现金的累计收益差。\nprior 是已测试的候选。weight 是市场权重百分数，其余字段都是候选减基准的 36 个月结果差值。returnGap 是累计收益差，riskGap 是年化波动率差，drawdownGap 为正表示回撤减轻，costGap 是单边 20 bp 下累计收益差。筛选要求波动和最大回撤不恶化，10 bp 和 20 bp 的累计收益落后均不超 1 个百分点。\n复核信号为大盘月收益 ≤ -8%、波动率比 ≥ 1.5、当前回撤 ≤ -1%、近一年未跑赢现金。信号只供复查。没有触发时也要进行月末定期复核，结合近半年与此前两年的波动差异、回撤和相对现金收益，评估维持 10% 与测试一个备选仓位的理由。不得单凭波动下降推断未来收益提高。证据不足或已有合适候选时维持当前权重。只使用所给月末指标与反馈，不补充外部新闻、实时行情或事后信息。\n只返回一个 JSON 对象，严格包含 action、weight、reason、challenge 四个字段。\naction 为字符串 hold 或 test，weight 为整数百分数。hold 表示停止搜索并保留 10，test 只能选尚未测试过的 0、5、15 或 20。\nreason 给出一项有数字支持的判断，challenge 给出能推翻该判断的检验条件。两项均为中文字符串，各 100 字以内，勿使用 Markdown，勿引入外部仓位或交易权限。";
  const engine={recentReplay,pairReview,reviewers,fromReview,parse,sample,metrics,inspect,compare,trial,followup,walk,proposal,heuristic,packet,guide,weights,protocol,evidence,resume};
  if(typeof module!=='undefined'&&module.exports)module.exports=engine;
  else host.StoneEngine=engine;
})(globalThis);
