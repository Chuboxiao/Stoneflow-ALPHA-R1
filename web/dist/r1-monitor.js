/* Observation → proposal → historical counterfactuals → locked review.
   Changing the observation window starts a separate study; no live orders. */
(()=>{
  'use strict';
  const E=window.StoneEngine;
  const n=(v,d=2)=>v==null?'—':v.toFixed(d).replace('-','−'),pct=v=>v===null?'—':n(v*100)+'%';
  const gap=v=>(v>0?'+':'')+n(v*100)+' 个百分点';
  const demoMonth='2020-03';
  const headline=['市场巡检','提出假设','对照回测','冻结复核'];
  const prepared={
    action:'test',weight:5,
    reason:'截至 2020 年 3 月，大盘当月跌了 13.18%，近半年波动升到此前两年的 1.60 倍。先把市场权重从 10% 减半，检验能否降低风险。',
    challenge:'若市场底仓原本能分散主动风险，降仓可能让月末回撤加深。不能仅凭夏普提高就接受方案。'
  };
  function presenter(getLink=()=>null){
    const localOrigin='http://127.0.0.1:8766';
    const hosted=location.origin==='https://stoneflow-alpha.pkucoecourse.chatgpt.site';
    const mounted=location.origin===localOrigin;
    const vendors={qwen:['千问','qwen4-max'],deepseek:['DeepSeek','deepseek-flash'],openai:['OpenAI','gpt-6.3-astra']};
    const liveLabel=id=>vendors[id][1]+(id==='openai'?' · low':'');
    async function bridge(body){
      if(!mounted&&!hosted)throw Error('请使用启动文件打开的本机网页。');
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),body?105000:5000);
      try{
        const response=await fetch(localOrigin+'/api/presenter',{
          method:body?'POST':'GET',headers:{'X-Stoneflow':'review-1',...(body?{'Content-Type':'application/json'}:{})},
          mode:'cors',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
          body:body?JSON.stringify(body):undefined,signal:controller.signal
        });
        const result=await response.json();
        if(!response.ok){
          const link=getLink();
          if(link&&body&&Number.isInteger(result.usage?.used)&&result.usage.used>=0&&result.usage.max===link.usage.max)
            link.usage=result.usage;
          throw Error(String(result.error||'本机服务未接受请求。').slice(0,200));
        }
        return result;
      }catch(e){
        if(!(e instanceof TypeError)&&e.name!=='AbortError'&&!(e instanceof SyntaxError))throw e;
        throw Error(body?'连接中断，本次可能已发送。请先核对平台用量，不会自动重试。':
          '未连上本机。请确认已启动服务并允许访问本地网络，或直接使用启动文件打开的本机网页。');
      }finally{clearTimeout(timer);}
    }
    async function options(){
      const r=await bridge();
      if(!Array.isArray(r.providers)||!r.providers.every(p=>p&&Object.hasOwn(vendors,p.id)&&p.model===vendors[p.id][1])||
        !Number.isInteger(r.usage?.used)||!Number.isInteger(r.usage?.max)||typeof r.ticket!=='string')
        throw Error('本机服务版本不匹配。请在原汇报终端按 Control+C，重新打开「启动穿石AI汇报.command」。');
      return r;
    }
    return {options,bridge,vendors,mounted,hosted,liveLabel};
  }
  function mount(root,{data,portable,esc,api,saveFile,record,date,onDate,report,viaStory,example,onArchive,openRecord}){
    const $=s=>root.querySelector(s);
    const original=E.fromReview(data);
    const opts=(choices,id)=>choices.map(([v,label])=>'<option value="'+esc(v)+'" '+(String(v)===String(id)?'selected':'')+'>'+esc(label)+'</option>').join('');
    let rows=original,asof=example==='monthly'?original.at(-1)[0]:original.slice(35).some(r=>r[0]===date)?date:demoMonth,stage=0,trials=[],selected=-1,locked=false,
      idea=null,source='',allowApi=false,model='',pending=false,mode='nav',saved='',display='',showWalk=false,probe=false;
    const log=()=>trials.map(t=>t.result),audit=()=>E.inspect(rows,asof);
    const packet=()=>E.packet(audit(),log());
    const atEnd=()=>asof===rows.at(-1)[0];
    const controlWeight=()=>{const a=audit();return !a.triggered&&a.ratio!==null&&a.fast<a.slow?15:5;};
    const prefix=()=>rows===original?'R1 月账 · '+String(data.meta.commit).slice(0,7):'自备月账 · 仅本次会话';
    const canSample=()=>asof===demoMonth&&rows===original&&trials.length===0;
    const sourceTitle=()=>canSample()?'Codex 示例':'规则提案';
    const act=(id,label,style='button',disabled=false)=>'<button class="'+style+'" data-act="'+id+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
    const chip=(v,label,on)=>'<button class="chip" data-act="'+v+'" aria-pressed="'+on+'">'+label+'</button>';
    const {options,bridge,vendors,mounted,hosted,liveLabel}=presenter(()=>link);
    let liveOpen=example==='live',link=null,vendor='qwen',liveNotice='',control=false;
    const pairIds=E.reviewers;
    let pair=null;
    // Archive metadata is for display/export only, never for a live request.
    function pairModels(archive){
      return Object.fromEntries(pairIds.map(id=>{
        const current=vendors[id][1];
        if(!archive)return [id,current];
        const prior=archive.models?.[id];
        const known=prior===current||(typeof prior==='string'&&(id==='openai'
          ?/^gpt-\d{1,2}(?:\.\d{1,2})?-(?:mini|astra)$/:/^qwen\d{0,2}-(?:plus|max)$/).test(prior));
        return [id,known?prior:null];
      }));
    }
    const originText=kind=>kind==='live'?'现场回复':kind==='manual'?'手动导入 · 来源自报':'档案导入 · 未认证';
    const opinion=p=>p.action==='hold'?'维持 10%':'测试 '+p.weight+'%';
    const pairCount=()=>pairIds.filter(k=>pair?.answers[k]).length;
    const pairReady=()=>pairCount()===2;
    function startPair(answers={}){
      // The packet is captured before either response. It contains no peer
      // opinion and never changes once the first model has been asked.
      pair={input:E.packet(audit(),[]),answers,models:pairModels(),errors:{},ran:false};
      liveOpen=true;stage=1;idea=null;source='';probe=false;showWalk=false;saved='';
    }
    function cleanNote(value){
      return typeof value==='string'&&!/\bsk-[a-zA-Z0-9_.-]{12,}/.test(value)?value.trim().slice(0,200):'';
    }
    function pairSummary(){
      const a=pair.answers.qwen.proposal,b=pair.answers.openai.proposal;
      if(a.weight!==b.weight)return '仓位意见不同　·　千问建议'+opinion(a)+'，OpenAI 建议'+opinion(b)+'。';
      return a.weight===10?'双方都建议维持 10%，没有新增候选。':'双方都建议测试 '+a.weight+'%，同一仓位只回测一次。';
    }
    function pairCard(id,review=false){
      const [name]=vendors[id],answer=pair.answers[id],p=answer?.proposal;
      const model=answer&&answer.origin!=='live'?(pair.models[id]||'型号未记录'):liveLabel(id);
      const enabled=link?.providers.some(t=>t.id===id);
      const full=link&&link.usage.used>=link.usage.max;
      const waiting=pair.busy===id;
      const failure=pair.errors?.[id];
      const status=answer?originText(answer.origin):waiting?'等待本机确认或返回':failure?'未收到提案':!link?'未连接':!enabled?'本机未启用':full?'本月次数已用完':pair.busy?'请等另一家完成':'待发起';
      return '<article class="rv-opinion" data-model="'+id+'"><div class="rv-flex"><div><b>'+name+'</b> <span>'+model+'</span></div><small>'+status+'</small></div>'+
        (p?'<h4>'+opinion(p)+'</h4><p><b>依据</b>'+esc(p.reason)+'</p><p><b>反例</b>'+esc(p.challenge)+'</p>'+
          (!review&&!pairReady()?act('pair-take:'+id,'只用此提案继续','text-link'):''):
          (failure?'<p class="rv-failure" role="status">'+esc(failure)+'</p>':'')+
          '<div class="rv-actions">'+(enabled&&!full?act('pair-ask:'+id,waiting?'等待授权或返回…':'请求'+(id==='qwen'?name:' OpenAI ')+'复核','button solid',pending):'')+
          act('pair-input:'+id,'导入提案','text-link',pending)+'</div>')+'</article>';
    }
    function pairOpinions(review=false){
      return '<div class="rv-opinions">'+pairIds.map(id=>pairCard(id,review)).join('')+'</div>';
    }
    function pairBox(){
      const a=audit(),ready=pairReady();
      const note=liveNotice||(ready?'两份意见均已收到。回测在本地运行，无需再次调用模型。':
        !link?'双击「启动穿石AI汇报.command」后连接本机，也可以分别导入提案。':
        link.usage.used>=link.usage.max?'本月本机次数已用完，可手动导入提案。':
        '逐家复核，分别在 Mac 确认。本月本机已预留 '+link.usage.used+' / '+link.usage.max+' 次，含失败请求，费用以平台为准。');
      return '<div class="rv-panel rv-pair" aria-busy="'+pending+'"><div class="rv-flex"><h4>双模型对照 <small>'+asof+' 月末</small></h4><div class="rv-actions">'+
        act('step0','换检查月','text-link')+act('single','单模型复核','text-link')+'</div></div>'+
        '<p class="rv-pair-question">'+(a.triggered?'预警复核':a.ratio==null?'月末复核 · 波动比不可用':'定期复核 · 四项均未预警')+'<span>当前 10%　·　主动组合 V0 占 90%</span></p>'+
        '<div class="rv-facts"><span>市场月收益 <b>'+pct(a.last)+'</b></span><span>波动比 <b>'+(a.ratio==null?'—':n(a.ratio)+'×')+'</b></span><span>当前回撤 <b>'+pct(a.drawdown)+'</b></span><span>近一年相对现金 <b>'+n(a.excess*100)+' 个百分点</b></span></div>'+
        '<div class="rv-flex"><small>复核窗口 '+a.start+' 至 '+asof+'。两家独立判断，仅接收窗口内的汇总指标。</small>'+act('show-source','查看输入','text-link')+'</div>'+
        pairOpinions()+(ready?'<div class="rv-conclusion">'+pairSummary()+'</div>':'')+
        '<div class="rv-end"><span id="rv-status" role="status">'+esc(note)+'</span><div class="rv-actions">'+
        (ready?act('pair-run','运行对照回测','button solid'):
        (hosted||mounted?act('live-link',link?'重新连接':'连接本机',link?'text-link':'button solid',pending):'')+
        '<small>已收到 '+pairCount()+' / 2</small>')+'</div></div></div>';
    }
    // Archive explicit runs only. The ledger recomputes from its own R1 book.
    // An imported CSV might have the same dates but different returns.
    function archiveTrial(t){
      if(!onArchive||rows!==original||t.w===10||t.archiveId)return;
      const describe=p=>p.reason+'\n反例与验收　'+p.challenge;
      try{
        const hypothesis=t.ids?t.ids.map(k=>vendors[k][0]+'　'+describe(pair.answers[k].proposal)).join('\n'):describe(t.idea);
        const result=onArchive({month:asof,params:{weight:t.w,cash:0,drop:'none',policy:'full'},
          source:'单参数 · '+t.source,hypothesis});
        if(!result?.id)throw Error('没有收到实验编号。');
        t.archiveId=result.id;
      }catch(error){
        t.archiveError=error?.message||'请检查实验台账。';
      }
    }
    function archiveStatus(t){
      if(!onArchive)return '';
      if(rows!==original)return '<div class="rv-ledger">自备月账仅用于本次实验，未写入 R1 台账。</div>';
      if(t.archiveError)return '<div class="rv-ledger rv-ledger-error" role="status">'+t.w+'% 方案未归档 · '+esc(t.archiveError)+'</div>';
      if(!t.archiveId)return '';
      return '<div class="rv-ledger" role="status"><span>'+t.w+'% 方案已归档 · '+esc(t.archiveId)+'</span>'+
        (openRecord?act('ledger:'+trials.indexOf(t),'查看实验记录 →','text-link'):'')+'</div>';
    }
    function runPair(){
      if(!pairReady()||pair.ran)return;
      const review=E.pairReview(rows,asof,pair.answers);
      trials=review.trials.map(t=>({...t,source:t.ids.map(k=>vendors[k][0]+' · '+originText(pair.answers[k].origin)).join(' / ')}));
      trials.forEach(archiveTrial);
      selected=trials.length-1;pair.ran=true;go(2);
    }
    function pairResults(){
      const a=audit(),end=rows.findIndex(row=>row[0]===asof);
      const columns=[{label:'V10 · 10%',m:a.ref,c:E.metrics(rows.slice(end-35,end+1),10,20)}];
      trials.forEach(t=>columns.push({label:pairIds.filter(k=>pair.answers[k].proposal.weight===t.w).map(k=>vendors[k][0]).join(' / ')+' · '+t.w+'%',m:t.result.candidate,c:t.result.cost}));
      const row=(label,fn)=>'<tr><th scope="row">'+label+'</th>'+columns.map(x=>'<td>'+fn(x)+'</td>').join('')+'</tr>';
      const note=locked?(pair.note?'<p><b>研究员判断　</b>'+esc(pair.note)+'</p>':''):
        '<label class="rv-note">研究员判断<input type="text" id="rv-note" autocomplete="off" maxlength="200" placeholder="选填，记录采纳或保留的理由。不会发送给模型。" value="'+esc(pair.note||'')+'"></label>';
      const choose=locked?act('step3','查看冻结结果','button solid'):
        act('pair-freeze:10','保留 V10','button solid')+trials.map(t=>act('pair-freeze:'+t.w,'冻结 '+t.w+'% 并回看')).join('');
      return '<div class="rv-panel rv-pair-results"><div class="rv-flex"><h4>同一窗口的对照回测</h4><small>'+a.start+' 至 '+asof+'　·　36 个月</small></div>'+
        '<p>'+pairSummary()+'</p>'+
        '<table><thead><tr><th scope="col">市场仓位</th>'+columns.map(x=>'<th scope="col">'+x.label+'</th>').join('')+'</tr></thead><tbody>'+
        row('累计净收益',x=>pct(x.m.ret))+row('年化波动率',x=>pct(x.m.vol))+row('最大回撤',x=>pct(x.m.dd))+
        row('年化超额夏普',x=>n(x.m.sharpe))+row('20 bp 净收益',x=>pct(x.c.ret))+'</tbody></table>'+
        trials.map(t=>'<div class="rv-pair-check '+(t.result.passed?'pass':'')+'"><b>'+t.w+'%　'+(t.result.passed?'通过初筛':'未过初筛')+'</b><span>'+
          (t.result.passed?'四项标准均通过，仍需检验后续表现。':'未满足　'+t.result.checks.filter(c=>!c[1]).map(c=>c[0]).join('、'))+'</span></div>').join('')+
        (rows===original?trials:trials.slice(0,1)).map(archiveStatus).join('')+
        '<p class="rv-info">主情景按单边 10 bp 复算。若模型维持 10%，结果即 V10。未过初筛的候选只供回看。</p>'+note+
        '<div class="rv-end"><span>'+(atEnd()?'月账截至 '+asof+'。冻结后等待新的完整数据。':'由研究员决定。冻结后才查看后续六个月，原组合不变。')+'</span><div class="rv-actions">'+choose+'</div></div>'+
        '<details class="rv-pair-notes"><summary>查看两方依据与反例</summary>'+pairOpinions(true)+'</details></div>';
    }
    function freezePair(weight){
      if(!pair?.ran||locked)return;
      const index=trials.findIndex(t=>t.w===weight);
      if(weight!==10&&index<0)return;
      if(weight===10){
        source='研究员 · 双模型对照';
        idea={action:'hold',weight:10,reason:'对照后决定维持市场仓位 10%。',challenge:'继续观察回撤、波动和成本压力，下一检查月重新评估。'};
      }else selected=index;
      frozen=index;locked=true;saved='';go(3);
    }
    function liveBox(){
      const enabled=link?.providers||[],counts=link?.usage;
      const ready=enabled.some(p=>p.id===vendor),exhausted=counts&&counts.used>=counts.max;
      const names=Object.entries(vendors).map(([p,[name]])=>{
        const on=enabled.some(t=>t.id===p);
        return '<button class="rv-provider" data-act="provider:'+p+'" aria-pressed="'+(ready&&vendor===p)+'" '+(pending||!on?'disabled':'')+'><b>'+name+'</b><small>'+(link&&!on?'未启用':liveLabel(p))+'</small></button>';
      }).join('');
      const status=!link?'等待连接':ready?'本机已连接　·　本月已预留 '+counts.used+' / '+counts.max+' 次（含失败请求）':'本机已连接　·　演练模式';
      const note=liveNotice||(exhausted?'本月复核次数已用完。可改用手动导入。':ready?
        '仅发送截至 '+asof+' 的五项指标和 '+trials.length+' 轮反馈。确认一次只请求所选模型，可能计费。':
        link?'未载入密钥。可以导入外部提案，或重新启动本机服务选择平台。':hosted?
        '请先在汇报电脑双击「启动穿石AI汇报.command」，再连接本机。浏览器可能会请求本地网络权限。':
        '在汇报电脑双击「启动穿石AI汇报.command」，使用自动打开的页面。也可手动导入。');
      return '<div class="rv-live" aria-busy="'+pending+'"><div class="rv-flex"><h4>现场 AI 复核</h4><div class="rv-actions"><small>'+status+'</small>'+(!trials.length?act('pair-start','双模型对照 →','button'):'')+'</div></div>'+
        '<div class="rv-providers">'+names+'</div><p role="status" id="rv-status">'+esc(note)+'</p>'+
        '<div class="rv-flex"><div class="rv-actions">'+act('prompt','手动导入 AI 提案','text-link',pending)+
        act('show-source','查看发送内容','text-link',pending)+'</div><div class="rv-actions">'+
        (ready&&!exhausted?act('live-ask',pending?'等待本机确认或返回…':'请求本机确认 · '+vendors[vendor][0],'button solid',pending):
        hosted||mounted?act('live-link',pending?'正在连接…':link?'重新连接':'连接本机','button solid',pending):'')+'</div></div></div>';
    }
    async function connectLive(ask,chosen=vendor){
      if(pending||locked||trials.length>=3)return;
      if(pair)pair.busy=ask?chosen:null;
      if(pair&&ask)delete pair.errors[chosen];
      pending=true;liveNotice=ask?'请在 Mac 弹窗核对平台和月份。拒绝或等待 60 秒均不发送。':'正在读取本机已启用的平台…';paint();
      try{
        const current=await options();
        link={providers:current.providers,usage:current.usage};
        if(!ask){if(!link.providers.some(p=>p.id===chosen))vendor=link.providers[0]?.id||'qwen';return;}
        if(!link.providers.some(p=>p.id===chosen))throw Error('平台已变更。请重新选择。');
        const result=await bridge({provider:chosen,ticket:current.ticket,packet:pair?pair.input:packet()});
        if(result.model!==vendors[chosen][1])throw Error('模型与所选平台不一致，未载入。');
        if(pair){
          pair.answers[chosen]={origin:'live',proposal:E.proposal(result.proposal)};
          link.usage=result.usage;probe=false;return;
        }
        idea=E.proposal(result.proposal,log());source='现场复核 · '+result.model;
        link.usage=result.usage;liveOpen=false;saved='';probe=false;stage=1;
      }catch(e){
        if(pair&&ask)pair.errors[chosen]=e.message;
        else link=null;
        display=(pair&&ask?vendors[chosen][0]+' · ':'')+e.message;
      }
      finally{if(pair)pair.busy=null;liveNotice='';pending=false;paint();onDate();if(display)root.querySelector('.rv-message')?.scrollIntoView({block:'center'});else if(stage===1&&ask&&idea)root.scrollIntoView({block:'start'});}
    }
    function chooseCandidate(){
      idea=canSample()?{...prepared}:E.heuristic(audit(),log());source=sourceTitle();
    }
    function guardReset(){
      if(pending)return false;
      if((trials.length||locked||pairCount()||!pair&&stage===1&&source!=='规则提案'&&source!=='Codex 示例')&&!saved)return window.confirm('本轮过程尚未写入研究日志。开始新实验会清空当前候选，已归档的实验仍会保留。是否继续？');
      return true;
    }
    function begin(next,sourceRows=rows){
      const repeatPair=!!pair;
      pair=null;control=false;rows=sourceRows;asof=next;stage=0;locked=false;frozen=-1;selected=-1;trials=[];idea=null;source='';saved='';mode='nav';probe=false;showWalk=false;display='';if(repeatPair)startPair();paint();onDate();
    }
    function flow(){
      return '<div class="rv-heading"><div><h3>'+(atEnd()?'月末定期复核':'组合维护实验')+'</h3><p>'+prefix()+'　 /　'+asof+' 月末'+(atEnd()?' · 最新完整月账，非实时行情':'')+'</p></div><div class="rv-actions">'+
        (viaStory?'<a class="text-link" href="'+report('portfolio.html#present=conclusion')+'">回到汇报</a>':'')+
        act('show-source','数据与 API','text-link')+act('new','新实验','button')+'</div></div>'+
        '<div class="rv-steps" aria-label="策略进化流程">'+headline.map((label,i)=>
          '<button data-act="step'+i+'" '+(i===stage?'aria-current="step"':'')+' '+((i===1&&(locked||pair?.ran||(!pair&&!idea)))||i===2&&trials.length===0&&!pair?.ran||i===3&&!locked?'disabled':'')+'><small>0'+(i+1)+'</small>'+label+'</button>').join('')+'</div>';
    }
    function context(){
      const a=audit(),contact=allowApi?'本机工作台使用 '+esc(model)+'。每次发送都需要在 Mac 确认。':'穿石网页不保存模型密钥。用启动文件在 Mac 上启用千问、DeepSeek 或 OpenAI。也可复制复核请求，在其他模型中生成提案再导入。';
      return '<div class="rv-source" '+(probe?'':'hidden')+'><div class="block-top"><h4>切换研究月账</h4>'+act('show-source','收起','text-link')+'</div><p>每行提供一个月，按月份升序，至少连续 36 个月。V0 两档费率均填扣费后净收益，大盘和无风险收益填同月总收益。使用小数，如 1% 填 0.01。</p>'+
        '<div class="rv-actions">'+act('csv','下载 R1 示例 CSV')+'<button class="button" data-act="select-book">选择月账 CSV</button><input id="rv-import" aria-label="月账 CSV" type="file" accept=".csv,text/csv" hidden>'+(rows===original?'':act('restore','回到 R1'))+'</div><p>只导入已收盘且完成对账的月份。导入后自动复核文件末月，刷新后恢复内置月账。2026 年九个月回放缺少双费率逐月明细，单独展示。</p>'+
        '<hr><div class="rv-flex"><h4>接续上一次实验</h4>'+act('select-archive','载入实验 JSON')+'<input id="rv-archive" type="file" aria-label="实验 JSON" accept=".json,application/json" hidden></div><p>先选同一份月账，可以追加新月份。系统核对原有观察期并重新计算，不采用文件声称的业绩。已冻结的实验仍锁定，后续满六个月即可复核。</p>'+
        '<hr><h4>模型复核</h4><p>'+contact+'</p><p>仅包含检查月、市场月收益、两段波动率、回撤、相对现金收益差和前轮反馈。没有原始持仓、日志和检查月之后的数据。</p><pre>'+esc(JSON.stringify(pair?pair.input:packet(),null,2))+'</pre></div>';
    }
    function walkBlock(){
      const o=E.walk(rows,asof);
      const title='<div class="rv-flex"><h4>逐月检验 <small>固定规则 · 不调用模型</small></h4>'+act('walk','返回当月巡检','button')+'</div>';
      if(!o)return '<div class="rv-panel">'+title+'<p>截至 '+asof+'，还缺少足够的月账。至少需要 36 个月观察和 2 个月事后表现。</p></div>';
      const h=o.history.filter(t=>t.direct===5),wins=h.filter(t=>t.realized[1]>t.realized[0]).length,accepted=o.policies[2].months;
      const summary=accepted?'初筛接受 '+accepted+' 次，仍需在独立数据上再验证。':h.length?'初筛全部否决，结果与维持 10% 相同。这也可能意味着门槛过严。':'这段历史没有触发，三套规则的仓位相同。';
      const panel='<div class="rv-rolling-table"><table><thead><tr><th>市场仓位规则</th><th>减仓月数</th><th>累计净收益</th><th>年化波动</th><th>最大回撤</th><th>超额夏普</th><th>20 bp 累计</th></tr></thead><tbody>'+
        o.policies.map(p=>'<tr><th>'+p.label+'</th><td>'+p.months+'</td><td>'+pct(p.stats.ret)+'</td><td>'+pct(p.stats.vol)+'</td><td>'+pct(p.stats.dd)+'</td><td>'+n(p.stats.sharpe)+'</td><td>'+pct(p.stress.ret)+'</td></tr>').join('')+'</tbody></table></div>';
      const history=h.slice().reverse().map(t=>{
        const delta=t.realized[1]-t.realized[0];
        return '<tr><th>'+(locked?t.month:act('month:'+t.month,t.month,'text-link'))+'</th><td>'+t.signals.join('、')+'</td><td>'+t.screened+'%</td><td>'+t.next+'</td><td>'+(delta>0?'+':'')+n(delta*1e4)+' bp</td></tr>';
      }).join('');
      return '<div class="rv-panel rv-walk">'+title+'<p>'+o.from+' 至 '+o.to+'　·　'+o.n+' 个月。每月末只看此前 36 个月（含当月）。四项信号任一触发时，比较次月直接降至 5%，或仅四项初筛均通过才降至 5%。每月重新决定。</p>'+
        panel+'<div class="rv-conclusion">'+h.length+' 次触发，'+wins+' 次减仓在次月跑赢基准。'+summary+'</div>'+
        '<div class="rv-flex"><h4>触发月份 <small>收益差为直接减仓减去维持基准</small></h4>'+act('walk-csv','导出全部月份','text-link')+'</div>'+
        (h.length?'<div class="rv-rolling-table ledger"><table><thead><tr><th>检查月</th><th>复核信号</th><th>初筛后仓位</th><th>执行月</th><th>当月收益差</th></tr></thead><tbody>'+history+'</tbody></table></div>':'')+
        '<p class="rv-info">这是三个预设规则的历史对照。逐月判断不用未来六个月的结果，也不自动采用人工或 AI 提案。V0 已扣费用，额外市场调仓费未计。'+(locked?'':'点检查月可另开当月实验。')+'</p></div>';
    }
    function walkCSV(){
      const o=E.walk(rows,asof);if(!o)return;
      const values=[['检查月','复核信号','初筛未通过项','直接调整仓位(%)','初筛后仓位(%)','执行月','10bp基准','10bp直接调整','10bp初筛后','20bp基准','20bp直接调整','20bp初筛后'],
        ...o.history.map(t=>[t.month,t.signals.join('、'),t.failed.join('、'),t.direct,t.screened,t.next,...t.realized,...t.stress])];
      saveFile('\uFEFF'+values.map(r=>r.join(',')).join('\r\n'),'R1-monthly-policy-'+asof+'.csv','text/csv');
    }
    function monthlyContext(a){
      const ref=Math.max(a.slow,a.fast,1e-9);
      const bar=(period,v)=>'<div class="rv-vol-row"><span>'+period+'</span><span><i style="width:'+n(v*100/ref)+'%"></i></span><b>'+pct(v)+'</b></div>';
      const count=a.triggers.filter(t=>t.hit).length;
      const verdict=a.triggered?count+' 项预警，复查当前仓位':a.ratio==null?'波动基期不足，暂不判断趋势':'四项均未预警，照常复核仓位';
      const detail=a.ratio==null?'基期波动过低，不能比较倍数。可查看回撤与相对现金收益。':
        a.triggered?'对照两段波动与回撤，检验当前 10% 市场仓位。':
        'V10 配置 10% 美股大盘、90% 主动组合。'+(a.fast<a.slow?'市场波动下降后，试算将大盘仓位提高到 15% 的影响。':'先检查波动和最大回撤，再看累计收益。');
      return '<div class="rv-market rv-monthly"><div><h4>市场年化波动率</h4>'+
        bar('此前 24 个月',a.slow)+bar('最近 6 个月',a.fast)+'</div>'+
        '<div><h4>'+verdict+'</h4><p>'+detail+'</p></div></div>';
    }
    function researcherIdea(){
      const a=audit();
      return {action:'test',weight:15,
        reason:'近半年市场年化波动率为 '+pct(a.fast)+'，此前两年为 '+pct(a.slow)+'。将市场仓位从 10% 提到 15%，检验累计收益能否提高。主动组合相应降到 85%。',
        challenge:'大盘更平稳时，大盘与主动组合也可能一起下跌。如果组合年化波动上升或最大回撤加深，即使收益提高也不通过。'};
    }
    function laterEvidence(){
      if(!locked||rows!==original||!atEnd()||stage!==3)return '';
      const w=isHold()?(control||trials[selected]?.w):trials[frozen].w;
      const r=E.recentReplay(data,w);
      if(!r||r.from<=asof)return '';
      const line=(title,k)=>'<tr><th scope="row">'+title+'</th><td>'+pct(r.base[k])+'</td><td>'+pct(r.candidate[k])+'</td></tr>';
      return '<details class="rv-later"><summary>补充观察 · '+r.from+' 至 '+r.to+'　｜　单边 10 bp</summary>'+
        '<p>单独回放 '+r.n+' 个月。证券映射为临时版本，缺少连续的双费率记录。这段数据未进入模型输入和初筛，也不计作冻结后的六个月验证。</p>'+
        '<div class="rv-score"><div><table><thead><tr><th>指标</th><th>V10 · 10%</th><th>试算 · '+w+'%</th></tr></thead><tbody>'+
        line('累计净收益','ret')+line('月末最大回撤','dd')+line('年化波动率','vol')+'</tbody></table></div>'+
        '<div><h4>原决定保持冻结</h4><p>比较同一组仓位在另一段行情中的表现。需补齐两档月账后，再按原标准复核。</p></div></div></details>';
    }
    function screen(){
      if(showWalk)return walkBlock();
      const a=audit(),count=a.triggers.filter(t=>t.hit).length,end=rows.findIndex(r=>r[0]===asof);
      const monthly=atEnd(),calm=!a.triggered&&a.ratio!==null;
      const options=rows.slice(35).reverse().map(r=>[r[0],r[0]]);
      const stats=a.triggers.map((t,j)=>'<div class="rv-stat '+(t.hit?'triggered':'')+'"><div>'+t.name+'<i>'+ (t.value==null?'无法比较':t.hit?'预警':'未预警')+'</i></div><b>'+(j===1?(t.value==null?'—':n(a.ratio)+'×'):j===3?n(t.value*100)+'<small> 个百分点</small>':pct(t.value))+'</b><small>'+t.rule+'</small></div>').join('');
      const shortcuts=rows===original?[['2019-12','2019.12'],['2020-03','2020.03'],['2022-09','2022.09']]:[];
      const timeline=rows.slice(Math.max(0,end-35),end+1);
      const high=Math.max(.03,...timeline.map(row=>Math.abs(row[3])));
      const bars=timeline.map(([date,,,m])=>'<i class="'+(m<0?'down':'up')+'" title="'+date+'　'+pct(m)+'" style="height:'+Math.max(1,Math.abs(m)/high*48)+'%"></i>').join('');
      return '<div class="rv-panel">'+
        '<div class="rv-flex"><label for="rv-date">检查时点 <select id="rv-date" '+(locked?'disabled':'')+'>'+opts(options,asof)+'</select></label><div class="rv-chips">'+shortcuts.map(([date,s])=>chip('month:'+date,s,asof===date)).join('')+chip('month:'+rows.at(-1)[0],'定期复核 · '+rows.at(-1)[0],monthly)+act('walk','逐月检验','text-link')+'</div></div>'+
        '<div class="rv-stats">'+stats+'</div>'+
        (liveOpen&&!pair&&!locked&&trials.length<3?liveBox():monthly?monthlyContext(a):'<div class="rv-market"><div><small>大盘月收益 · 近 36 个月</small><div class="rv-bars" aria-label="截至 '+asof+' 美股市场月收益">'+bars+'</div><div class="rv-scale"><span>'+a.start+'</span><span>'+asof+'</span></div></div>'+
        '<div><h4>'+(a.triggered?count+' 项触发复核':'暂未触发复核')+'</h4><p>近半年年化波动 '+pct(a.fast)+'，此前两年 '+pct(a.slow)+'。'+
        (a.triggered?'异常可以触发复查，调参前还要与原方案比较。':a.ratio===null?'此前波动率接近零，倍数无法比较。其余三项未触发。':'四项均未预警，仍可主动发起复核。')+'</p></div></div>')+
        '<div class="rv-end"><span>'+(monthly?a.start+' 至 '+asof+' · 36 个月 · 双费率':'历史实验 · 这些阈值由穿石预设')+'</span><div class="rv-actions">'+
        (monthly&&!liveOpen&&!pair&&!locked&&!trials.length?
          act('book','更新月账','text-link')+act('propose','规则提案','text-link')+(calm&&a.fast<a.slow?act('research15','研究员试算 15%'):'')+act('live','单模型复核','text-link')+act('pair-start','双模型对照','button solid'):
          (locked?act('step3','查看冻结结果','button solid'):pair?act(pair.ran?'step2':'step1',pair.ran?'查看对照回测':'返回双模型对照','button solid'):act('propose',canSample()?'预拟案例':'规则提案','button')+(trials.length<3?act('live',liveOpen?'收起复核':'现场 AI 复核',liveOpen||monthly?'text-link':'button solid'):'')))+'</div></div></div>';
    }
    function proposal(){
      const d=idea,remaining=E.weights.filter(w=>!trials.some(t=>t.w===w));
      const text=source==='Codex 示例'?'课前预拟，未调用在线模型':source==='规则提案'?'由固定规则生成，未调用模型':source==='研究员'?'手动设定':source==='导入提案'?'外部提案，来源由导入者确认':'模型输出经字段和仓位校验';
      return '<div class="rv-panel"><div class="rv-flex"><h4>'+esc(source)+' · '+(d.action==='hold'?'维持 10%':'测试 '+d.weight+'% 市场仓位')+'</h4><small>'+text+'</small></div>'+
        '<div class="rv-plan"><div><b>复核理由</b><p>'+esc(d.reason)+'</p></div><div><b>反例与验收</b><p>'+esc(d.challenge)+'</p></div></div>'+
        '<div class="rv-flex"><label for="rv-weight">市场权重 <select id="rv-weight">'+opts([[10,'维持 10%'],...remaining.map(w=>[w,'测试 '+w+'%'])],d.weight)+'</select></label>'+
        '<div class="rv-actions">'+(canSample()?act('example','Codex 示例','text-link'):'')+act('rule','规则提案','text-link')+act('prompt','导入 AI 提案','text-link')+(allowApi?act('confirm-api','调用 AI 复核'):'')+act('live',liveOpen?'收起复核':'现场 AI 复核')+'</div></div>'+
        '<p class="rv-info">每月将剩余资金分给 V0。筛选只用 '+audit().start+' 至 '+asof+'。最多测试三个仓位，失败结论一并保留。</p>'+
        '<div class="rv-end"><span>已测试 '+trials.length+' / 3　·　策略基准 V10</span>'+
        (d.action==='test'?act('run','运行对照回测','button solid',pending||trials.length>=3):act('hold','记录维持决定','button solid',pending))+(liveOpen?'</div>'+liveBox()+'</div>':'</div></div>');
    }
    function checks(r){
      return '<div class="rv-checks">'+r.checks.map(([t,ok])=>'<span class="'+(ok?'':'bad')+'"><i>'+(ok?'通过':'未过')+'</i>'+t+'</span>').join('')+'</div>';
    }
    function plot(r){
      const a=mode==='nav'?r.base.curve:r.base.under,b=mode==='nav'?r.candidate.curve:r.candidate.under;
      const low=Math.min(...a,...b),high=Math.max(...a,...b),y=v=>105-95*(v-low)/(high-low||1);
      const draw=(l,c)=>'<polyline fill="none" stroke="'+c+'" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="'+l.map((v,i)=>n(630*i/r.n)+','+n(y(v))).join(' ')+'"/>';
      const f=v=>mode==='nav'?n(v,3):pct(v);
      return '<div class="rv-flex"><div class="rv-key"><span>基准 10%　'+f(a.at(-1))+'</span><span>候选 '+r.w+'%　'+f(b.at(-1))+'</span></div>'+
        '<div class="rv-chips">'+chip('nav','净值',mode==='nav')+chip('dd','回撤',mode==='dd')+'</div></div>'+
        '<div class="rv-plot"><div><small>'+f(high)+'</small><small>'+f(low)+'</small></div><svg role="img" aria-label="市场仓位 '+r.w+'% 与 10% 的月度走势对照" viewBox="0 0 630 115" preserveAspectRatio="none"><path d="M0 10H630M0 57.5H630M0 105H630" stroke="#d3ddd2" stroke-dasharray="3 3"/>'+draw(a,'#235d59')+draw(b,'#b37d35')+'</svg></div>'+
        '<div class="rv-scale"><span>初值</span><span>'+r.from+' — '+r.to+'</span></div>';
    }
    function score(r){
      const line=(title,b,c,fmt=pct)=>'<tr><th scope="row">'+title+'</th><td>'+fmt(b)+'</td><td>'+fmt(c)+'</td></tr>';
      const a=r.base,b=r.candidate;
      return '<div class="rv-score"><div><table><thead><tr><th>指标</th><th>V10</th><th>仓位 '+r.w+'%</th></tr></thead><tbody>'+
      line('累计净收益',a.ret,b.ret)+line('年化波动率',a.vol,b.vol)+line('最大回撤',a.dd,b.dd)+line('年化超额夏普',a.sharpe,b.sharpe,n)+
      line('20 bp 累计净收益',r.baseCost.ret,r.cost.ret)+'</tbody></table></div><div>'+checks(r)+'</div></div>';
    }
    function verdict(r,period){
      const failed=r.checks.filter(t=>!t[1]).map(t=>t[0]);
      return period+' · '+(r.passed?'四项均通过，仍需人工复核':'保留 V10。未通过「'+failed.join('」「')+'」');
    }
    function trialBlock(){
      const r=trials[selected].result;
      return '<div class="rv-panel"><div class="rv-flex"><h4>过去 36 个月 <small>单边 10 bp，另测 20 bp</small></h4><div class="rv-chips">'+
        trials.map((t,i)=>chip('trial:'+i,t.w+'%',selected===i)).join('')+'</div></div>'+
        score(r)+'<div class="rv-conclusion">'+verdict(r,'初筛')+'</div>'+archiveStatus(trials[selected])+plot(r)+
        '<div class="rv-end"><span>第 '+(selected+1)+' 轮　·　'+esc(trials[selected].source)+'</span><div class="rv-actions">'+
        (locked?act('step3','查看冻结结果','button solid'):((trials.length<3?act('again','再提一轮')+act('live-next','AI 复核反馈'):'')+(atEnd()&&trials.length<3?act('keep','保留 V10','button solid'):'')+act('freeze',atEnd()?'冻结候选':'冻结当前候选并回看',atEnd()?'button':'button solid')))+'</div></div></div>';
    }
    let frozen=-1;
    const isHold=()=>locked&&frozen<0;
    function after(){
      if(isHold()){
        const compare=control?E.trial(rows,asof,control):null;
        const skipControl=!control&&trials.some(t=>t.w===controlWeight());
        return '<div class="rv-panel"><h4>保留 V10，停止本次搜索</h4><p>'+esc(source)+'　·　'+esc(idea.reason)+'</p><p>'+esc(idea.challenge)+'</p>'+
          '<div class="rv-end"><span>原决定已冻结，试算不会改动它。</span><div class="rv-actions">'+(skipControl?act('step2','回看对照回测','button solid'):act('control',control?'收起试算':'查看 '+controlWeight()+'% 对照回测','button solid'))+act('new','另开实验')+'</div></div>'+
          (compare?'<div class="rv-control"><h4>研究员对照 · '+control+'% 市场权重</h4><p>这项试算由研究员发起，复核结论仍为维持 10%。仅用截至 '+asof+' 的 36 个月。</p>'+score(compare)+'<div class="rv-conclusion">'+verdict(compare,'对照')+'</div>'+plot(compare)+'</div>':'')+'</div>';
      }
      const r=trials[frozen].result,b=E.followup(rows,asof,r.w);
      const why=!r.passed?'候选在初筛时已被否决。后续对照作为反事实保留，不推翻原裁决。':
        !b?'保留基准，等到有六个完整后续月再复核。':!b.passed?'后续窗口未通过，保留 V10。':'两段都通过，仅列入观察，暂不替换 V10。';
      return '<div class="rv-panel"><div class="rv-flex"><h4>已冻结 · 市场仓位 '+r.w+'%</h4><small>截至 '+asof+' 选定　 /　停止本轮搜参</small></div>'+
        (b?'<p class="rv-info">后续六个月　'+b.from+' 至 '+b.to+'　 /　短期年化指标仅作描述</p>'+score(b):'<p class="rv-info">这份月账不足六个后续月，尚未计算后续收益。</p>')+
        '<div class="rv-conclusion">'+why+'</div>'+archiveStatus(trials[frozen])+(b?plot(b):'')+
        '<div class="rv-end"><span>这段历史曾参与研发，回看不构成独立盲测。</span>'+act('save','写入研究日志','button solid',!!saved)+'</div></div>';
    }
    function rules(){
      return '<details class="rv-method"><summary>计算方式与复核边界</summary>'+
        '<p>第六讲的因子改进以秩相关和组合增量筛选候选。这里保留“假设、反馈、冻结、回看”的方法，改用组合收益、波动、回撤和成本检验给参数评分。模型不能改代码、改基准或下单。</p>'+
        '<p>市场波动率用月收益样本标准差乘 √12，近期 6 个月与此前 24 个月互不重叠。近一年相对现金为两条累计收益之差。触发值和验收门槛均为本实验的设计选择。</p>'+
        '<p>每个月按（1 − 市场仓位）× V0 净收益 + 市场仓位 × 美股市场收益复算。主情景和压力情景分别读取 10 bp 与 20 bp 的 V0 月账。未重跑股票订单，也未计入新增市场工具的交易成本和跟踪误差。</p>'+
        '<p>候选与基准使用相同的起点净值 1。最大回撤含起点，只看月末。超额夏普为组合减无风险的月收益均值除以样本标准差，再乘 √12。36 个月筛选窗口可重复查看，后六个月只在冻结时展示。新开实验不会把用过的历史变成盲测。</p></details>';
    }
    function feedback(){
      const selectedId=locked?frozen:selected;
      const trail=trials.map((t,i)=>'<div class="rv-line"><b>'+String(i+1).padStart(2,'0')+'　'+t.w+'% · '+esc(t.source)+'</b><span>'+t.result.checks.filter(v=>v[1]).length+'/4　'+(t.result.passed?'初筛通过':'未通过初筛')+(i===selectedId&&locked?' · 已冻结':'')+'</span></div>'+
        '<p>'+esc(t.idea.reason)+'</p>').join('');
      if(!trials.length&&!isHold()&&!pair?.ran)return '';
      return '<div class="rv-log"><div class="block-top"><h4>实验记录</h4><div class="rv-actions">'+act('json','下载实验 JSON','text-link')+
        (stage===3&&!isHold()?'':act('save','写入研究日志','text-link',!!saved))+'</div></div>'+(pair?.ran&&stage!==2?'<details class="rv-pair-notes"><summary>双模型对照 · '+pairSummary()+'</summary>'+pairOpinions(true)+'</details>'+(pair.note?'<p>研究员判断　'+esc(pair.note)+'</p>':''):'')+trail+(isHold()?'<p>维持基准 · '+esc(source)+'</p>':'')+
        '<p class="rv-info">实验文件含这次的 36 个月输入、提案和已复核的数据。保存后可从「数据与 API」接续。分享前请检查内容。</p></div>';
    }
    function exportStudy(){
      const summary=t=>({from:t.from,to:t.to,w:t.w,baseline:t.base,candidate:t.candidate,stressBase:t.baseCost,stressCandidate:t.cost,checks:t.checks});
      const result=locked&&frozen>=0?E.followup(rows,asof,trials[frozen].w):null;
      return {method:E.protocol,inputs:prefix(),observedThrough:asof,cutoff:packet(),evidence:E.evidence(rows,asof,Boolean(result)),
        ...(pair?.ran?{comparison:{input:pair.input,note:pair.note||'',answers:pair.answers,models:pair.models}}:{}),
        attempts:trials.map(t=>({origin:t.source,proposal:t.idea,screen:summary(t.result)})),
        frozen:!locked?null:isHold()?{action:'hold',proposal:idea,origin:source}:{action:'freeze',trial:frozen+1},
        review:result?summary(result):null,productionChanged:false,
        researcherControl:isHold()&&control?summary(E.trial(rows,asof,control)):null,
        caveat:'研发历史的组合层复算。未重新选股或计入市场复制费用。'};
    }
    function receipt(){
      const study=exportStudy(),t=audit();
      const out=['【策略进化】'+prefix()+'　 /　检查点 '+asof+(atEnd()?' · 月末定期复核':'')+' · '+t.triggers.filter(v=>v.hit).length+' 项预警',
        '市场月收益 '+pct(t.last)+'，近半年年化波动 '+pct(t.fast)+'，此前两年 '+pct(t.slow)+'，V10 当前回撤 '+pct(t.drawdown)+'。',
        '预设标准：波动和最大回撤均不恶化，两档费用下累计收益落后均不超过 1 个百分点。'];
      function entry(r){
        const f=p=>'累计 '+pct(p.ret)+'，波动 '+pct(p.vol)+'，回撤 '+pct(p.dd)+'，夏普 '+n(p.sharpe);
        return r.from+' 至 '+r.to+' · 10 bp\n基准 '+f(r.base)+'\n候选 '+f(r.candidate)+'\n20 bp 累计收益差 '+gap(r.cost.ret-r.baseCost.ret)+'。';
      }
      if(pair?.ran)for(const k of pairIds){
        const {proposal:p,origin}=pair.answers[k];
        out.push((pair.models[k]||'型号未记录')+' · '+originText(origin)+' · '+opinion(p)+'\n'+p.reason+'\n反例　'+p.challenge);
      }
      if(pair?.ran&&pair.note)out.push('研究员判断　'+pair.note);
      trials.forEach((item,i)=>out.push('第 '+(i+1)+' 轮 · '+item.source+' · 市场权重 '+item.w+'%\n'+item.idea.reason+'\n反例　'+item.idea.challenge+'\n'+entry(item.result)+'\n'+verdict(item.result,'初筛')));
      if(!locked)out.push('尚未冻结，只记录当前初筛结果。');
      else if(isHold()){out.push(source+' · 维持 V10。'+idea.reason+' '+idea.challenge);if(control)out.push('研究员追加 '+control+'% 对照，维持决定不变。'+entry(E.trial(rows,asof,control)));}
      else{
        const r=trials[frozen].result,b=E.followup(rows,asof,r.w);
        out.push('冻结第 '+(frozen+1)+' 轮，市场权重 '+r.w+'%。');
        if(b)out.push(entry(b)+'\n'+(r.passed&&b.passed?'进入观察，待独立复核。':'保留 V10。后续结果不推翻初筛否决。'));
        else out.push('后续不足六个月，等待更多数据。');
      }
      out.push('历史月账复算，未计入新增市场复制费，原组合不变。');return out.join('\n\n');
    }
    function paint(){
      root.innerHTML=flow()+context()+'<div class="rv-message" role="status" '+(display?'':'hidden')+'>'+esc(display)+'</div>'+
        (stage===0?screen():stage===1?(pair?pairBox():proposal()):stage===2?(pair?.ran?pairResults():trialBlock()):after())+
        laterEvidence()+'<div id="rv-extra"></div>'+feedback()+rules();
      if(pending&&liveOpen)root.querySelectorAll('button,select,input').forEach(b=>b.disabled=true);
      if(locked)root.querySelectorAll('[data-act^="month:"]').forEach(b=>b.disabled=true);
    }
    function notify(msg){
      display=msg;const el=$('.rv-message');if(el){el.hidden=!msg;el.textContent=msg;}
    }
    function aiExtra(confirm,id=''){
      const html=confirm?'<h4>将数字摘要发给 OpenAI？</h4><p>使用本机配置的 '+esc(model)+'。本次请求可能产生 API 费用。只发送下方字段、研究指令和固定输出格式，不发送个人日志或原始月账。</p><pre>'+esc(JSON.stringify(packet(),null,2))+'</pre><div class="rv-actions">'+act('call','确认发送一次','button solid')+act('close','取消')+'</div>':
        '<h4>手动导入 AI 提案'+(id?' · '+vendors[id][1]:'')+'</h4><p>将下面的请求单独发送给对应模型。只粘贴它返回的 JSON，勿粘贴密钥。手动来源由导入者确认。</p>'+
        '<textarea id="rv-prompt" rows="4" aria-label="研究请求" readonly>'+esc(E.guide+'\n'+JSON.stringify(pair?pair.input:packet()))+'</textarea>'+
        '<div class="rv-actions">'+act('copy','复制复核请求','button')+(id?'':'<a class="text-link" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">打开 ChatGPT ↗</a>')+act('request-file','下载请求','text-link')+'</div>'+
        '<label class="field"><span>提案 JSON</span><textarea id="rv-json" data-reviewer="'+id+'" rows="4" maxlength="4000" placeholder=\'{"action":"test","weight":5,"reason":"依据","challenge":"反例"}\'></textarea></label>'+
        '<div class="rv-actions">'+act('import','验证并载入','button solid')+act('close','取消')+'</div>';
      $('#rv-extra').innerHTML='<div class="rv-source">'+html+'<p id="rv-error" role="status"></p></div>';
      $('#rv-extra').scrollIntoView({block:'nearest'});
    }
    function rerender(){
      paint();
      const box=root.getBoundingClientRect();
      if(box.top<76||box.top>150)root.scrollIntoView({block:'start'});
    }
    function go(next){if(pair)liveOpen=next===1;else if(next!==0)liveOpen=false;stage=next;probe=false;showWalk=false;mode='nav';rerender();onDate();}
    function fail(e){
      if($('#rv-error'))$('#rv-error').textContent=e.message;
      else {notify(e.message);$('.rv-message')?.scrollIntoView({block:'nearest'});}
    }
    root.addEventListener('input',e=>{
      if(e.target.id!=='rv-note'||!pair?.ran||locked||pending)return;
      pair.note=cleanNote(e.target.value);
      if(!pair.note&&e.target.value.trim()){e.target.value='';notify('检测到疑似密钥，已清空。');}
      saved='';const button=$('[data-act="save"]');if(button)button.disabled=false;
    });
    root.addEventListener('change',async e=>{
      if(pending)return;
      if(e.target.id==='rv-date'){
        if(!locked&&guardReset())begin(e.target.value);else e.target.value=asof;
      }
      if(e.target.id==='rv-weight'){
        const w=Number(e.target.value);
        idea={action:w===10?'hold':'test',weight:w,reason:w===10?'研究员选择保留基准，停止尝试。':'研究员指定 '+w+'% 市场仓位，检验相对 V10 的收益与风险。',challenge:'使用相同区间和两档成本，回撤与波动不能恶化。'};
        source='研究员';paint();
      }
      if(e.target.id==='rv-archive'){
        const file=e.target.files[0];if(!file)return;
        e.target.value='';
        if(file.size>500000)return notify('请选择 500 KB 以内的实验文件。');
        try{
          pending=true;
          let archive;try{archive=JSON.parse(await file.text());}catch{throw Error('实验文件不是有效的 JSON。');}
          const restored=E.resume(rows,archive);
          pending=false;
          if(!guardReset())return;
          control=restored.hold&&[5,15].includes(archive.researcherControl?.w)?archive.researcherControl.w:false;asof=restored.date;trials=restored.trials;locked=restored.locked;frozen=restored.fixed;
          pair=restored.comparison?{answers:restored.comparison,models:pairModels(archive.comparison),errors:{},input:E.packet(audit(),[]),note:cleanNote(archive.comparison.note),ran:true}:null;
          idea=restored.hold;source='导入记录';selected=frozen<0?trials.length-1:frozen;
          saved='';display='已按当前月账重新计算，文件来源未经认证。'+(locked?'保留冻结状态。':'可在剩余预算内继续检验。');
          go(locked?3:2);
        }catch(error){fail(error);}finally{pending=false;}
      }
      if(e.target.id==='rv-import'){
        const file=e.target.files[0];if(!file)return;
        e.target.value='';
        if(file.size>200000)return notify('请选择 200 KB 以内的月账。');
        try{
          pending=true;
          const incoming=E.parse(await file.text());
          pending=false;
          if(guardReset()){begin(incoming.at(-1)[0],incoming);notify('已读取 '+rows.length+' 个月，检查点切换为最后一个月。');}
        }catch(error){fail(error);}finally{pending=false;}
      }
    });
    root.addEventListener('click',async e=>{
      const button=e.target.closest('button[data-act]');if(!button||pending)return;
      const action=button.dataset.act;notify('');
      try{
        if(action==='new'){if(guardReset())begin(asof);return;}
        if(action.startsWith('ledger:')){
          const entry=trials[Number(action.slice(7))];
          if(entry?.archiveId)openRecord?.(entry.archiveId);
          return;
        }
        if(action==='show-source'||action==='book'){
          probe=action==='book'||!probe;paint();
          if(probe)root.querySelector(action==='book'?'.rv-source':'.rv-source pre')?.scrollIntoView({block:action==='book'?'start':'center'});
          return;
        }
        if(action==='walk'){showWalk=!showWalk;probe=false;rerender();onDate();return;}
        if(action==='walk-csv'){walkCSV();return;}
        if(action==='select-book'){$('#rv-import').click();return;}
        if(action==='select-archive'){$('#rv-archive').click();return;}
        if(action==='csv'){saveFile(E.sample(original),'R1-monthly-example.csv','text/csv');return;}
        if(action==='restore'){if(guardReset())begin(demoMonth,original);return;}
        if(action.startsWith('month:')){if(!locked&&guardReset())begin(action.slice(6));return;}
        if(action.startsWith('step')){go(+action.slice(-1));return;}
        if(action==='nav'||action==='dd'){mode=action;paint();return;}
        if(action==='json'){saveFile(JSON.stringify(exportStudy(),null,2),'R1-review-'+asof+'.json','application/json');return;}
        if(action==='save'){
          if(saved)return;
          pending=true;button.disabled=true;
          try{await record(receipt());saved='journal';display='已写入本项目的研究日志。';paint();}
          finally{pending=false;button.disabled=false;}
          return;
        }
        if(action.startsWith('trial:')){selected=+action.slice(6);paint();return;}
        if(action==='control'&&isHold()){control=control?false:controlWeight();saved='';paint();return;}
        if(locked)return;
        if(action==='research15'&&!pair&&!trials.length&&atEnd()&&controlWeight()===15){
          idea=researcherIdea();source='研究员';go(1);return;
        }
        if(action==='pair-start'&&!trials.length&&!pair){
          const seed=idea&&pairIds.find(k=>source==='现场复核 · '+vendors[k][1]);
          startPair(seed?{[seed]:{origin:'live',proposal:idea}}:{});
          go(1);if(mounted&&!link)await connectLive(false);return;
        }
        if(pair){
          if(action.startsWith('pair-freeze:')){freezePair(Number(action.split(':')[1]));return;}
          if(action==='pair-run'){runPair();return;}
          if(action==='live-link'){await connectLive(false);return;}
          if(action==='single'){
            if(!guardReset())return;
            pair=null;stage=0;liveOpen=true;idea=null;go(0);return;
          }
          const [command,id]=action.split(':');
          if(!pair.ran&&pairIds.includes(id)){
            if(command==='pair-take'&&pair.answers[id]){
              const entry=pair.answers[id];
              idea=entry.proposal;source=entry.origin==='live'?'现场复核 · '+vendors[id][1]:'导入提案';
              pair=null;go(1);return;
            }
            if(command==='pair-ask'&&!pair.answers[id]&&link?.providers.some(p=>p.id===id)){
              await connectLive(true,id);return;
            }
            if(command==='pair-input'&&!pair.answers[id]){aiExtra(false,id);return;}
          }
          if(!['copy','request-file','import','close'].includes(action))return;
        }
        if(action==='live'||action==='live-next'){
          if(trials.length>=3)return;
          if(action==='live-next'){stage=0;showWalk=false;liveOpen=true;}
          else liveOpen=!liveOpen;
          probe=false;rerender();onDate();
          if(liveOpen&&mounted&&!link)await connectLive(false);
          return;
        }
        if(action==='live-link'&&liveOpen){await connectLive(false);return;}
        if(action.startsWith('provider:')&&liveOpen&&link?.providers.some(p=>p.id===action.slice(9))){
          vendor=action.slice(9);paint();return;
        }
        if(action==='live-ask'&&liveOpen&&link){await connectLive(true);return;}
        if(action==='keep'&&stage===2&&atEnd()&&trials.length&&trials.length<3){
          const r=trials[selected].result;
          idea={action:'hold',weight:10,reason:'已比较 '+r.w+'% 仓位。'+(r.passed?'通过初筛，仍需后续数据支持。':'未满足「'+r.checks.filter(c=>!c[1]).map(c=>c[0]).join('」「')+'」。'),
            challenge:'下一期纳入新的完整月账，复核风险、收益和交易费用。'};
          source='研究员';locked=true;frozen=-1;saved='';go(3);return;
        }
        if(action==='propose'||action==='again'){
          if(trials.length===3){go(2);return;}
          chooseCandidate();go(1);
        }else if(action==='example'&&canSample()){chooseCandidate();paint();}
        else if(action==='rule'){idea=E.heuristic(audit(),log());source='规则提案';paint();}
        else if(action==='prompt'||action==='confirm-api')aiExtra(action==='confirm-api');
        else if(action==='close')$('#rv-extra').innerHTML='';
        else if(action==='request-file')saveFile($('#rv-prompt').value,'R1-query-'+asof+'.txt','text/plain');
        else if(action==='copy'){
          try{await navigator.clipboard.writeText($('#rv-prompt').value);$('#rv-error').textContent='已复制研究请求。';}
          catch{$('#rv-prompt').select();$('#rv-error').textContent='已选中，请按 ⌘C 或 Ctrl+C 复制。';}
        }else if(action==='import'){
          const raw=$('#rv-json').value.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1');
          if(/\bsk-[a-zA-Z0-9_.-]{12,}/.test(raw)){$('#rv-json').value='';throw Error('检测到疑似密钥，已清空。这里只导入模型给出的提案。');}
          if(pair){
            const id=$('#rv-json').dataset.reviewer;
            if(!pairIds.includes(id)||pair.answers[id]||pair.ran)return;
            pair.answers[id]={origin:'manual',proposal:E.proposal(raw)};go(1);return;
          }
          idea=E.proposal(raw,log());source='导入提案';saved='';go(1);
        }else if(action==='call'&&allowApi&&!portable){
          pending=true;button.disabled=true;$('#rv-error').textContent='等待模型复核…';
          try{
            const result=await api('/api/reviewer',packet());idea=E.proposal(result.proposal,log());
            source='模型 · '+result.model;pending=false;go(1);
          }finally{pending=false;button.disabled=false;}
        }else if(action==='run'){
          const p=E.proposal(idea,log());
          if(p.action!=='test')return;
          trials.push({w:p.weight,source,idea:p,result:E.trial(rows,asof,p.weight)});
          archiveTrial(trials.at(-1));
          selected=trials.length-1;idea=null;saved='';go(2);
        }else if(action==='hold'&&idea.action==='hold'){
          locked=true;frozen=-1;saved='';go(3);
        }else if(action==='freeze'&&trials[selected]){
          frozen=selected;locked=true;saved='';go(3);
        }
      }catch(err){fail(err);}
    });
    if(example==='compare')startPair();
    else if(example==='walk')showWalk=true;
    else if(viaStory&&asof===demoMonth&&['test','proposal'].includes(example)){
      chooseCandidate();stage=1;
      if(example==='test'){
        trials.push({w:5,source,idea,result:E.trial(rows,asof,5)});
        selected=0;idea=null;stage=2;
      }
    }
    paint();
    if(liveOpen&&mounted)connectLive(false);
    if(viaStory&&example||liveOpen||example==='monthly')requestAnimationFrame(()=>root.scrollIntoView({block:'start'}));
    if(!portable)api('/api/reviewer').then(c=>{
      allowApi=c.enabled;model=c.model;
      if(allowApi&&(!$('#rv-extra')?.children.length)&&!pending)paint();
    }).catch(()=>{allowApi=false;});
    return {guardReset,date:()=>rows===original?asof:null,comparing:()=>!!pair&&!locked,live:()=>liveOpen&&!locked&&stage<2,rolling:()=>rows===original&&showWalk,resize:()=>{}};
  }
  window.SFMonitor={mount,presenter};
})();
