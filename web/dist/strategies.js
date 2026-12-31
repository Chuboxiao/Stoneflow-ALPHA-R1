(()=>{
  'use strict';
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fields={objective:'目标与定位',mechanism:'投资逻辑',rules:'交易规则与参数',data:'数据与可得时点',constraints:'风险与交易约束',open_questions:'待解决的问题'};
  const kinds={decision:'调整决策',todo:'待办',experiment:'实验记录',note:'工作笔记'};
  const seed=$('#strategy-seed'),portable=Boolean(seed);
  const data=JSON.parse($('#r1-data').textContent);
  const params=()=>new URLSearchParams(location.hash.slice(1)||location.search);
  const dates=v=>String(v??'').replace('T',' ').slice(0,16);
  const dateNow=()=>new Date(Date.now()+28800000).toISOString().slice(0,19)+'+08:00';
  const num=(x,d=2)=>x==null?'—':x.toFixed(d).replace('-','−'), pct=x=>num(100*x)+'%';
  const storeId='stoneflow.studies.v1';
  const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(9)),v=>v.toString(16).padStart(2,'0')).join('');
  const reportLink=url=>portable&&url.startsWith('/reports/')?url.slice(9):url;
  const report=key=>reportLink('/reports/'+key);
  const title=p=>p.id==='alpha_strategy'?'ALPHA 五策略归档':p.title;
  const demo=p=>p.id==='alpha_r1';
  const selectData=()=>data.plans.find(t=>t.account==='V10'&&t.bp===10&&!t.drop);
  const icon=path=>'<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
  const symbols={folder:'M3 6h7l2 2h9v12H3zM3 6V4h7l2 2h7v2',line:'M3 3v17h18M6 14l4-5 4 3 6-8',flask:'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10',columns:'M3 20h18M6 17v-7h3v7M12 17V4h3v13M18 17v-5h2v5',cycle:'M20 10a8.5 8.5 0 0 0-15-4L3 9m0-5v5h5M4 14a8.5 8.5 0 0 0 15 4l2-3m0 5v-5h-5',book:'M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15',log:'M14 3H4v18h16V11M9 12l9-9 3 3-9 9-4 1z'};
  const courses=[
    ['line','A 股回测报告','full.html',null,'查阅 5DR 反转和 20 日突破的历史结果、交易约束与费用。'],
    ['columns','因子评价','factors.html','/factors','从秩相关、分组回报和覆盖率评估选股信号。'],
    ['cycle','因子进化','evolution.html','/factors/improve','第六讲的三轮筛选共提出九个候选，保留一项。'],
    ['book','全部课程报告','index.html',null,'查看 5DR、突破、股票子集及完整研究。']
  ];
  function courseURL(c){return !portable&&c[3]?c[3]:report(c[2]);}
  function safeLink(url){
    if(typeof url!=='string'||url.includes('\\')||/[\r\n\t]/.test(url))return '#';
    if(url.startsWith('/reports/')&&!url.includes('..')&&/^\/reports\/[a-z0-9_][a-z0-9_.-]*(?:[#?]|$)/i.test(url))return reportLink(url);
    if(!portable&&/^\/(files|review-files|breakout-files)\//.test(url)&&!url.includes('..'))return url;
    try{const u=new URL(url);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return u.href;}catch{}
    return '#';
  }
  function projectSource(p){
    // Bundled projects always open the evidence shipped with this copy.
    if(demo(p))return '/reports/alpha.html#sources';
    if(p.id==='alpha_strategy')return '/reports/legacy-portfolio.html#sources';
    if(p.id==='five_day_reversal')return '/reports/5dr.html';
    if(p.id==='twenty_day_breakout')return '/reports/breakout.html';
    return p.source_url||'';
  }
  function resultUrl(r){return r.id==='alpha_snapshot_0eca221'?report('legacy-portfolio.html'):safeLink(r.url);}
  let projects=[],activeId='',tab='overview',dirty=false,busy=false,available=true,transient={},monitor=null,tuner=null,viaStory=false;
  const active=()=>projects.find(p=>p.id===activeId);
  function status(message='',error=false){
    $('#workspace-status').textContent=message;$('#workspace-status').className='statusline'+(error?' error':dirty?' dirty':'');
  }
  async function api(path,body){
    const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
    const result=await response.json();if(!response.ok)throw Error(result.error||'未能保存');return result;
  }
  function drafts(){return dirty||$('#entry-body').value.trim()!=='';}
  function allowLeave(){return !busy&&(!drafts()||window.confirm('有未保存的修改。放弃草稿并切换策略？'));}
  function clearDraft(){$('#entry-body').value='';$('#entry-kind').value='decision';$('#entry-filter').value='all';$('#journal-query').value='';}
  function getCopies(){
    const copies=available?JSON.parse(localStorage.getItem(storeId)||'{}'):transient;
    if(!copies||typeof copies!=='object'||Array.isArray(copies))throw Error('此浏览器的工作区数据无法读取。原记录未更改。');
    return copies;
  }
  function putCopy(p){
    const copies=getCopies(),prev=copies[p.id];
    if((prev?.revision??0)!==(p.revision? p.revision-1:0))throw Error('另一个窗口修改了此项目，请先备份草稿并重新加载。');
    copies[p.id]=p;
    if(available){try{localStorage.setItem(storeId,JSON.stringify(copies));}catch{throw Error('浏览器存储空间不足，未能保存。请导出研究摘要。');}}
    else transient=copies;
    return p;
  }
  // The shareable site is an immutable seed plus a per-browser overlay.
  function localMutation(original,a){
    const p=JSON.parse(JSON.stringify(original)),stamp=dateNow(),event={action:a.action,created_at:stamp};
    const clean=v=>String(v||'').trim();
    if(a.action==='save_context'){
      const context=Object.fromEntries(Object.keys(fields).map(k=>[k,clean(a.context[k])]));
      const changes=Object.fromEntries(Object.keys(fields).filter(k=>p.context[k]!==context[k]).map(k=>[k,{before:p.context[k],after:context[k]}]));
      if(!Object.keys(changes).length)return original;
      event.changes=changes;event.reason=clean(a.reason);p.context=context;
    }else if(a.action==='add_entry'){
      if(!Object.hasOwn(kinds,a.kind)||!clean(a.body)||a.body.length>20000)throw Error('请输入 1 至 20,000 字的研究记录。');
      const entry={id:uid(),kind:a.kind,body:clean(a.body),created_at:stamp,done:false,context_revision:p.revision};
      p.entries.push(entry);event.entry_id=entry.id;
    }else if(a.action==='toggle_task'){
      const entry=p.entries.find(e=>e.id===a.entry_id&&e.kind==='todo');
      if(!entry)throw Error('找不到待办。');
      entry.done=!entry.done;event.entry_id=entry.id;event.done=entry.done;
    }else if(a.action==='snapshot'){
      if(!clean(a.title)||!clean(a.reason))throw Error('需要版本名称和说明。');
      const v={id:'v'+String(p.versions.length+1).padStart(3,'0'),title:clean(a.title),reason:clean(a.reason),created_at:stamp,context:{...p.context},kind:'context_only',result_ids:[]};
      p.versions.push(v);event.version_id=v.id;
    }else if(a.action==='attach_result'){
      if(!clean(a.title)||safeLink(clean(a.url))==='#')throw Error('请填写名称和有效的网页地址。');
      const r={id:uid(),title:clean(a.title),url:clean(a.url),summary:clean(a.summary),created_at:stamp,kind:'manual_link',context_revision:p.revision};
      p.results.push(r);event.result_id=r.id;
    }else throw Error('未支持的操作。');
    p.revision++;p.updated_at=stamp;p.history.push(event);
    return putCopy(p);
  }
  async function exclusive(fn){
    if(portable&&available&&navigator.locks)return navigator.locks.request(storeId,fn);
    return fn();
  }
  function update(p){const i=projects.findIndex(t=>t.id===p.id);if(i<0)projects.unshift(p);else projects[i]=p;}
  async function mutate(request){
    if(busy)throw Error('正在保存上一项修改。');
    const p=active();
    if(dirty&&request.action!=='save_context')throw Error('请先保存正在编辑的策略说明。');
    busy=true;
    try{
      const next=portable?await exclusive(()=>localMutation(p,request)):
        await api('/api/strategies/'+p.id,{...request,expected_revision:p.revision});
      update(next);dirty=false;render();
      status(available?'已保存 · '+dates(next.updated_at):'当前浏览器禁用存储，改动仅在此页有效。请及时导出。');
      return next;
    }finally{busy=false;}
  }
  function saveFile(body,name,type='text/markdown'){
    const url=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  const careTabs=['watch','archive','memory','review'];
  const extraTabs=['context','versions','evolve'];
  const panelOf=k=>careTabs.includes(k)?'pane-care':'pane-'+k;
  function navigate(to){
    status();selectTab(to);window.scrollTo(0,0);
  }
  function loadInTuner(next){
    if(tuner){
      if(!tuner.loadPlan(next))return;
      navigate('tune');
    }else{
      navigate('tune');
      tuner.loadPlan(next);
    }
  }
  const care=window.SFCare.mount($('#r1-care'),{data,navigate,tune:loadInTuner,
    monthChanged:remember,changed:updateCare,error:message=>status(message,true)});
  const hooks={onArchive:care.archiveRun,openRecord:care.openRecord,related:care.related};
  function remember(){
    const u=new URL(location.href);u.search='';
    const q=new URLSearchParams({project:activeId,tab});
    if(tab==='evolve'&&monitor){const d=monitor.date();if(d)q.set('month',d);}
    if(tab==='tune'&&tuner)q.set('month',tuner.date());
    if(demo(active())&&careTabs.includes(tab))q.set('month',care.date());
    if(viaStory)q.set('via','story');
    if(tab==='evolve'&&monitor?.rolling())q.set('demo','walk');
    else if(tab==='evolve'&&monitor?.comparing())q.set('demo','classic-pair');
    else if(tab==='evolve'&&monitor?.live())q.set('demo','classic-live');
    else if(tab==='evolve')q.set('demo','classic');
    u.hash=q.toString();
    try{history.replaceState(null,'',u);}catch{}
  }
  const tabButtons=$$('.tabs [data-tab]');
  function selectTab(next,save=true){
    const canEvolve=demo(active());$('#tab-evolve').hidden=!canEvolve;
    $('#tab-tune').hidden=!canEvolve;
    for(const k of careTabs)$('#tab-'+k).hidden=!canEvolve;
    $('#extra-tools').open=false;
    document.body.classList.toggle('r1-active',canEvolve);
    tab=tabButtons.some(t=>!t.hidden&&t.dataset.tab===next)?next:'overview';
    for(const b of tabButtons){
      const on=b.dataset.tab===tab;
      b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;
      if(!careTabs.includes(b.dataset.tab))$('#pane-'+b.dataset.tab).hidden=!on;
    }
    const isCare=careTabs.includes(tab);
    $('#pane-care').hidden=!isCare;
    if(isCare){
      $('#pane-care').setAttribute('aria-labelledby','tab-'+tab);
      care.present(tab);
    }else care.hide();
    const more=extraTabs.includes(tab);
    $('#extra-tools summary').textContent=more?$('#tab-'+tab).textContent:'研究工具';
    $('#extra-tools').classList.toggle('selected',more);
    if(canEvolve&&tab==='overview')dash(active());
    if(canEvolve&&tab==='results')renderResults(active());
    if(canEvolve&&tab==='journal')renderJournal();
    if(tab==='tune'&&!tuner){
      tuner=window.SFTuner.mount($('#sf-tuner'),{
        ...hooks,data,esc,saveFile,example:params().get('demo'),date:params().get('month')||(params().get('demo')==='monthly'?data.dates.at(-1):care.date()),
        onDate:m=>{care.setDate(m);updateCare();remember();},viaStory,report,
        journal:()=>{ $('#entry-filter').value='all';$('#journal-query').value='';renderJournal();selectTab('journal');$('#journal-list').scrollIntoView({block:'center'}); },
        record:async body=>{
          if(drafts())throw Error('研究日志或策略说明仍有未保存的草稿。请先保存草稿。');
          await mutate({action:'add_entry',kind:'experiment',body});
          return !portable||available;
        }
      });
    }
    if(tab==='evolve'&&!monitor){
      monitor=window.SFMonitor.mount($('#monitor'),{
        ...hooks,data,portable,esc,api,saveFile,viaStory,example:({'classic-pair':'compare','classic-live':'live'})[params().get('demo')]||params().get('demo'),date:params().get('month')||care.date(),onDate:remember,report,
        record:async body=>{if(drafts())throw Error('研究日志或策略说明仍有草稿，请先保存。');await mutate({action:'add_entry',kind:'experiment',body});}
      });
    }
    if(tab==='tune'&&tuner){care.setDate(tuner.date());tuner.refreshMemory();}
    if(tab==='evolve'&&monitor)monitor.resize();
    updateCare();
    if(save)remember();
    const current=$('#tab-'+tab),strip=$('.tabs');
    if(current.offsetLeft<strip.scrollLeft||current.offsetLeft+current.offsetWidth>strip.scrollLeft+strip.clientWidth)
      strip.scrollLeft=Math.max(0,current.offsetLeft-10);
  }
  tabButtons.forEach(b=>{
    b.id='tab-'+b.dataset.tab;b.setAttribute('aria-controls',panelOf(b.dataset.tab));
    $('#'+panelOf(b.dataset.tab)).setAttribute('aria-labelledby',b.id);
    b.onclick=()=>{
      if(b.dataset.tab==='tune'&&tuner&&careTabs.includes(tab)&&care.date()!==tuner.date()){
        loadInTuner({month:care.date(),params:care.plan(),source:'研究员提案'});return;
      }
      navigate(b.dataset.tab);
    };
    b.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();const list=tabButtons.filter(t=>!t.hidden&&t.offsetWidth);
      const next=e.key==='Home'?0:e.key==='End'?list.length-1:(list.indexOf(b)+(e.key==='ArrowRight'?1:-1)+list.length)%list.length;
      list[next].focus();list[next].click();
    };
  });
  function renderProjects(){
    const search=$('#find-project').value.trim().toLowerCase();
    const order=['alpha_r1','five_day_reversal','twenty_day_breakout','alpha_strategy'];
    const sort=p=>order.includes(p.id)?order.indexOf(p.id):2.5;
    const matches=projects.filter(p=>(title(p)+' '+p.market).toLowerCase().includes(search)).sort((a,b)=>sort(a)-sort(b));
    $('#project-count').textContent=projects.length;
    $('#projects').innerHTML=matches.map(p=>'<button class="project-button '+(p.id===activeId?'active':'')+'" data-project="'+esc(p.id)+'" aria-pressed="'+(p.id===activeId)+'">'+
      icon(symbols[p.id==='alpha_strategy'?'book':demo(p)?'line':'folder'])+'<span><strong>'+esc(title(p))+'</strong><small>'+esc(p.market||'自建项目')+'</small></span></button>').join('')||'<p class="muted">没有匹配的策略。</p>';
    const rail=$('#projects'),item=rail.querySelector('.active');
    if(rail.clientWidth<rail.scrollWidth&&item)rail.scrollLeft+=item.getBoundingClientRect().left-rail.getBoundingClientRect().left;
  }
  function switchTo(project){
    if(!project||project===activeId||!allowLeave())return;
    activeId=project;clearDraft();dirty=false;tab='overview';viaStory=false;render();remember();status();
  }
  $('#projects').onclick=e=>switchTo(e.target.closest('[data-project]')?.dataset.project);
  $('#find-project').oninput=renderProjects;
  function spark(values){
    const lo=Math.min(...values),hi=Math.max(...values);
    const path=values.map((v,i)=>(i?'L':'M')+num(400*i/(values.length-1))+','+num(82-(v-lo)/(hi-lo||1)*76)).join('');
    return '<svg viewBox="0 0 400 90" preserveAspectRatio="none" role="img" aria-label="研究期间净值走势"><defs><linearGradient id="nav-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#285d58" stop-opacity=".19"/><stop offset="100%" stop-color="#285d58" stop-opacity=".01"/></linearGradient></defs>'+
      '<path d="M0 15H400M0 45H400M0 75H400" stroke="#7c9c91" opacity=".28" stroke-dasharray="2 4"/><path d="'+path+'L400,90H0Z" fill="url(#nav-fill)"/><path d="'+path+'" fill="none" stroke="#245956" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  }
  function performance(p){
    const t=selectData();
    const record=demo(p)?{name:'R1 · V10 组合',from:'2015-02',to:'2025-11',ret:t.cagr,mdd:t.mdd,sr:t.sharpe,nav:t.nav}:data.course[p.id];
    if(!record)return '<div class="perf no-series"><h3>'+(p.id==='alpha_strategy'?'历史档案':'研究假设')+'</h3><p>'+esc(p.context.objective||'请在策略说明中写下假设、可用数据和检验方法。')+'</p>'+
      (p.id==='alpha_strategy'?'<a class="text-link" href="'+report('legacy-alpha.html')+'">打开独立的五策略归档</a>':'<button class="text-link" data-switch="context">完善策略说明</button>')+'</div>';
    const line=demo(p)?'复合年化':'区间收益',link=demo(p)?report('alpha.html'):resultUrl(p.results[0]);
    return '<div class="perf"><div class="block-top"><span>'+esc(record.name)+' · 历史回测</span><a href="'+link+'">完整报告</a></div>'+
      '<div class="perf-stats">'+[[line,pct(record.ret)],[demo(p)?'超额夏普':'零利率夏普',num(record.sr)],['最大回撤',pct(record.mdd)]].map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>'+
      spark(record.nav)+'<div class="perf-dates"><span>'+esc(record.from)+'</span><span>'+(demo(p)?'月末净值':'日末净值')+'</span><span>'+esc(record.to)+'</span></div></div>';
  }
  const researchLinks=[
    ['资金与风险','四项预算、共同风险','budget'],['互补性','留现、重配、等风险','restore'],
    ['五日容量','固定本金与复投','five'],['执行优化','漏单与跟踪偏差','adjust'],
    ['融券压力','强制回补与期货对冲','short'],['历史留出','九个月月账回放','oos']
  ];
  function updateCare(){
    const c=care.summary(),count=$('#care-count');
    count.textContent=c.pending;count.hidden=!c.pending;
    if(!active()||!demo(active()))return;
    if(tab==='overview')drawSummary();
  }
  function drawSummary(){
    const area=$('#monthly-desk');if(!area)return;
    const c=care.summary(),x=c.obs,last=c.recent;
    const state=x.counts?x.counts+' 项预警':'例行检查';
    area.innerHTML=`<div class="desk-month-head"><div><span class="eyebrow">月末复核　/　历史回放</span><h3>${c.month} <span>·</span> ${state}</h3></div>
      <button class="text-link" data-switch="watch">查看运行监控　→</button></div>
      <div class="desk-stream">
        <button data-switch="watch"><small>当月大盘收益</small><b>${pct(x.last)}</b><span>波动放大倍数　${num(x.ratio)}×</span></button>
        <button data-switch="archive"><small>截至当月的个人实验</small><b>${c.own.length} <i>条</i></b><span>${last?'最近一笔　'+esc(last.id):'运行对照回测后自动归档'}</span></button>
        <button data-switch="review"><small>待复核与到期任务${c.showSample?' · 含示例':''}</small><b>${c.pending} <i>项</i></b><span>待复核 ${c.queued}　到期 ${c.ready}　跟踪中 ${c.active}</span></button>
      </div>
      <div class="desk-record">
        ${last?`<span>最近实验　<strong>${esc(last.month)}　${esc(last.source)}</strong>　${last.result.passed?'通过初筛':'未通过初筛'}</span><button class="text-link" data-open-trial="${esc(last.id)}">查看实验与复核 →</button>`:
        `<span>${c.showSample?'教学示例已开启，审批意见均为模拟。':'还没有个人实验。可先用教学案例了解复核流程。'}</span><button class="text-link" data-examples>${c.showSample?'隐藏教学示例':'显示教学示例'}</button>`}
      </div>`;
  }
  function dash(p){
    const todo=p.entries.filter(e=>e.kind==='todo'&&!e.done),recent=p.entries.slice(-3).reverse();
    const resume=demo(p)?
      `<div class="resume">
       <div class="block-top"><span>${icon(symbols.cycle)}　组合维护</span><small>V10 · 历史月账</small></div>
       <h3>检验一次仓位调整</h3><p>改动大盘、现金或子策略预算，用同一段历史核对回撤、波动率和两档交易成本。</p>
       <div class="resume-links"><button class="button gold" data-tune-current>进入策略调优　→</button><button data-switch="evolve">单参数实验</button></div>
       <div class="resume-references"><button data-switch="memory">查找历史依据</button><button data-switch="archive">复算旧实验</button></div></div>`:
      '<div class="resume"><div class="block-top">'+icon(symbols.log)+' 下一项研究</div><h3>需要核对什么？</h3><p>'+esc(p.context.open_questions||'把还不确定的假设写下来，设置对照组和验收标准。')+'</p><button class="button gold" data-draft="experiment">设计对照实验</button></div>';
    const actions=demo(p)?'<a href="'+report('portfolio.html')+'">策略详解</a><a href="'+report('evaluation.html#view=budget')+'">策略评价</a>':p.id==='alpha_strategy'?'<a href="'+report('capacity.html')+'">历史扩资评审</a>':'';
    const thoughts=demo(p)?[
      '对齐留出期月账，复核 2026 年 2 月后的证券映射。',
      '用原订单金额检查五日覆盖，分开记录固定本金和复投档位。',
      '补充券源证据，复核强制回补后的风险敞口。']:[p.context.open_questions||'预先明确实验区间、基准和失败条件。'];
    const quick=researchLinks.slice(0,4).map(([name,desc,key],i)=>
      '<a href="'+report('evaluation.html#view='+key)+'">'+icon(symbols[['columns','line','flask','cycle'][i]])+
      '<span><b>'+name+'</b><small>'+desc+'</small></span></a>').join('');
    const taskBox='<div class="desk-block tasks"><div class="block-top"><h3>研究待办 <small>'+todo.length+'</small></h3><button class="text-link" data-draft="todo">新增待办</button></div>'+
      (todo.length?todo.slice(0,4).map(e=>'<label><input type="checkbox" data-task="'+esc(e.id)+'"><span>'+esc(e.body)+'</span></label>').join('')+
      (todo.length>4?'<button class="text-link" data-switch="journal">在日志查看全部</button>':''):
      '<p class="muted">可选的复核事项，点击加入待办。</p>'+thoughts.filter(t=>!p.entries.some(e=>e.kind==='todo'&&e.body===t)).map(t=>'<button class="suggestion" data-suggest="'+esc(t)+'"><span>＋</span>'+esc(t)+'</button>').join(''))+'</div>';
    const log='<div class="desk-block ongoing"><div class="block-top"><h3>近期记录</h3><button class="text-link" data-switch="journal">研究日志</button></div>'+
      (recent.length?recent.map(e=>'<article><small>'+kinds[e.kind]+'　'+esc(dates(e.created_at))+'</small><p>'+esc(e.body)+'</p></article>').join(''):
       '<p class="muted">保存一条实验记录，便于下次复盘。</p>')+'</div>';
    const head=demo(p)?`<div class="r1-desk-header"><div><div class="eyebrow">美股多空　/　四策略组合　/　${esc(data.meta.commit.slice(0,8))}</div><h1>ALPHA R1 研究工作台</h1></div>
      <div><button class="text-link" id="desk-guide">操作指引</button><a class="button" href="${report('portfolio.html#present')}">九页策略汇报　↗</a></div></div>`:'';
    $('#dash').innerHTML=head+'<div class="dash-top">'+performance(p)+resume+'</div>'+
      '<div class="desk-links">'+actions+'<button data-switch="context">策略说明</button><button data-switch="versions">版本对照 · '+p.versions.length+'</button><button data-switch="results">资料与报告 · '+p.results.length+'</button>'+
      (projectSource(p)?'<a target="_blank" rel="noopener" href="'+esc(safeLink(projectSource(p)))+'">研究来源</a>':'')+'</div>'+
      (demo(p)?'<div class="desk-block" id="monthly-desk"></div>':'')+
      '<div class="dash-lower"><div class="desk-block"><div class="block-top"><h3>'+(demo(p)?'组合实验':'研究设定')+'</h3><button class="text-link" data-switch="results">全部报告</button></div>'+
      (demo(p)?'<div class="quick-research">'+quick+'</div>':'<p>'+esc(p.context.objective||'在策略说明中记录项目目标。')+'</p>')+
      '<div class="continuity"><div class="block-top"><h3>接续第六讲</h3><a class="text-link" href="'+report('evolution.html')+'">查看筛选记录</a></div>'+
      '<p>因子改进实验在三轮里提出 9 个候选，只保留 1 个。把同样的“提出、验证、再筛选”用到组合维护中。</p></div></div><div>'+taskBox+log+'</div></div>';
    if(demo(p)){$('#desk-guide').onclick=()=>{navigate('watch');care.help();};drawSummary();}
  }

  function renderContext(p){
    $('#context-fields').innerHTML=Object.entries(fields).map(([k,label])=>'<label class="field"><span>'+label+'</span><textarea id="context-'+k+'" rows="5" maxlength="20000">'+esc(p.context[k])+'</textarea></label>').join('');
    $('#context-reason').value='';
    $('#context-form').oninput=()=>{
      dirty=Object.keys(fields).some(k=>$('#context-'+k).value!==active().context[k]);
      status(dirty?'策略说明有尚未保存的修改':'');
    };
  }
  function taskLink(body){
    if(demo(active())){
      const matches=[...new Set(body.match(/\bE-[A-F0-9]{8,10}\b/g)||[])];
      const rows=care.summary().own;
      const links=matches.filter(id=>rows.some(r=>r.id===id));
      if(links.length)return links.slice(0,3).map(id=>`<button type="button" class="text-link" data-open-trial="${id}">复核 ${id}</button>`).join(' ');
    }
    const m=body.match(/evaluation\.html#([a-zA-Z0-9_=&.-]+)/);
    return m?'<a class="text-link" href="'+esc(report('evaluation.html#'+m[1]))+'">重看实验</a>':'';
  }
  function renderJournal(){
    const p=active(),query=$('#journal-query').value.toLowerCase().trim(),filter=$('#entry-filter').value;
    const entries=p.entries.filter(e=>(filter==='all'||e.kind===filter)&&e.body.toLowerCase().includes(query)).slice().reverse();
    $('#journal-list').innerHTML=entries.length?entries.map(e=>'<article class="entry-card '+(e.done?'done':'')+'"><div class="entry-meta"><span class="entry-kind">'+
      kinds[e.kind]+'</span><time>'+esc(dates(e.created_at))+'</time><span>r'+Number(e.context_revision)+'</span>'+taskLink(e.body)+
      (e.kind==='todo'?'<button class="text-link" data-task="'+esc(e.id)+'">'+(e.done?'重新打开':'标记完成')+'</button>':'')+
      '</div><div class="entry-body">'+esc(e.body)+'</div></article>').join(''):'<div class="empty-note">没有匹配的记录。</div>';
    const changes=p.history.filter(h=>h.action==='save_context').slice().reverse();
    $('#change-history').innerHTML=changes.map(h=>'<article><small>'+esc(dates(h.created_at))+'</small><p>'+esc(h.reason||'更新说明')+'</p>'+
        Object.entries(h.changes).map(([k,t])=>'<details><summary>'+esc(fields[k])+'</summary><div class="diff"><p>'+esc(t.before)+'</p><p>'+esc(t.after)+'</p></div></details>').join('')+'</article>').join('')||'<p>暂无修改记录。</p>';
  }
  function renderVersions(p){
    const choices=p.versions.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.id+' · '+v.title)+'</option>').join('');
    const box=$('#compare-versions');
    box.innerHTML=choices?'<div class="diff-pick"><label>起始版本<select id="before-version">'+choices+'</select></label><label>对照版本<select id="after-version"><option value="current">当前说明</option>'+choices+'</select></label></div><div id="version-diff"></div>':'';
    if(choices){
      const ctx=v=>v==='current'?p.context:p.versions.find(item=>item.id===v).context;
      const compare=()=>{
        const left=ctx($('#before-version').value),right=ctx($('#after-version').value);
        const different=Object.entries(fields).filter(([k])=>left[k]!==right[k]);
        $('#version-diff').innerHTML=different.length?different.map(([k,n])=>'<h4>'+n+'</h4><div class="diff"><p><small>修改前</small>'+esc(left[k]||'未填写')+'</p><p><small>修改后</small>'+esc(right[k]||'未填写')+'</p></div>').join(''):'<div class="diff-equal">六项策略说明一致。版本仅记录设定，验证结果另行关联。</div>';
      };
      $('#before-version').value=p.versions.at(-1).id;
      $('#before-version').onchange=$('#after-version').onchange=compare;compare();
    }
    $('#version-list').innerHTML=p.versions.slice().reverse().map(v=>'<article class="version-card"><div><small>'+esc(v.id)+'　·　'+esc(dates(v.created_at))+'</small><h4>'+esc(v.title)+'</h4><p>'+esc(v.reason)+'</p></div><button class="button" data-version="'+esc(v.id)+'">查看版本</button></article>').join('')||'<p class="empty-note">保存第一份版本后，可以把它与当前设定逐项对照。</p>';
  }
  function renderResults(p){
    $('#report-bridge').innerHTML=demo(p)?`<div class="report-bridge"><a class="button solid" href="${report('portfolio.html#present')}">演示九页汇报 ↗</a><span>在 <button class="text-link" data-tune-current>策略调优</button> 中运行 R1 对照回测，在 <button class="text-link" data-switch="archive">实验台账</button> 中复核结果。</span></div>`:'';
    const result=(name,desc,tag,url)=>'<article class="result-card"><div><small>'+esc(tag)+'</small><h4>'+esc(name)+'</h4><p>'+esc(desc)+'</p></div><a class="button" href="'+esc(url)+'" target="_blank" rel="noopener">打开</a></article>';
    $('#result-list').innerHTML=p.results.slice().reverse().map(r=>result(r.title,r.summary||'无附加说明',
      r.kind==='manual_link'?'手动关联 · 未核验 · r'+r.context_revision:r.kind==='imported'?'随项目提供的报告 · '+(r.source_ref||'').slice(0,8):'课程报告',resultUrl(r))).join('')||'<p class="empty-note">尚未关联结果。可以从已经完成的报告开始登记。</p>';
    $('#course-ledger').innerHTML=(demo(p)?'<h3>组合评价</h3><div class="quick-research">'+researchLinks.map(([s,m,k])=>'<a href="'+report('evaluation.html#view='+k)+'">'+icon(symbols.flask)+'<span><b>'+s+'</b><small>'+m+'</small></span></a>').join('')+'</div>':'')+
      '<h3>课程实验</h3>'+courses.map(c=>result(c[1],c[4],portable?'已保存的课程材料':'穿石实验室',courseURL(c))).join('');
  }
  function render(){
    const p=active();if(!p)return;
    renderProjects();$('#project-title').textContent=title(p);
    $('#project-market').textContent=p.market||'自建策略';
    $('#project-meta').textContent='修订 r'+p.revision+'　 /　'+dates(p.updated_at)+(p.source_ref?'　 /　'+p.source_ref.slice(0,8):'');
    dash(p);renderContext(p);renderJournal();renderVersions(p);renderResults(p);selectTab(tab,false);
  }
  const dialog=$('#workspace-dialog');
  function showDialog(title,html){
    $('#dialog-title').textContent=title;$('#dialog-body').innerHTML=html;$('#dialog-status').textContent='';
    dialog.showModal();
  }
  const close=()=>{if(!busy)dialog.close();};
  $('#close-dialog').onclick=close;
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  $('#care-help').onclick=()=>{navigate('watch');care.help();};
  document.addEventListener('click',e=>{if(!e.target.closest('#extra-tools'))$('#extra-tools').open=false;});
  $('#extra-tools').addEventListener('keydown',e=>{if(e.key==='Escape'){$('#extra-tools').open=false;$('#extra-tools summary').focus();}});
  $('#r1-brief').onclick=()=>$('#brief').click();
  $('#r1-note').onclick=()=>$('#quick-entry').click();
  $('#r1-select').onclick=()=>{
    showDialog('切换策略项目','<div class="project-list">'+projects.map(p=>'<button class="project-button" data-choose="'+esc(p.id)+'"><span><strong>'+esc(title(p))+'</strong><small>'+esc(p.market)+'</small></span></button>').join('')+'</div><button class="button" id="r1-add">＋ 新建策略</button><div class="course-links"><div class="side-label">课程实验</div><div id="r1-class">'+$('#course-links').innerHTML+'</div></div>');
    for(const b of $$('#dialog-body [data-choose]'))b.onclick=()=>{close();switchTo(b.dataset.choose);};
    $('#r1-add').onclick=()=>{close();$('#new-project').click();};
  };
  function editor(name,id,fields,button,submit,description=''){
    const body=fields.map(([key,label,n,required,large])=>'<label class="field"><span>'+label+'</span>'+
      (large?'<textarea rows="4" ':'<input ')+'name="'+key+'" maxlength="'+n+'" '+(required?'required':'')+'>'+(large?'</textarea>':'')+'</label>').join('');
    showDialog(name,'<p class="muted">'+description+'</p><form id="'+id+'">'+body+'<button class="button solid" type="submit">'+button+'</button></form>');
    $('#'+id).onsubmit=async e=>{
      e.preventDefault();if(busy)return;
      const args=Object.fromEntries(new FormData(e.target));$('#dialog-status').textContent='';
      try{await submit(args);close();}catch(err){$('#dialog-status').textContent=err.message;}
    };
  }
  $('#new-project').onclick=()=>{
    if(!allowLeave())return;
    editor('新建策略项目','create-form',[['title','策略名称',120,true],['market','市场与方向',80],['objective','这个策略想解决什么问题？',20000,false,true]],'创建项目',async a=>{
      busy=true;
      try{
        const p=await (portable?exclusive(()=>{
          if(!a.title.trim())throw Error('请填写策略名称。');
          const stamp=dateNow();
          return putCopy({id:'strategy_'+uid(),title:a.title.trim(),market:a.market,revision:0,updated_at:stamp,created_at:stamp,source_url:'',source_ref:'',
            context:Object.fromEntries(Object.keys(fields).map(k=>[k,k==='objective'?a.objective:''])),versions:[],history:[],results:[],entries:[]});
        }):api('/api/strategies',a));
        update(p);activeId=p.id;tab='context';clearDraft();dirty=false;$('#find-project').value='';render();remember();status('新项目已建立。');
      }finally{busy=false;}
    });
  };
  $('#new-version').onclick=()=>{
    if(dirty)return status('请先保存说明，再创建版本。',true);
    editor('保存上下文版本','version-form',[['title','版本名称',120,true],['reason','保留这个版本的理由',4000,true,true]],'保存版本',
      a=>mutate({action:'snapshot',...a}),'保留六项策略说明。代码与回测结果需要独立验证。');
  };
  $('#attach-result').onclick=()=>{
    if(dirty)return status('请先保存说明，再关联结果。',true);
    editor('关联实验或报告','result-form',[['title','结果名称',120,true],['url','报告地址（https 或 /reports/ 路径）',2000,true],['summary','版本、区间和主要发现',4000,false,true]],'关联结果',a=>mutate({action:'attach_result',...a}),'手动关联的链接将标记为未核验。');
  };
  $('#context-form').onsubmit=async e=>{
    e.preventDefault();
    const context=Object.fromEntries(Object.keys(fields).map(k=>[k,$('#context-'+k).value]));
    try{await mutate({action:'save_context',context,reason:$('#context-reason').value||'更新策略说明'});}catch(err){status(err.message,true);}
  };
  $('#entry-form').onsubmit=async e=>{
    e.preventDefault();
    const kind=$('#entry-kind').value,body=$('#entry-body').value;
    try{await mutate({action:'add_entry',kind,body});clearDraft();renderJournal();}catch(err){status(err.message,true);}
  };
  $('#entry-filter').onchange=$('#journal-query').oninput=renderJournal;
  function draft(kind='note',content=''){
    if(!$('#entry-body').value.trim()){$('#entry-kind').value=kind;$('#entry-body').value=content;}
    selectTab('journal');$('#entry-body').focus();
  }
  $('#quick-entry').onclick=()=>draft();
  $('#template').onclick=()=>{
    const templates={experiment:['研究假设','只改变的参数','比较区间与基准','验收标准','观察结果','保留或否决的理由'],decision:['拟议改动','支持证据','最强反例','最终决定'],todo:['需要验证的事项','完成标准'],note:['观察','问题','下一步']};
    const box=$('#entry-body');box.value+=(box.value?'\n\n':'')+templates[$('#entry-kind').value].join('\n\n');box.focus();
  };
  $('.workspace-main').addEventListener('click',async e=>{
    const b=e.target.closest('button,input[type=checkbox]');if(!b||busy)return;
    if(b.dataset.switch)navigate(b.dataset.switch);
    if(b.dataset.openTrial)care.openRecord(b.dataset.openTrial);
    if(b.hasAttribute('data-tune-current')){if(tuner&&tuner.date()===care.date())navigate('tune');else loadInTuner({month:care.date(),params:care.plan(),source:'研究员提案'});}
    if(b.hasAttribute('data-examples')){care.viewSample();dash(active());}
    if(b.dataset.draft)draft(b.dataset.draft);
    if(b.dataset.version){
      const v=active().versions.find(t=>t.id===b.dataset.version);
      showDialog(v.id+' · '+v.title,'<p class="muted">'+esc(v.reason)+'</p>'+Object.entries(fields).map(([k,label])=>'<h3>'+label+'</h3><p class="version-context">'+esc(v.context[k]||'未填写')+'</p>').join(''));
    }
    try{
      if(b.dataset.suggest)await mutate({action:'add_entry',kind:'todo',body:b.dataset.suggest});
      if(b.dataset.task)await mutate({action:'toggle_task',entry_id:b.dataset.task});
    }catch(err){if(b.matches('input'))b.checked=!b.checked;status(err.message,true);}
  });
  function briefText(){
    const p=active(),tail=p.versions.at(-1);
    const out=['# '+title(p),'市场　'+p.market+'　 /　修订 r'+p.revision+'　 /　'+p.updated_at,
      '来源　'+(reportLink(projectSource(p))||'本机研究')+' '+(p.source_ref||''),
      '## 下一步',...p.entries.filter(e=>e.kind==='todo'&&!e.done).map(e=>'- [ ] '+e.body),
      p.context.open_questions||'尚未登记待验证的问题。'];
    if(demo(p))out.push('## 已保存基线','R1 · '+String(data.meta.commit).slice(0,7)+' · 2015.02–2025.11 · 单边 10 bp。V10 复合年化 7.66%，年化波动 3.02%，月末最大回撤 −1.51%，超额夏普 1.80。历史开发样本。2026 回放单列，临时证券映射待核。');
    if(demo(p))out.push('## 调优实验与复核',care.handoff());
    if(tail){
      const changed=Object.keys(fields).filter(k=>tail.context[k]!==p.context[k]).map(k=>fields[k]);
      out.push('## 相对 '+tail.id+' 的变更',changed.length?changed.join('、'):'六项说明一致。');
    }
    for(const [k,label] of Object.entries(fields))if(k!=='open_questions')out.push('## '+label,p.context[k]||'尚未填写');
    out.push('## 研究日志',...p.entries.slice().reverse().map(e=>'- '+kinds[e.kind]+(e.kind==='todo'?(e.done?'（已完成）':'（待办）'):'')+'　'+e.created_at+'\n  '+e.body.replace(/\n/g,'\n  ')),
      '## 上下文版本',...p.versions.map(v=>'- '+v.id+' '+v.title+'　'+v.reason),
      '## 已关联结果',...p.results.map(r=>'- '+r.title+'　'+resultUrl(r)+'\n  '+(r.summary||'')+(r.kind==='manual_link'?'（未核验）':'')),
      '## 交接要求','请先确认数据可得时点与费用口径，逐项指出缺失的证据。一次只提一个可证伪的实验，写清楚比较对象、评价区间和拒绝条件。');
    return out.join('\n\n');
  }
  function exportContext(){
    if(drafts())return status('请先保存草稿，简报只包含已保存的材料。',true);
    saveFile(briefText(),'stoneflow-'+activeId+'-context.md');
  }
  $('#export-context').onclick=exportContext;
  $('#brief').onclick=()=>{
    if(drafts())return status('请先保存草稿，再生成交接简报。',true);
    showDialog('研究交接简报','<p class="muted">根据当前项目生成，可交给同学或 AI 复核。仅在此设备整理，请在分享前检查内容。</p><textarea id="prepared" aria-label="交接简报" rows="14" readonly></textarea><div class="brief-actions"><button id="brief-download" class="button">导出 Markdown</button><button id="copy-brief" class="button solid">复制简报</button></div>');
    $('#prepared').value=briefText();$('#brief-download').onclick=exportContext;
    $('#copy-brief').onclick=async()=>{
      try{await navigator.clipboard.writeText($('#prepared').value);$('#dialog-status').textContent='已复制，可粘贴到研究对话。';}
      catch{$('#prepared').select();$('#dialog-status').textContent='已选中内容，按 ⌘C 或 Ctrl+C 复制。';}
    };
  };
  function capture(token){
    if(!token||token.length>230||!/^[A-Za-z0-9_=&.-]+$/.test(token))return '';
    const q=new URLSearchParams(token),key=q.get('view'),lab=window.StoneLab.describe(key,q.get('case'));
    const url=href=>'\n回看实验　evaluation.html#'+href;
    if(lab)return '【'+lab.name+'】'+lab.scope+'　'+lab.period+'\n'+lab.text+'\n'+lab.caption+'\n来源　'+lab.ref+url(lab.hash);
    const name=q.get('account')==='V0'?'V0':'V10',oos=q.get('sample')==='oos', source=oos?data.oos:data;
    const get=(bp,policy='full',drop=null)=>source.plans.find(p=>p.account===name&&p.bp===bp&&p.policy===policy&&p.drop===drop);
    let summary='';
    if(oos)summary='【历史留出】2026.01–09　'+name+' 10 bp 累计 '+pct(get(10).total)+'，20 bp 累计 '+pct(get(20).total)+'。2–9 月使用临时证券映射。';
    else if(key==='cost')summary='【费用压力】'+name+' 单边费率从 10 升至 20 bp，复合年化由 '+pct(get(10).cagr)+' 变为 '+pct(get(20).cagr)+'。';
    else if(key==='capacity'){
      const row=data.oos.capacity.find(r=>String(r.aum)===q.get('aum'));
      if(!row)return '';
      summary='【V0 订单参与率】2026.01–09 账户 '+num(row.aum/10000,0)+' 万美元。超过 5% 参与率的金额占 '+pct(row.notional_over_5pct/row.gross_notional)+'。不代表实际容量。';
    }else if(data.exhibits.sleeves.includes(q.get('drop'))){
      const leg=q.get('drop'),bp=q.get('bp')==='20'?20:10,a=get(bp),b=get(bp,'iv',leg),c=get(bp,'cash',leg);
      summary='【移除实验】'+name+' · '+bp+' bp · 移除 '+leg+'。完整、留现、重配的复合年化分别为 '+[a,c,b].map(v=>pct(v.cagr)).join('、')+'，月末最大回撤分别为 '+[a,c,b].map(v=>pct(v.mdd)).join('、')+'。';
    }
    return summary?summary+'\n来源　R1 月账 '+String(data.meta.commit).slice(0,7)+url(token):'';
  }
  function loadRequest(){
    const state=params(),id=state.get('project');
    activeId=projects.some(p=>p.id===id)?id:projects.some(p=>demo(p))?'alpha_r1':projects[0].id;
    tab=state.get('tab')||'overview';
    if(demo(active()))care.setDate(state.get('month'));
    if(tab==='evolve' && [null,'live','compare','monthly'].includes(state.get('demo')))tab='tune';
    viaStory=state.get('via')==='story';clearDraft();dirty=false;render();status();
    if(demo(active())&&state.has('from')){
      const content=capture(state.get('from'));if(content){draft('experiment',content);status('实验结果已带入。确认内容后点击「添加记录」。');}
    }
    remember();
  }
  window.addEventListener('beforeunload',event=>{if(drafts()||tuner?.unsaved()){event.preventDefault();event.returnValue='';}});
  window.addEventListener('hashchange',()=>{
    // A second deep link can navigate within the same document. Unlike switching
    // tabs, it requests a specific experiment and must not reuse stale inputs.
    const request=params();
    if(!allowLeave()){remember();return;}
    const tuning=request.get('tab')==='tune'||(request.get('tab')==='evolve'&&[null,'live','compare','monthly'].includes(request.get('demo')));
    if(tuner && tuning &&
       (request.has('demo')||request.has('month'))){
      if(!tuner.guardReset()){remember();return;}
      const root=$('#sf-tuner');root.replaceWith(root.cloneNode(false));tuner=null;
    }
    if(monitor && !tuning && request.get('tab')==='evolve' &&
       (request.has('demo') || request.has('month')) &&
       (!request.has('project') || request.get('project')==='alpha_r1')){
      if(!monitor.guardReset()){remember();return;}
      // Replace the mount point so previous input/click listeners cannot run twice.
      const root=$('#monitor');
      root.replaceWith(root.cloneNode(false));
      monitor=null;
    }
    loadRequest();
  });
  async function start(){
    try{
      if(portable){
        const originals=JSON.parse(seed.textContent);
        try{localStorage.getItem(storeId);}catch{available=false;}
        const copies=getCopies();
        projects=[...originals.map(p=>copies[p.id]||p),...Object.values(copies).filter(p=>!originals.some(o=>o.id===p.id))];
      }else projects=await api('/api/strategies');
      $('#mode-badge').textContent=portable?(available?'浏览器副本':'临时副本'):'本机工作区';
      $('#storage-note').textContent=$('#save-place').textContent=portable?(available?'修改只保存在当前浏览器，不会同步给其他人。':'此浏览器未启用存储，关闭页面前请导出。'):'写入本机项目文件，不随网页发布。';
      $('#course-links').innerHTML=courses.map(c=>'<a href="'+courseURL(c)+'">'+icon(symbols[c[0]])+c[1]+'</a>').join('');
      loadRequest();
    }catch(err){status('工作台暂不可用，'+err.message,true);$('#project-title').textContent='项目未载入';$('#projects').innerHTML='<p>请检查本机服务或浏览器存储。</p>';}
  }
  start();
})();
