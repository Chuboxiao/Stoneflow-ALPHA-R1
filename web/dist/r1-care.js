/* The R1 workspace provides the monthly data, the navigation and a shared tuner. */
window.SFCare={mount(host,opt){
'use strict';
const root=host.attachShadow({mode:'open'}),data=opt.data;
root.append(document.getElementById('care-shell').content.cloneNode(true));
const A=SFAllocation,L=SFLedger,W=SFWatch,E=StoneEngine,months=data.dates.slice(36),version=data.meta.commit.slice(0,8);
const $=q=>root.querySelector(q), $$=q=>Array.from(root.querySelectorAll(q));
const drawer=$('#drawer');
const h=s=>String(s??'').replace(/[<>"'&]/g,k=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[k]));
const number=(n,d=2)=>n==null?'—':n.toFixed(d).replace('-','−');
const pct=n=>n==null?'—':number(100*n)+'%';
const delta=n=>(n>0?'+':'')+number(n*100)+' 个百分点';
const formatMonth=s=>s.slice(0,4)+' 年 '+Number(s.slice(5))+' 月';
const svgs={
  arrow:'M4 12h16m-6-6 6 6-6 6', next:'m9 6 6 6-6 6',prev:'m15 6-6 6 6 6',expand:'m6 9 6 6 6-6',close:'M5 5l14 14m0-14L5 19',
  plus:'M4 12h16M12 4v16',calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',tick:'M5 12l5 5L20 6',
  book:'M3 5q4-2 9 1 5-3 9-1v14q-4-2-9 1-5-3-9-1zM12 6v14',
  copy:'M9 8h11v13H9zM5 16H3V3h11v2',download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',upload:'M4 15v5h16v-5M12 3v12m-5-7 5-5 5 5',
  run:'M6 4v16l13-8z',history:'M4 11a8 8 0 1 1 2 7M4 4v7h7M12 8v5l3 2',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 21v-2a7 5 0 0 1 14 0v2',
  play:'M4 20V4m3 11 4-5 4 3 6-8M3 20h18',alert:'M12 3l10 18H2zM12 10v4m0 3v.2',
  help:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18M9 10a3 3 0 1 1 4.5 2.5c-1.2.7-1.5 1-1.5 1.8M12 17v.1',
  stack:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  spark:'M10 3c1.3 6.7 2.4 7.8 9 9-6.6 1.2-7.7 2.3-9 9-1.3-6.7-2.4-7.8-9-9 6.6-1.2 7.7-2.3 9-9ZM19 2v5m-2.5-2.5h5M20 17v4m-2-2h4',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',save:'M5 3h14v18l-7-5-7 5z',
  search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l5 5',switch:'M3 8h17l-4-4M21 16H4l4 4'
};
const ic=(k,n=17)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${svgs[k]}"/></svg>`;
const btn=(a,t,c='btn',off=false,other='')=>`<button type="button" class="${c}" data-act="${h(a)}" ${off?'disabled':''} ${other}>${t}</button>`;
const option=(v,text,sel)=>`<option value="${h(v)}" ${v===sel?'selected':''}>${h(text)}</option>`;
const tag=(t,c='')=>`<span class="tag ${c}">${h(t)}</span>`;
const now=()=>new Date().toISOString();
const actor1='研究员', actor2='复核人', types={draft:'已归档',pending:'待复核',approved:'验证中',declined:'已驳回',closed:'已结案'};
const acts={submit:'提交复核',approve:'同意验证',decline:'驳回方案',finish:'验证结案'};
const statusByAction={submit:'pending',approve:'approved',decline:'declined',finish:'closed'};
const sleeves={none:'全部保留',core:'核心动量',ibes:'盈利预期修正',issuance:'净股权发行',ipca:'OLS + IPCA6'};

const features=['大盘月收益','波动放大倍数','V10 当前回撤','近一年相对现金'];
const details=['预警线 ≤ −8%','近 6 月 / 此前 24 月 ≥ 1.5','月末回撤 ≤ −1%','收益差 ≤ 0 个百分点'];
const reasonLabels=['最大回撤加深','年化波动上升','净收益落后超限','高费率下收益落后超限'];
const failSummary=r=>r.passed?'四项初筛均通过':r.checks.flatMap(([,pass],i)=>pass?[]:[reasonLabels[i]]).join('、');
const compact=p=>[p.weight!==10?'大盘调至 '+p.weight+'%':'',p.cash?'增加 '+p.cash+'% 现金':'',p.drop==='none'?'':'暂停'+sleeves[p.drop]+(p.policy==='iv'?'并重配':'并留现')].filter(Boolean).join(' · ')||'保持 V10';
const spec=p=>'主动组合 '+(100-p.weight-p.cash)+'%　大盘 '+p.weight+'%　额外现金 '+p.cash+'%';
const dateAfter=(m,n)=>data.dates[data.dates.indexOf(m)+n];
const exTag=r=>r.sample?tag('示例','stone'):'';
const dayTime=(month,t)=>month+'-28T08:0'+t+':00Z';
function fixtures(){
  function example(id,m,p,why,steps){
    let r=L.create(data,{id,month:m,params:{...A.base,...p},source:'教学示例',hypothesis:why,author:actor1,sample:true,createdAt:dayTime(m,0)});
    for(const [i,[action,reason]] of steps.entries())r=L.advance(r,{action,actor:i?actor2:actor1,reason,month:m,at:dayTime(m,i+1)});
    return r;
  }
  return [
    example('S01','2019-08',{cash:5},'额外保留 5% 现金，观察能否降低组合风险。',[['submit','两档成本下收益损失均在限度内，申请继续观察。'],['approve','四项初筛均通过。保留 V10 作为基准，另看随后六个月。']]),
    example('S02','2019-12',{weight:5},'将美股大盘从 10% 降至 5%，检验回撤能否减轻。',[['submit','波动率下降，但回撤和收益结果不理想。请复核是否保留原方案。'],['decline','最大回撤由 −1.11% 加深至 −1.26%，两档成本下累计收益均落后超 1 个百分点。保留 V10。']]),
    example('S03','2020-02',{cash:5},'保持大盘权重，额外留出 5% 现金。',[['submit','近期风险表现有变化，四项初筛均通过。申请按新时点进行六个月验证。']])
  ];
}
const key='stoneflow.lifecycle.r1.demo.v1', settingsKey=key+'.prefs';
let month='2020-03',actor=actor1,page='home',showSample=false,chartMode='nav',filter='all',search='',plan={...A.base,weight:5},source='研究员提案';
let records=fixtures(),persist=true,snapshot=null,damaged=false,obs,days,items,ready,queued,currentId='',queuedImport=null,currentMessage;
const pages={home:'运行监控',archive:'实验台账',memory:'研究记忆',review:'决策队列'};
const badge=r=>tag(readyFor(r)?'待结案':types[r.status],readyFor(r)?'pending':r.status);
const approval=r=>r.events.find(e=>e.action==='approve');
const readyFor=r=>r.status==='approved'&&dateAfter(approval(r).month,6)<=month;
const signature=r=>JSON.stringify([r.month,r.params.weight,r.params.cash,r.params.drop,r.params.policy]);
function checkList(input){
  if(!Array.isArray(input)||input.length>500)throw Error('记录数量超出离线版范围。');
  const used=new Set();
  return input.map(raw=>{
    const r=L.verify(data,raw);
    if(!/^[A-Za-z0-9_-]{1,60}$/.test(r.id)||used.has(r.id)||r.author!==actor1||!r.events.every(e=>e.actor===(e.action==='submit'?actor1:actor2)))throw Error('编号重复，或角色与演练设置不符。');
    used.add(r.id);return r;
  });
}
function load(){
  try{
    snapshot=localStorage.getItem(key);
    if(snapshot!==null){
      try{records=checkList(JSON.parse(snapshot));}
      catch{damaged=true;persist=false;}
    }
    const p=JSON.parse(localStorage.getItem(settingsKey)||'{}');
    if(months.includes(p.month))month=p.month;
    if(typeof p.showSample==='boolean')showSample=p.showSample;
    if(p.plan){try{plan=A.check(p.plan);}catch{/* Ignore obsolete display preferences. */}}
    if([actor1,actor2].includes(p.actor))actor=p.actor;
  }catch{persist=false;}
}
function write(next){
  if(next.length>500)throw Error('离线版已存满 500 条。请先导出记录。');
  if(persist){
    if(snapshot!==localStorage.getItem(key))throw Error('另一个窗口已更新记录。请刷新后再试，当前操作未写入。');
    const json=JSON.stringify(next);
    try{localStorage.setItem(key,json);snapshot=json;}catch{throw Error('无法写入当前浏览器。请先导出已有记录并检查存储空间。');}
  }
  records=next;
}
function prefs(){
  try{localStorage.setItem(settingsKey,JSON.stringify({month,actor,showSample,plan}));}catch{}
}
function viewAt(r,asOf=month){
  const events=r.events.filter(e=>e.month<=asOf);
  return {...r,events,status:statusByAction[events.at(-1)?.action]||'draft'};
}
function refresh(){
  obs=W.scan(data,month);days=W.timeline(data,month);
  items=records.filter(r=>r.month<=month&&(showSample||!r.sample)).map(r=>viewAt(r))
    .sort((a,b)=>b.month.localeCompare(a.month)||Number(a.sample)-Number(b.sample)||String(b.createdAt).localeCompare(String(a.createdAt)));
  ready=items.filter(readyFor);queued=items.filter(r=>r.status==='pending');
}
function tip(txt){
  clearTimeout(currentMessage);
  const el=drawer.open?$('#drawerStatus'):$('#toast');
  el.textContent=txt;el.classList.add('show');
  currentMessage=setTimeout(()=>el.classList.remove('show'),3500);
}
function download(file,t,type='application/json'){
  const url=URL.createObjectURL(new Blob([t],{type:type+';charset=utf-8'}));
  const a=document.createElement('a');a.download=file;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function pageShell(){
  $('#foot').innerHTML=`<div>${ic('lock',14)} ${persist?'保存在当前浏览器':'临时会话'}　·　单机角色演练　·　仅历史研究</div>
    <div>${btn('sample',showSample?'隐藏示例':'显示示例','link')}${btn('sources','资料来源 · '+version,'link')}${btn('file',ic('download',15)+'导入与导出','link')}</div>`;
}
function top(){
  const mIndex=months.indexOf(month);
  const title=pages[page];
  const text={home:'美股多空　/　V10 基准　/　月度复核',archive:'每次回测自动保存参数、数据版本和初筛结论。',memory:'用过往实验检验本月假设，再把证据交给 AI。',review:'研究员提交，复核人决定是否进入六个月验证。'}[page];
  return `<div class="pagehead">
  <div><div class="eyebrow"><span>ALPHA R1</span><i></i>${text}</div>
  <h1>${title}</h1></div>
  <div class="actions"><div class="datebox">${btn('prev',ic('prev'),'sq',!mIndex,'aria-label="上一个月"')}<label>${ic('calendar')}<select id="date" aria-label="历史回放月份">${months.slice().reverse().map(v=>option(v,v,month)).join('')}</select>${ic('expand',14)}</label>${btn('next',ic('next'),'sq',mIndex===months.length-1,'aria-label="下一个月"')}</div>
  ${page==='archive'?btn('file',ic('download')+'导入与导出'):''}
  ${page==='review'?btn('role',ic('switch')+'切换角色','btn primary'):btn('new',ic('arrow')+(page==='memory'?'带入策略调优':'发起调优'),'btn primary')}</div></div>`;
}
function render(){
  refresh();prefs();pageShell();
  $('#main').innerHTML=(persist?'':`<p class="notice">${damaged?'本机旧档校验失败，已保留原数据。':'浏览器存储不可用。'}本次记录只在当前页有效，离开前请导出。</p>`)+
    top()+(page==='home'?'':`<div class="pilotline"><span>历史回放 · ${month}</span><span>${items.filter(r=>!r.sample).length} 条个人实验${showSample?' · 教学示例已开启，意见为模拟':' · 仅显示本机实验'}</span>${btn('sample',showSample?'隐藏示例':'显示教学示例','link')}</div>`)+({home,archive,memory,review}[page]());
  if(page==='home')plotEvents();
  opt.changed();
  if(page==='archive')$('#search').oninput=e=>{search=e.target.value;$('#rows').innerHTML=table(filtered());};
}
function go(next){
  if(drawer.open)drawer.close();
  opt.navigate(next==='home'?'watch':next);
}
function selectMonth(m){
  if(!months.includes(m))return;
  month=m;filter='all';search='';source='研究员提案';if(drawer.open)drawer.close();render();opt.monthChanged(month);
}
function show(kind,title,sub,content){
  drawer.className='drawer '+kind;
  drawer.innerHTML=`<div class="dhead"><div><div class="eyebrow">${sub}</div><h2 id="modal-heading">${title}</h2></div>${btn('close',ic('close',20),'close',false,'aria-label="关闭"')}</div>
    <div role="status" id="drawerStatus"></div><div class="dbody">${content}<p role="alert" id="error"></p></div>`;
  if(!drawer.open)drawer.showModal();host.toggleAttribute('data-modal',true);
  drawer.scrollTop=0;$('.dbody').scrollTop=0;
}
function problem(e){
  if(drawer.open&&$('#error')){$('#error').textContent=e.message;$('#error').scrollIntoView({block:'nearest'});}
  else tip(e.message);
}
function checks(r){
  const pairs=[['最大回撤',r.base.dd,r.candidate.dd],['年化波动',r.base.vol,r.candidate.vol],['净收益 · 10 bp',r.base.ret,r.candidate.ret],['净收益 · 20 bp',r.baseCost.ret,r.cost.ret]];
  return `<div class="measure"><div class="mhead"><span>初筛指标</span><span>基准 V10</span><span>候选</span><span>结果</span></div>${pairs.map(([s,b,c],i)=>`<div><span>${s}</span><span>${pct(b)}</span><b>${pct(c)}</b>${r.checks[i][1]?tag('通过','pass'):tag('未过','declined')}</div>`).join('')}</div>`;
}


let coords;
function chart(){
  const m=obs.ref,nav=chartMode==='nav',one=nav?m.curve:m.under;
  const slice=E.fromReview(data).slice(data.dates.indexOf(month)-36,data.dates.indexOf(month));
  const other=E.metrics(slice,0),two=nav?other.curve:other.under;
  const min=Math.min(...one,...two),max=Math.max(...one,...two);
  const approx=(max-min)/4||.001,unit=10**Math.floor(Math.log10(approx));
  const step=unit*([1,1.5,2,2.5,3,4,5,6,8,10].find(i=>unit*i>=approx)||10);
  const lo=Math.floor(min/step+1e-8)*step,hi=Math.ceil(max/step-1e-8)*step;
  const y=v=>(hi-v)/(hi-lo)*100;
  const path=ns=>ns.map((v,i)=>(i?'L':'M')+number(i/36*900,2)+' '+number(y(v)*2.1,2)).join('');
  const end=(v,c)=>`<circle cx="900" cy="${y(v.at(-1))*2.1}" r="4.3" fill="${c}" stroke="white" stroke-width="1.5"/>`;
  const ticks=Array.from({length:Math.round((hi-lo)/step)+1},(_,i)=>hi-step*i);
  coords={one,two,y,nav};
  return `<div class="chart">
  <div class="plot" role="slider" aria-label="回看月末表现" tabindex="0" aria-valuenow="36" aria-valuemin="0" aria-valuemax="36">
  ${ticks.map(v=>`<span class="horizontal" style="top:${y(v)}%"><small>${nav?number(v,step<.01?3:2):number(v*100,step<.001?2:1)+'%'}</small></span>`).join('')}
  <svg preserveAspectRatio="none" viewBox="0 0 900 210" aria-hidden="true">
    <defs><linearGradient id="tint" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#478879" stop-opacity=".24"/><stop offset="1" stop-color="#478879" stop-opacity=".01"/></linearGradient></defs>
    <path d="${path(one)} L900 210 H0 Z" fill="url(#tint)"/>
    <path d="${path(two)}" stroke="#bc8536" stroke-dasharray="5 5" stroke-width="2" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <path d="${path(one)}" stroke="#17675e" stroke-width="2.7" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    ${end(two,'#bc8536')}${end(one,'#17675e')}
  </svg>
  ${[0,6,12,18,24,30,36].map((x,i)=>`<small style="left:${100*x/36}%" class="tick t${i}">${x?obs.months[x-1]:'期初'}</small>`).join('')}
  <div class="cross" hidden><i></i><i></i><output></output></div></div></div>`;
}
function plotEvents(){
  const {one,two,y,nav}=coords;
  const plot=$('.plot'),cursor=$('.cross'),dots=$$('.cross i');let ix=36;
  function see(i){
    ix=Math.max(0,Math.min(36,i));cursor.hidden=false;
    cursor.style.left=100*ix/36+'%';
    dots[0].style.top=y(one[ix])+'%';dots[1].style.top=y(two[ix])+'%';
    const f=v=>nav?number(v,3):pct(v),out=$('.cross output');
    out.textContent=(obs.months[ix-1]||'期初')+'　V10 '+f(one[ix])+'　V0 '+f(two[ix]);
    out.style.transform='translateX(-'+(ix/36*100)+'%)';plot.setAttribute('aria-valuenow',ix);plot.setAttribute('aria-valuetext',out.textContent);
  }
  plot.onpointerdown=plot.onpointermove=e=>{const box=plot.getBoundingClientRect();see(Math.round((e.clientX-box.left)*36/box.width));};
  plot.onkeydown=e=>{const i={ArrowLeft:ix-1,ArrowRight:ix+1,Home:0,End:36}[e.key];if(i!=null){e.preventDefault();see(i);}};
  plot.onblur=plot.onpointerleave=()=>{cursor.hidden=true;};
}
function spark(arr,hit){
  const values=arr.map(v=>v??0),l=Math.min(...values),u=Math.max(...values),y=v=>23-(v-l)/(u-l||1)*20;
  return `<svg viewBox="0 0 75 28" class="spark" aria-hidden="true"><path fill="none" d="${values.map((v,i)=>(i?'L':'M')+(i*70/(values.length-1)+2)+' '+y(v)).join(' ')}" stroke="${hit?'#b35b38':'#4b8778'}" stroke-linejoin="round" stroke-width="1.6"/><circle cx="72" cy="${y(values.at(-1))}" r="2.2" fill="${hit?'#b35b38':'#4b8778'}"/></svg>`;
}
const fmtTrigger=(i,v)=>i===1?number(v)+'×':i===3?number(v*100)+' pp':pct(v);
function risk(){
  const recent=days.slice(-12).map(d=>W.scan(data,d.month));
  const d=days.at(-1),summary=[d.opened.length?'新增 '+d.opened.length+' 项':'',d.count-d.opened.length?'持续 '+(d.count-d.opened.length)+' 项':'',d.resolved.length?'解除 '+d.resolved.length+' 项':''].filter(Boolean).join(' · ');
  return `<section class="panel patrol"><div class="between"><h2>风险巡检</h2>${tag(obs.counts?obs.counts+' 项预警':'无预警',obs.counts?'declined':'pass')}</div>
    <p class="meta">${month} 月末　·　${summary||'定期检查，未触发风险阈值'}</p>
    <div class="features">${obs.triggers.map((t,i)=>`<div class="signal ${t.hit?'hit':''}"><div><b>${features[i]}</b><small>${details[i]}</small></div>
      ${recent.length>1?spark(recent.map(q=>q.triggers[i].value),t.hit):'<span></span>'}
      <strong>${fmtTrigger(i,t.value)}</strong></div>`).join('')}</div>
    <div class="between patrolfoot"><small>${recent.length>1?'微图显示近 '+recent.length+' 个月':'首次完整巡检'} · pp 为百分点</small>${btn('alerts','预警记录 '+ic('arrow',15),'link')}</div></section>`;
}
function metrics(){
  const m=obs.ref;
  return `<section class="panel paths"><div class="between"><h2>组合表现</h2><div class="segments">${['nav','under'].map((k,i)=>btn('chart:'+k,i?'回撤':'净值',k===chartMode?'on':'')).join('')}</div></div>
    <p class="meta">${obs.start} — ${month}　·　36 个月　·　单边 10 bp</p>
    <div class="kpis">${[['累计净收益',pct(m.ret)],['年化波动率',pct(m.vol)],['最大回撤',pct(m.dd)],['超额夏普',number(m.sharpe)]].map(([l,v])=>`<div><small>${l}</small><b>${v}</b></div>`).join('')}</div>
    ${chart()}
    <div class="legends"><span>V10 · 当前基准</span><span>V0 · 主动组合</span></div></section>`;
}
function timeOf(r){return approval(r)?dateAfter(approval(r).month,6):null;}
function task(r){
  const text=readyFor(r)?'六个月验证到期':r.status==='pending'?'复核调参方案':r.status==='approved'?'跟踪后续表现':'继续研究';
  return btn('open:'+r.id,`<span class="symbol">${ic(readyFor(r)?'history':r.status==='approved'?'calendar':'book',19)}</span><span class="task-title"><strong>${text}　${exTag(r)}</strong><small>${r.month}　·　${compact(r.params)}</small></span>${ic('next') }`,'task');
}
function empty(text){return `<div class="empty">${h(text)}</div>`;}
function memoryPreview(list){
  if(!list.length)return empty('此前没有相近的配置。完成实验后，后续月份可在这里查到。');
  const {record:r,match}=list[0],last=r.events.at(-1);
  return `<div class="prior"><div class="line"><strong>${r.month}　${compact(r.params)}</strong>${exTag(r)}${badge(r)}</div>
  <p>${h(last?.reason||r.hypothesis)}</p>
  <div class="between"><small>${h(match)} · ${r.id}</small>${btn('open:'+r.id,'查看原实验 '+ic('arrow',15),'link')}</div></div>`;
}
function home(){
  const todo=[...queued,...ready,...items.filter(r=>r.status==='draft')];
  return `<div class="pilotline"><span>${ic('history',16)}历史回放</span><span>月账截至 ${months.at(-1)}　·　当前只使用 ${month} 及以前的信息</span>${btn('latest','查看末月 '+ic('arrow',14),'link',month===months.at(-1))}</div>
    <div class="wide">${metrics()}${risk()}</div>
    <div class="lower">
      <section class="panel"><div class="between"><h2>待办事项 <small>${todo.length}</small></h2>${btn('page:review','决策队列 '+ic('arrow',15),'link')}</div>
      <div class="tasks">${todo.slice(0,2).map(task).join('')||empty('暂时没有待办。可发起调优，或从决策队列打开教学示例。')}</div></section>
      <section class="panel memory-card"><div class="between"><h2>${ic('book',20)}研究记忆</h2>${btn('page:memory','查找更多 '+ic('arrow',15),'link')}</div>
      ${memoryPreview(W.related(items,month,plan))}</section>
    </div>`;
}
function row(r){
  return btn('open:'+r.id,`<span class="id">${r.id}<small>${r.month}</small></span><span class="titlecol">${compact(r.params)} ${exTag(r)}<small>${h(r.source)} · ${r.commit.slice(0,8)}</small></span>
    <span>${pct(r.result.candidate.ret)}</span><span>${pct(r.result.candidate.dd)}</span><span>${r.result.checks.filter(t=>t[1]).length} / 4</span><span>${badge(r)}</span>${ic('next',16)}`,'entry');
}
function table(list){
  return list.length?`<div class="entry thead"><span>记录 / 检查月</span><span>方案与来源</span><span>累计净收益</span><span>最大回撤</span><span>初筛</span><span>进度</span></div>${list.map(row).join('')}`:empty('当前筛选下没有实验。调整回放月份、显示教学示例，或到「策略调优」运行对照回测。');
}
function filtered(){
  return items.filter(r=>(filter==='all'||(filter==='sample'?r.sample:!r.sample))&&
    [r.id,r.month,r.source,compact(r.params),r.hypothesis,...r.events.map(e=>e.reason)].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
}
function archive(){
  return `<section class="panel archive"><div class="between"><div class="segments">${(showSample?[['all','全部'],['own','个人实验'],['sample','教学示例']]:[['own','个人实验']]).map(([k,l])=>btn('filter:'+k,l+' '+items.filter(r=>k==='all'||(k==='own'?!r.sample:r.sample)).length,filter===k||!showSample?'on':'')).join('')}</div>
    <label class="search">${ic('search')}<input id="search" aria-label="搜索实验" placeholder="查编号、参数、假设或理由" value="${h(search)}"></label></div>
    <div id="rows">${table(filtered())}</div><div class="tablefoot">指标采用各检查月前 36 个月（含当月）与单边 10 bp。不同窗口请分开比较。</div></section>
    <div class="info-end">${ic('book')}策略汇报和评价单独存放在${btn('page:results','资料与报告','link')}，不计作个人实验。</div>`;
}
function review(){
  const active=items.filter(r=>r.status==='approved'&&!readyFor(r)),drafts=items.filter(r=>r.status==='draft'),past=items.filter(r=>['declined','closed'].includes(r.status));
  return `<div class="infobar">${ic('user')}<span>当前扮演<b> ${actor} </b>。${actor===actor1?'打开已归档的实验，写明理由并提交。切换到复核人后可以处理待办。':'查看初筛证据后，驳回或同意进入验证。六个月验证到期后可结案。'}角色切换仅用于单机演练。</span></div>
  ${[['待复核',queued],['验证到期',ready],['跟踪中',active],['未提交',drafts],['已处理',past]].map(([k,rs])=>rs.length?`<section class="panel queue"><h2>${k} <small>${rs.length}</small></h2>${table(rs)}</section>`:'').join('')}
  ${items.length?'':empty('暂无需要处理的方案。请先运行一次回测。')}`;
}
function controls(){
  const grid=[0,5,10,15,20];
  return `<div class="controls">
    ${[['weight','美股大盘'],['cash','额外现金']].map(([key,title])=>`<label>${title}<select data-param="${key}">${grid.map(v=>option(v,v+'%',plan[key])).join('')}</select></label>`).join('')}
    <label>暂停子策略<select data-param="drop">${Object.entries(sleeves).map(([v,t])=>option(v,t,plan.drop)).join('')}</select></label>
    <label>释放预算<select data-param="policy" ${plan.drop==='none'?'disabled':''}>${(plan.drop==='none'?[['full','原预算']]:[['cash','留作现金'],['iv','逆波动率重配']]).map(([v,t])=>option(v,t,plan.policy)).join('')}</select></label>
  </div><div class="mix"><div>${spec(plan)}</div><div class="bar"><i style="width:${100-plan.weight-plan.cash}%"></i><i style="width:${plan.weight}%"></i></div></div>`;
}
function memory(){
  const rel=W.related(items,month,plan);
  return `<div class="memgrid"><section class="panel"><h2>准备复核的配置</h2><p class="meta">更改参数，自动查找相似实验。</p>${controls()}
    ${btn('context',ic('spark')+'生成 AI 研究摘要','btn primary fill') }
    <p class="fine">仅在本机生成文字。确认内容后，自行选择是否提供给模型。</p></section>
    <section class="panel"><div class="between"><h2>相似实验</h2>${tag('截至 '+month)}</div><p class="meta">先看参数相同的记录，再看有共同改动的记录。仅列更早的三条相关实验。</p>
    ${rel.length?rel.map(t=>memoryPreview([t])).join(''):memoryPreview([])}</section></div>`;
}



function dateTime(r){return r.sample?'教学示例':new Date(r.createdAt).toLocaleString('zh-CN',{hour12:false});}
function historyBlock(r){
  const events=[{actor:r.author,month:r.month,reason:r.hypothesis,action:'create'},...r.events];
  return `<div class="events">${events.map(e=>`<div><div class="between"><strong>${acts[e.action]||'完成回测'} · ${h(e.actor)}</strong><small>${e.month}</small></div><p>${h(e.reason)}</p></div>`).join('')}</div>`;
}
function actionsFor(r){
  const full=records.find(t=>t.id===r.id);
  if(full.events.length!==r.events.length)return '<p class="warn">当前为历史视图。该方案已有后续记录，回到月账末月后可继续办理。</p>';
  const type=r.status;
  if(['declined','closed'].includes(type))return '<p class="fine">此记录已结束。复用配置将创建新的实验，原结论不变。</p>';
  const owner=type==='draft'?actor1:actor2;
  if(type==='approved'&&!readyFor(r)){
    const end=timeOf(r);return end?`<p class="infobar">验证期截至 ${end}。锁定后先等待 6 个月。</p>${btn('goto:'+end,'回放至验证期末 '+ic('arrow'),'btn fill')}`:'<p class="infobar">当前月账缺少批准后 6 个完整月，等待新数据。不会提前展示结果。</p>';
  }
  if(actor!==owner)return `<p class="fine">请由${owner}接手。这里使用单机角色演练。</p>${btn('swap',ic('switch')+'切换至'+owner+'处理','btn primary fill')}`;
  const text=type==='draft'?'提交理由':type==='pending'?'复核理由':'验证结论';
  return `<label class="block">${text}<textarea id="reason" rows="3" maxlength="1500" placeholder="请写明依据和下一步，保存后不可改写"></textarea></label>
  ${type==='pending'&&!r.result.passed?'<p class="warn">未通过初筛，无法同意进入验证。可以写明原因后驳回。</p>':''}
  <div class="buttonrow">
    ${type==='draft'?btn('step:submit','提交给复核人 '+ic('arrow'),'btn primary fill'):type==='pending'?btn('step:decline','驳回并保留 V10',r.result.passed?'btn':'btn primary')+btn('step:approve','同意进入验证','btn primary',!r.result.passed):btn('step:finish','记录结论并结案','btn primary fill')}
  </div><small>仅影响研究进度，始终保留 V10，不会下单。</small>`;
}
function detail(id){
  const r=items.find(r=>r.id===id);if(!r)throw Error('记录在当前回放月份不可见。');
  currentId=id;
  const x=r.result,post=r.status==='closed'||readyFor(r)?A.run(data,approval(r).month,r.params,'future'):null;
  show('detail',h(compact(r.params)),`${r.id}　/　${r.month} 月末`,
    `<div class="between"><div class="line">${badge(r)}${exTag(r)}<small>${h(r.source)}</small></div>${btn('verify',ic('tick',16)+'复算核对','link')}</div>
    <p class="fine">${spec(r.params)}<br>月账 ${r.commit.slice(0,8)} · ${r.protocol} · ${dateTime(r)}</p>
    <div id="checked" role="status"></div>

    <h3>历史初筛　<small>${x.from} — ${x.to}</small></h3>
    ${checks(x)}
    <p class="${x.passed?'infobar':'warn'}">${x.passed?'通过初筛，可申请后续验证。':'初筛未通过。'+failSummary(x)+'。'}</p>
    <details class="rules"><summary>查看四条初筛标准</summary><p>在单边 10 bp 下，月末最大回撤不加深、年化波动率不增加。10 bp 和 20 bp 下累计收益各自落后 V10 不超过 1 个百分点。按未四舍五入的数值判定。</p></details>
    ${post?`<h3>锁定后六个月　<small>${post.from} — ${post.to}</small></h3>${checks(post)}<p class="fine">从同意验证的次月开始回看，结果仅作历史对照。${failSummary(post)}。</p>`:''}
    <h3>研究与决策记录</h3>${historyBlock(r)}
    <div id="review-actions">${actionsFor(r)}</div>
    <div class="foot-actions">${btn('reuse','在 '+month+' 复用参数','link')}${btn('saveone',ic('download',15)+'导出记录','link')}</div>`);
  const target=$('#review-actions');
  if(target.querySelector('button')){
    const next=target.querySelector('#reason')?({draft:'填写提交理由',pending:'填写复核理由',approved:'填写验证结论'})[r.status]:target.querySelector('[data-act="swap"]')?'切换经办角色':'查看验证安排';
    $('#checked').insertAdjacentHTML('beforebegin',btn('jump',next+' ↓','link jump'));
  }
}
function advance(act){
  const old=records.find(r=>r.id===currentId),v=items.find(r=>r.id===currentId);
  if(!old||!v||old.events.length!==v.events.length||actor!==(act==='submit'?actor1:actor2))throw Error('请检查角色或回放月份。');
  const next=L.advance(old,{action:act,month,actor,reason:$('#reason').value,at:now()});
  write(records.map(r=>r.id===next.id?next:r));render();detail(currentId);
  tip(acts[act]+'已记录');
}
function openContext(){
  const from=W.related(items,month,plan);
  const text=L.context(data,month,plan,from)+
    '\n请说明这次与历史情景的关键差异，列出一个可验证的反例。若证据不足，可建议维持原方案。';
  show('context','AI 研究摘要',`${month}　/　${from.length} 条相关实验`,
    `<p>已加入本月风险、待测参数和过往理由。你可以删改敏感内容后再复制，页面不会自动发送。</p>
    <textarea id="context" rows="16" spellcheck="false" aria-label="给 AI 的研究摘要">${h(text)}</textarea>
    <div class="buttonrow">${btn('copy',ic('copy')+'复制摘要','btn primary')}${btn('txt',ic('download')+'下载文本')}</div>
    <p class="fine">将配置带入「策略调优」后可再手动调整。此处的摘要不会自动发送给在线模型。</p>
    ${btn('new','带入策略调优 '+ic('arrow'),'link')}`);
}
function alerts(){
  const events=days.filter(q=>q.opened.length||q.resolved.length).reverse();
  show('alarms','预警记录','截至 '+month+' · 历史回放',
    `<p>按月自动检查四项指标。连续超限只记录首次触发和解除，重复查看不会重复生成记录。</p>
    <div class="events">${events.map(q=>`<div><div class="between"><b>${q.month}</b>${btn('goto:'+q.month,'回到当月 '+ic('next',14),'link')}</div>
      ${q.opened.length?`<p class="bad">触发　${q.opened.join('、')}</p>`:''}
      ${q.resolved.length?`<p>解除　${q.resolved.join('、')}</p>`:''}</div>`).join('')||empty('截至本月尚无预警变化。')}</div>`);
}
function roles(back=''){
  show('roles','切换演练角色','单机演练',
    `<p>两个角色共享本浏览器的研究记录。此处用于演练职责分离，未连接组织账号，也不代表真实授权。</p>
    ${[actor1,actor2].map((r,i)=>btn('as:'+i+(back?':'+back:''),`<b>${ic('user')}${r} ${r===actor?tag('当前角色'):''}</b><small>${i?'查看原始假设和复算结果，驳回或同意进入验证，到期后记录结论。':'发起实验、填写研究假设、提交复核。不能批准自己的提案。'}</small>`,'rolebox')).join('')}`);
}
function help(){
  show('help','从策略汇报到实验复核','工作台使用指引',
    `<h3>01　从组合到巡检</h3><p>点顶部「进入汇报」查看九页互动讲解。在「运行监控」切到 2020 年 3 月，查看三项预警。</p>
     <h3>02　运行一次调优</h3><p>点「发起调优」，把美股大盘由 10% 调至 5%，再点「运行对照回测」。只有实际运行的内置月账候选会入账，预览不会。</p>
     <h3>03　交给另一位研究员</h3><p>打开新实验，填写提交理由，切换至复核人。波动下降，最大回撤却加深，按规则驳回。切换到下一月，在「研究记忆」中查到这次判断。</p>
     <h3>04　保留证据</h3><p>「交接简报」汇总项目记录和个人实验。「实验台账」中可导出 JSON 供同伴复算。原策略和课程材料保存在「资料与报告」。</p>
     <p class="warn">演练使用历史月账。S 开头为模拟意见，E 开头为自己运行的实验。切换角色只用于单机演练。</p>
     ${btn('demo','回放 2020 年 3 月并显示示例 '+ic('arrow'),'btn primary fill')}`);
}
function sources(){
  show('sources','资料来源与计算边界','ALPHA R1　/　'+version,
    `<p>这两份报告来自同一策略版本，属于参考资料，不计入实验次数。${btn('page:results','查阅原报告','link')}</p>
    <h3>R1 策略详解与汇报</h3><p>介绍四种选股信号、组合构建和成交方式。原报告中的资金预算、执行与容量情景部分来自 Alpha Lab 课件。</p>
    <h3>R1 策略评价</h3><p>对照各子策略、两档成本与不同资金规模。调优和巡检只采用开发期月账。原报告另列 2026 年短期回放。</p>
    <h3>本次使用的数据</h3><p>ALPHA R1 · four_iv_k6_r1<br><code>${version}</code> · 2015-02 至 2025-11，共 130 个月。</p><p>V10 每月分配 90% 给主动账户 V0，10% 给大盘。调参从 18 条已计费的主动账户路径选择一条，再按月合成大盘和额外现金。暂停后可保留原预算作为现金，或将其按逆波动率分配给其余子策略。</p>
    <p>回撤只看月末。组合复算不重训底层模型，不重放逐笔订单，不另计组合层换仓成本。同一段历史曾用于研发。任何回看都不能视为独立实盘证据。</p>
    <h3>存储和共享</h3><p>资料仅在此浏览器中保存。导入会复算数字和校验流程，不能验证作者身份或防止文件被改写。导出文件可能包含个人意见，请自行保管。</p>`);
}



function fileBox(){
  queuedImport=null;
  show('files','导入与导出','本机交接',
    `<p>只导出当前可见的 ${items.length} 条记录，包含截至 ${month} 的决策理由。可以先隐藏示例再导出。</p>
    <div class="buttonrow">${btn('export',ic('download')+'导出可见记录','btn primary',!items.length)}${btn('filesample',showSample?'隐藏示例':'显示示例')}</div>
    <h3>导入同版本记录</h3>
    <p>只接受穿石导出的 JSON。逐条复算并校验时间顺序。相同记录跳过，只允许补齐后续事件。发生冲突时不写入任何内容。</p>
    <input type="file" id="packet" accept=".json,application/json" aria-label="选择交接文件"><div id="importInfo"></div>
    <p class="fine">请只导入可信来源的文件。文件可以校验计算结果，无法证明签署人身份。</p>`);
}
function downloadList(rows){
  const payload={format:'stoneflow-local-1',month,commit:data.meta.commit,records:rows};
  download('Stoneflow-'+(rows.length===1?rows[0].id:'R1')+'-'+month+'.json',JSON.stringify(payload,null,2));
}
async function inspectFile(file){
  const field=$('#packet');queuedImport=null;$('#importInfo').innerHTML='';$('#error').textContent='';
  if(!file)return;
  if(file.size>7000000)throw Error('文件超过 7 MB，请拆分后重试。');
  const raw=await file.text();if(field!==$('#packet')||field.files[0]!==file)return;
  let input;
  try{input=JSON.parse(raw);}catch{throw Error('请使用有效的 JSON 文件。');}
  if(!input||input.format!=='stoneflow-local-1'||input.commit!==data.meta.commit||!months.includes(input.month))throw Error('文件格式或策略版本不一致。');
  const incoming=checkList(input.records),next=[...records];let more=0,updates=0;
  for(const entry of incoming){
    if(entry.month>input.month||entry.events.some(e=>e.month>input.month))throw Error('包含超出导出月份的记录。');
    const i=next.findIndex(v=>v.id===entry.id);
    if(i<0){next.push(entry);more++;continue;}
    const orig=next[i],n=Math.min(orig.events.length,entry.events.length);
    const head=t=>JSON.stringify({...t,events:t.events.slice(0,n),status:''});
    if(head(orig)!==head(entry))throw Error('记录 '+entry.id+' 与本机版本冲突，未写入。');
    if(entry.events.length>n){next[i]=entry;updates++;}
  }
  queuedImport=next;
  $('#importInfo').innerHTML=`<p class="infobar">已核验 ${incoming.length} 条，新增 ${more} 条，补齐 ${updates} 条。${input.month>month?'切换到导出月份后才能看到较晚的记录。':''}</p>${btn('accept','确认导入','btn primary',!more&&!updates)}`;
}
function startTrial(){
  if(drawer.open)drawer.close();
  opt.tune({month,params:{...plan},source:source==='历史方案复测'?source:'研究员提案'});
  source='研究员提案';
}
function useRecord(id){
  const r=items.find(r=>r.id===id);if(!r)throw Error('本月无此记录。');return r;
}
function applyAction(command){
  const [a,v]=command.split(':');
  if($('#error'))$('#error').textContent='';
  switch(a){
    case 'page':filter='all';search='';return go(v);
    case 'prev':return selectMonth(dateAfter(month,-1));
    case 'next':return selectMonth(dateAfter(month,1));
    case 'latest':return selectMonth(months.at(-1));
    case 'goto':return selectMonth(v);
    case 'demo':actor=actor1;month='2020-03';showSample=true;plan={...A.base,weight:5};source='研究员提案';return go('home');
    case 'close':return drawer.close();
    case 'jump':$('#review-actions').scrollIntoView({block:'center'});return ($('#reason')||$('#review-actions button'))?.focus({preventScroll:true});
    case 'help':return help();
    case 'sources':return sources();
    case 'alerts':return alerts();
    case 'chart':chartMode=v;return render();
    case 'filter':filter=v;if(v==='sample')showSample=true;return render();
    case 'sample':case 'filesample':
      showSample=!showSample;filter='all';render();if(a==='filesample')fileBox();else tip(showSample?'已显示教学示例':'已隐藏示例，保留你的实验');break;
    case 'role':return roles();
    case 'as':
      actor=[actor1,actor2][+v];render();
      drawer.close();return tip('角色演练 · '+actor);
    case 'swap':actor=actor===actor1?actor2:actor1;render();return detail(currentId);
    case 'new':return startTrial();
    case 'open':return detail(v);
    case 'step':return advance(v);
    case 'reuse':plan={...useRecord(currentId).params};source='历史方案复测';render();return startTrial();
    case 'verify':L.verify(data,useRecord(currentId));$('#checked').innerHTML='<p class="infobar">'+ic('tick')+'已按原月份和参数复算，两档收益曲线及初筛结论一致。</p>';return;
    case 'file':return fileBox();
    case 'export':return downloadList(items);
    case 'saveone':return downloadList([useRecord(currentId)]);
    case 'accept':if(queuedImport){write(queuedImport);queuedImport=null;filter='all';search='';go('archive');tip('导入完成');}return;
    case 'context':return openContext();
    case 'txt':return download('Stoneflow-'+month+'-context.txt',$('#context').value,'text/plain');
    case 'copy':{
      const input=$('#context');input.select();
      const fallback=()=>{try{if(document.execCommand('copy'))return tip('已复制摘要');}catch{}tip('已选中文本，请手动复制');};
      return navigator.clipboard?.writeText?navigator.clipboard.writeText(input.value).then(()=>tip('已复制摘要'),fallback):fallback();
    }
  }
}
root.addEventListener('click',e=>{
  const button=e.target.closest('button[data-act]');
  if(!button||button.disabled)return;
  try{applyAction(button.dataset.act);}catch(error){problem(error);}
});
root.addEventListener('change',e=>{
  const t=e.target;
  try{
    if(t.id==='date')return selectMonth(t.value);
    if(t.id==='packet')return inspectFile(t.files[0]).catch(problem);
    if(t.dataset.param){
      const k=t.dataset.param,v=['cash','weight'].includes(k)?Number(t.value):t.value;
      const next={...plan,[k]:v};
      if(k==='drop')next.policy=v==='none'?'full':plan.policy==='full'?'iv':plan.policy;
      plan=A.check(next);render();
      $('#main [data-param="'+k+'"]')?.focus({preventScroll:true});
    }
  }catch(error){problem(error);}
});
drawer.addEventListener('close',()=>host.toggleAttribute('data-modal',drawer.open));
load();refresh();


// All R1 surfaces read the same archive. Examples never enter a research handoff.
function setDate(m){
  if(!months.includes(m)||m===month)return;
  month=m;filter='all';search='';refresh();prefs();
}
function present(which){
  if(drawer.open)drawer.close();
  if(page!==which){filter='all';search='';}
  page=which==='watch'?'home':which;
  render();
}
function archiveRun(proposal){
  const id='E-'+Array.from(crypto.getRandomValues(new Uint8Array(5)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
  const record=L.create(data,{...proposal,id,author:actor1,createdAt:now(),sample:false});
  write([record,...records]);
  month=record.month;plan={...record.params};source='研究员提案';
  filter='all';search='';actor=actor1;
  refresh();prefs();opt.changed();
  return {id,persist};
}
function summary(){
  const own=items.filter(r=>!r.sample);
  return {month,obs,showSample,persist,own,ready:ready.length,queued:queued.length,
    active:items.filter(r=>r.status==='approved'&&!readyFor(r)).length,
    recent:own[0],pending:ready.length+queued.length};
}
function related(m,p){
  const past=records.filter(r=>r.month<m&&(showSample||!r.sample)).map(r=>viewAt(r,m));
  return W.related(past,m,p).map(({record:r,match})=>({
    id:r.id,month:r.month,sample:r.sample,reason:r.events.at(-1)?.reason||r.hypothesis,match
  }));
}
function handoff(){
  const own=items.filter(r=>!r.sample);
  if(!own.length)return '截至 '+month+' 尚无个人调优实验。';
  return '截至 '+month+' 的 '+own.length+' 条个人实验（教学示例已排除）。按回放月份截取决策记录。\n'+
  own.map(r=>'- '+r.id+' · '+r.month+' · '+compact(r.params)+' · '+r.source+' · '+types[r.status]+
    '\n  研究假设　'+r.hypothesis+'\n  '+r.result.from+' 至 '+r.result.to+' · '+r.protocol+' · '+
    failSummary(r.result)+'。最大回撤 '+pct(r.result.base.dd)+' → '+pct(r.result.candidate.dd)+'。'+
    r.events.map(e=>'\n  '+e.month+' · '+e.actor+' · '+acts[e.action]+'　'+e.reason).join('')).join('\n');
}
function openRecord(id,m){
  setDate(m);
  const r=records.find(t=>t.id===id);
  if(!r)return opt.error('找不到该实验，请检查是否在同一浏览器。');
  if(r.sample&&!showSample)return opt.error('请先在实验台账中显示教学示例。');
  if(r.month>month)setDate(r.month);
  filter='all';search='';
  opt.navigate('archive');detail(id);
}
return {setDate,present,summary,related,archiveRun,handoff,openRecord,help,
  date:()=>month,hide:()=>{if(drawer.open)drawer.close();},
  viewSample:()=>{showSample=!showSample;filter='all';refresh();prefs();opt.changed();},
  plan:()=>({...plan})};
}};
