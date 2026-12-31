/* Interactive R1 allocation study. No data after the observation is scored until lock. */
(()=>{
  'use strict';
  const A=window.SFAllocation, E=window.StoneEngine, guide=/*ALLOCATION_GUIDE*/null;
  const labels={none:'全部保留',core:'核心动量',ibes:'盈利预期修正',issuance:'净股权发行',ipca:'OLS + IPCA6'};
  const titles={full:'原预算',cash:'留作现金',iv:'按逆波动率重分配'};
  const num=(x,d=2)=>x==null?'—':x.toFixed(d).replace('-','−');
  const pct=x=>x==null?'—':num(x*100)+'%';
  const same=(a,b)=>Object.keys(A.base).every(k=>a[k]===b[k]);
  const paths={
    star:'M10 3c1.3 6.7 2.4 7.8 9 9-6.6 1.2-7.7 2.3-9 9-1.3-6.7-2.4-7.8-9-9 6.6-1.2 7.7-2.3 9-9ZM19 2v5m-2.5-2.5h5M20 17v4m-2-2h4',
    arrow:'M4 12h16m-7-7 7 7-7 7',reset:'M4 11a8 8 0 1 1 2 7M4 4v7h7', date:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
    check:'M5 12l5 5L20 6',fail:'M6 6l12 12M6 18 18 6',help:'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18M9 10a3 3 0 1 1 5 2l-2 1.5v.5M12 17v.1',
    save:'M5 3h14v18l-7-5-7 5z',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
    guide:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1V5Zm9 1v14',
    run:'M5 3l15 9-15 9z',down:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
    chart:'M3 4v16h18M6 15l4-5 4 3 7-8', pen:'M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4'
  };
  const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
  const btn=(act,txt,cls='',off=false,extra='')=>'<button type="button" class="'+cls+'" data-tu="'+act+'" '+(off?'disabled ':'')+extra+'>'+txt+'</button>';
  const option=(v,label,sel)=>'<option value="'+v+'"'+(v===sel?' selected':'')+'>'+label+'</option>';
  const spec=p=>'大盘 '+p.weight+'% · 额外现金 '+p.cash+'% · '+(p.drop==='none'?'保留四项':'暂停'+labels[p.drop]+'，'+titles[p.policy]);
  const numbers=x=>'累计净收益 '+pct(x.ret)+'，年化波动率 '+pct(x.vol)+'，最大回撤 '+pct(x.dd)+'，年化超额夏普 '+num(x.sharpe);
  const gateText=r=>r.passed?'四项通过':['10 bp 下最大回撤加深','10 bp 下年化波动上升','10 bp 下收益落后超 1 个百分点','20 bp 下收益落后超 1 个百分点'].filter((_,i)=>!r.checks[i][1]).join('，');
  function mount(root,opt){
    const {esc,data}=opt, $=s=>root.querySelector(s);
    const months=data.dates.slice(36),last=months.at(-1),first='2020-03';
    let month=months.includes(opt.date)?opt.date:opt.example==='monthly'?last:first;
    let params,source,idea,answers,obs,tests,selected,decided,after,viewNext,choice,note,saved,saving,storeOK,err;
    let fees=10,metric='curve',hypothesis='',origin='研究员提案';
    const trial=()=>tests[selected], isBase=()=>same(params,A.base);
    const hasNext=()=>months.indexOf(month)+6<months.length;
    const unsaved=()=>!saved&&Boolean(note?.trim()||hypothesis.trim()||tests?.some(t=>!t.archived?.persist)||idea||decided||Object.keys(answers||{}).length);
    const guardReset=()=>!saving&&(!unsaved()||confirm('本轮尚未写入研究日志。重新开始将清除本轮草稿，已归档的实验保留。继续吗？'));
    function reset(at,initial){
      month=at;hypothesis='';origin=initial?.source||'研究员提案';
      obs=E.inspect(E.fromReview(data),month);
      params=initial?.params||{...A.base,weight:month===last?15:5};
      source=initial?.source||'示例方案';idea=initial?.idea||null;answers={};tests=[];selected=-1;
      decided=false;after=null;viewNext=false;choice='保留 V10';note='';saved=false;saving=false;err='';storeOK=true;
      fees=10;metric='curve';paint();
    }
    function loadPlan(next){
      if(!months.includes(next.month))throw Error('检查月不在可用范围内。');
      const p=A.check(next.params);
      if(!guardReset())return false;
      const reason=String(next.hypothesis||'').trim();
      reset(next.month,{params:p,source:String(next.source||'历史方案复测'),
        idea:reason?{...p,action:same(p,A.base)?'hold':'test',reason,challenge:'对照当前检查月，重新核验四项初筛标准。',imported:true}:null});
      opt.onDate(month);
      return true;
    }
    function edit(p,s='手动调整',i=null){
      params=A.check(p);source=s;idea=i;selected=-1;err='';paint();
    }
    const seg=(key,values,val,aria)=>'<div role="group" aria-label="'+aria+'" class="tu-seg">'+
      values.map(([v,label])=>btn(key+':'+v,label,'',false,'aria-pressed="'+(v===val)+'"')).join('')+'</div>';
    function top(){
      const n=obs.triggers.filter(t=>t.hit).length;
      return '<div class="tu-top"><div><div class="tu-title"><h1>策略调优</h1><span>美股多空 · 历史回放</span></div>'+
        '<div class="tu-scan">'+btn('inspect',(n?n+' 项预警':'例行复核')+' '+icon('help'),n?'tu-alert':'')+
        '<span>大盘月收益 <b>'+pct(obs.last)+'</b></span><i></i><span>波动比 <b>'+num(obs.ratio)+'×</b></span><i></i><span>V10 回撤 <b>'+pct(obs.drawdown)+'</b></span></div></div>'+
        '<div class="tu-actions"><div class="tu-date">'+icon('date')+'<select aria-label="检查月" id="tu-date" '+(decided?'disabled':'')+'>'+
        months.slice().reverse().map(v=>option(v,v+(v===last?' · 月账末月':v===first?' · 压力情景':''),month)).join('')+'</select></div>'+
        btn('help',icon('guide')+'操作指引','tu-soft')+
        (decided?btn('new','新实验 '+icon('arrow'),'tu-gold',saving):btn('ai',icon('star')+'AI 调参建议'+(Object.keys(answers).length?' · '+Object.keys(answers).length:''),'tu-gold'))+
        '</div></div>';
    }
    function budget(){
      const {weight:w,cash:c,drop:d,policy:k}=params;
      const a=100-w-c;
      return '<div class="tu-budget"><div><span>主动组合 <b>'+a+'%</b></span><span>大盘 <b>'+w+'%</b></span><span>额外现金 <b>'+c+'%</b></span></div>'+
        '<div class="tu-stack" aria-hidden="true">'+[a,w,c].map(x=>'<i style="width:'+x+'%"></i>').join('')+'</div>'+
        (d!=='none'&&k==='cash'?'<small>暂停后释放的现金计入主动组合内部。</small>':'')+'</div>';
    }
    function lockAction(mobile=false){
      return btn(mobile?'lockmobile':'freeze',(hasNext()?icon('lock')+'锁定并看后 6 个月':icon('pen')+'锁定并记录判断')+' '+icon('arrow'),'tu-main')+
          '<p>'+(hasNext()?'研究员个人回看，不会批准方案。':'后续月账不足 6 个月，只保存历史结果。')+'</p>';
    }
    function inputs(){
      const {weight,cash,drop,policy}=params;
      const grid=[0,5,10,15,20].map(v=>[v,v+'%']);
      const full=tests.length>=3, t=trial(),hold=idea?.action==='hold';
      return '<div class="tu-panel tu-edit"><div class="tu-sidehead"><h2><i>01</i> 调整参数</h2>'+btn('reset',icon('reset')+'恢复 V10','tu-link',isBase()&&!idea)+'</div>'+
        '<div class="tu-control"><div><strong>美股大盘</strong><small>基准 10%</small></div>'+seg('weight',grid,weight,'美股大盘')+'</div>'+
        '<div class="tu-control"><div><strong>额外现金</strong><small>基准 0%</small></div>'+seg('cash',grid,cash,'额外现金')+'</div>'+
        '<div class="tu-control"><div><label for="tu-drop">暂停子策略</label><small>最多一项</small></div><select id="tu-drop">'+
        Object.entries(labels).map(([v,s])=>option(v,v==='none'?'全部保留 · 四项':s,drop)).join('')+'</select></div>'+
        (drop==='none'?'<p class="tu-policy-help">暂停后可留存现金，也可重分配预算。</p>':'<div class="tu-control"><div><label for="tu-policy">释放预算</label></div><select id="tu-policy">'+['iv','cash'].map(v=>option(v,titles[v],policy)).join('')+'</select></div>')+
        budget()+
        (idea?'<details class="tu-insight" open><summary>'+esc(source)+' · '+(hold?'维持现状':'建议试验')+'</summary><p>'+esc(idea.reason)+'</p><p><b>反证条件</b>　'+esc(idea.challenge)+'</p></details>':'')+
        (!t&&!idea&&!isBase()?'<details class="tu-hypothesis" '+(hypothesis?'open':'')+'><summary>补充研究假设与来源 <small>选填</small></summary>'+
          '<label>来源<select id="tu-origin">'+['研究员提案','AI 建议 · 人工录入','历史方案复测'].map(v=>option(v,v,origin)).join('')+'</select></label>'+
          '<label>研究假设<textarea id="tu-why" rows="2" maxlength="1000" placeholder="例如，降低大盘权重能否减小组合回撤？">'+esc(hypothesis)+'</textarea></label></details>':'')+
        '<div class="tu-go">'+
        (t?'<div class="tu-desktop-lock">'+lockAction()+'</div><div class="tu-mobile-lock">'+btn('see','查看回测结果 '+icon('down'),'tu-main')+'</div>':
        isBase()?btn('keep','记录维持 V10 的理由 '+icon('arrow'),'tu-main')+'<p>与基准相同。改动任一参数即可对照回测。</p>':
        btn('run',icon('run')+'运行对照回测','tu-main',full&&!tests.some(x=>same(x.params,params)))+
          '<p>'+(full?'本轮已测 3 组，请从下方记录选取方案。':(tests.length?'第 '+(tests.length+1)+' 组 · ':'')+'对比过去 36 个月'+(opt.onArchive?'，运行后自动归档。':'，按 4 项标准初筛。'))+'</p>')+
        '</div></div>';
    }
    function recordPane(){
      let t=trial();
      return '<div class="tu-panel tu-edit"><div class="tu-sidehead"><h2><i>03</i> 记录决策</h2><span class="tu-seal">'+icon('lock')+' 已锁定</span></div>'+
        '<p class="tu-config">'+esc(source)+'<br>'+spec(params)+'</p>'+budget()+
        (t?'<div class="tu-note">历史初筛 · '+gateText(t.r)+'<br>'+(after?'后 6 个月 · '+gateText(after):'后续不足 6 个月，未做后验复核。')+'</div>':'<div class="tu-note">保持 V10。未测试新的配置。</div>')+
        (saved?'<div class="tu-saved"><b>'+icon('check')+(storeOK?'已保存到研究日志':'仅在当前页面保存，请导出')+'</b><p>'+esc(choice)+' · '+esc(note)+'</p></div>'+
          btn('journal','查看研究日志 '+icon('arrow'),'tu-main')+btn('export',icon('down')+'导出实验记录','tu-link tu-center'):
          '<label class="tu-field">研究员判断<select id="tu-choice" '+(saving?'disabled':'')+'>'+['保留 V10','继续观察',...(t?.r.passed?['建议进入下一轮验证']:[])].map(v=>option(v,v,choice)).join('')+'</select></label>'+
          '<label class="tu-field">判断理由<textarea id="tu-note" rows="3" maxlength="1500" placeholder="哪项指标影响了你的判断？" '+(saving?'disabled':'')+'>'+esc(note)+'</textarea></label>'+
          '<div class="tu-error" role="alert">'+esc(err)+'</div>'+
          btn('save',icon('save')+(saving?'正在保存…':'保存到研究日志'),'tu-main',saving)+
          '<div class="tu-savebar"><span>仅存研究记录，不更改持仓。</span>'+btn('export','导出 JSON','tu-link')+'</div>')+'</div>';
    }
    function summary(r){
      const base=fees===10?r.base:r.baseCost, other=fees===10?r.candidate:r.cost;
      return '<div class="tu-metrics">'+[['ret','累计净收益'],['vol','年化波动率'],['dd','最大回撤'],['sharpe','年化超额夏普']].map(([key,title])=>{
        const fmt=key==='sharpe'?n=>num(n):pct;
        return '<div><span>'+title+'</span><b>'+fmt(other[key])+'</b><small>V10　'+fmt(base[key])+'</small></div>';
      }).join('')+'</div>';
    }
    function graph(r){
      const u=(fees===10?r.base:r.baseCost)[metric],v=(fees===10?r.candidate:r.cost)[metric];
      const fmt=metric==='curve'?x=>num(x,3):pct;
      let min=Math.min(...u,...v),max=Math.max(...u,...v);
      const gap=(max-min)||.01;
      const order=Math.pow(10,Math.floor(Math.log10(gap/4)));
      const step=[1,1.5,2,2.5,3,4,5,6,8,10].map(s=>s*order).find(s=>s>=gap/4)||10*order;
      const lo=Math.floor(min/step+1e-8)*step,hi=Math.ceil(max/step-1e-8)*step;
      const x=i=>i/r.n*1000,y=n=>(hi-n)/(hi-lo||1)*250;
      const path=ns=>ns.map((n,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(n).toFixed(2)).join(' ');
      let ticks='';
      for(let j=0;j<=Math.round((hi-lo)/step);j++){
        let val=hi-j*step;
        ticks+='<span class="tu-gridline" style="top:'+y(val)*.4+'%"><span>'+ (metric==='curve'?num(val,step<.01?3:2):num(val*100,step<.001?2:1)+'%')+'</span></span>';
      }
      const mark=[0,...(r.n===36?[6,12,18,24,30]:[1,2,3,4,5]),r.n];
      const row=(color,word,val)=>'<span class="tu-legend '+color+'">'+word+' <b data-value>'+fmt(val)+'</b></span>';
      const end=(ns,o)=>'<path d="M1000 '+y(ns.at(-1))+'h.01" stroke="'+o+'" stroke-linecap="round" stroke-width="7" vector-effect="non-scaling-stroke"/>';
      return '<div class="tu-chartbar"><div class="tu-legends">'+row('tu-new','候选',v.at(-1))+row('tu-ref','V10',u.at(-1))+'</div>'+
        seg('metric',[['curve','净值'],['under','回撤']],metric,'曲线指标')+'</div>'+
        '<div class="tu-chart"><div class="tu-plot" data-lower="'+lo+'" data-upper="'+hi+'" role="slider"  tabindex="0" aria-label="逐月比较，左右键可回看" aria-valuenow="'+r.n+'" aria-valuemax="'+r.n+'" aria-valuemin="0">'+ticks+
        '<svg width="100%" height="100%" viewBox="0 0 1000 250" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="tint-tu" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#23746b" stop-opacity=".16"/><stop offset="1" stop-color="#23746b" stop-opacity="0"/></linearGradient></defs>'+
        '<path fill="url(#tint-tu)" d="'+path(v)+'L1000 250H0Z"/>'+
        '<path fill="none" stroke="#b37c34" stroke-width="2.1" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" d="'+path(u)+'"/>'+
        '<path fill="none" stroke="#136960" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" d="'+path(v)+'"/>'+end(u,'#b37c34')+end(v,'#136960')+'</svg>'+
        mark.map(i=>'<small class="tu-tick" style="left:'+x(i)/10+'%">'+(i===0?'初值':r.dates[i-1])+'</small>').join('')+
        '<div class="tu-point" hidden><span></span><i></i><i></i></div></div></div>';
    }
    function bindChart(r){
      const chart=$('.tu-plot'), point=$('.tu-point'), dots=point.querySelectorAll('i');
      const ns=[fees===10?r.candidate:r.cost,fees===10?r.base:r.baseCost].map(t=>t[metric]);
      const lo=Number(chart.dataset.lower),hi=Number(chart.dataset.upper);
      const values=root.querySelectorAll('[data-value]');let index=r.n;
      function at(i,visible=true){
        index=Math.max(0,Math.min(i,r.n));const s=r.dates[index-1]||'初值';
        point.hidden=!visible;point.style.left=100*index/r.n+'%';
        point.firstElementChild.textContent=s;
        point.firstElementChild.style.transform='translateX('+(index<2?'0':index>r.n-2?'-100%':'-50%')+')';
        ns.forEach((v,j)=>{dots[j].style.top=100*(hi-v[index])/(hi-lo||1)+'%';values[j].textContent=metric==='curve'?num(v[index],3):pct(v[index]);});
        chart.setAttribute('aria-valuenow',index);chart.setAttribute('aria-valuetext',s+' 候选 '+values[0].textContent+'，V10 '+values[1].textContent);
      }
      chart.onpointerdown=chart.onpointermove=e=>{const box=chart.getBoundingClientRect();at(Math.round((e.clientX-box.left)*r.n/box.width));};
      chart.onpointerleave=chart.onblur=()=>at(r.n,false);
      chart.onkeydown=e=>{const idx={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:r.n}[e.key];if(idx!=null){e.preventDefault();at(idx);}};
      at(r.n,false);
    }
    function gates(r){
      const scores=[[r.base.dd,r.candidate.dd],[r.base.vol,r.candidate.vol],[r.base.ret,r.candidate.ret],[r.baseCost.ret,r.cost.ret]];
      const desc=['10 bp 最大回撤不加深','10 bp 年化波动不增加','10 bp 收益落后 ≤ 1 个百分点','20 bp 收益落后 ≤ 1 个百分点'];
      const reasons=['10 bp 下最大回撤从 '+pct(r.base.dd)+' 加深至 '+pct(r.candidate.dd),'10 bp 下年化波动率从 '+pct(r.base.vol)+' 升至 '+pct(r.candidate.vol),'10 bp 下累计收益落后 '+num(100*(r.base.ret-r.candidate.ret))+' 个百分点','20 bp 下累计收益落后 '+num(100*(r.baseCost.ret-r.cost.ret))+' 个百分点'];
      const ix=r.checks.findIndex(t=>!t[1]),count=r.checks.filter(t=>t[1]).length;
      return '<div class="tu-gates"><div class="tu-reason '+(r.passed?'ok':'fail')+'" role="status">'+
        '<b>'+(viewNext?'后续复核':r.passed?'通过初筛':'建议保留 V10')+' · '+count+'/4 通过</b> '+
        (r.passed?'四项条件均通过，仍需独立验证。':reasons[ix]+'。')+'</div>'+
        '<div class="tu-conditions">'+r.checks.map((t,i)=>'<div class="'+(t[1]?'ok':'fail')+'">'+icon(t[1]?'check':'fail')+
        '<span>'+desc[i]+'<small>'+pct(scores[i][0])+' → '+pct(scores[i][1])+'</small></span></div>').join('')+'</div></div>';
    }
    // The preview, cost switch and plot redraws are read-only. Only a deliberate
    // run or explicit retry may append an experiment to the shared ledger.
    function saveTrial(t){
      if(!opt.onArchive||same(t.params,A.base))return;
      t.archived=null;t.archiveError='';
      try{
        const explanation=t.manual||t.idea?.reason||'检验调整后能否控制回撤和波动，并在两档交易成本下保留收益。';
        const challenge=t.idea?.challenge&&!t.idea.imported?'\n反证条件　'+t.idea.challenge:'';
        const archived=opt.onArchive({month,params:{...t.params},source:t.source,
          hypothesis:explanation+challenge});
        if(!archived?.id)throw Error('未收到台账编号。');
        t.archived={id:archived.id,persist:archived.persist!==false};
      }catch(ex){
        t.archiveError=ex.message||'请稍后重试。';
      }
    }
    function receipt(t){
      if(t.archiveError)return '<div class="tu-receipt fail" role="alert"><span>归档失败 · '+esc(t.archiveError)+'</span>'+btn('retry','重试归档','tu-link')+'</div>';
      if(!t.archived)return '';
      return '<div class="tu-receipt" role="status"><span>'+icon('check')+
        (t.archived.persist?'已自动归档':'仅在本页暂存，请导出')+' · '+esc(t.archived.id)+'</span>'+
        (opt.openRecord?btn('record','查看实验与复核 '+icon('arrow'),'tu-link'):'')+'</div>';
    }
    let relatedId='';
    function refreshMemory(){
      const el=$('.tu-memory');
      if(!el)return;
      relatedId='';el.replaceChildren();el.hidden=true;
      if(!opt.related||isBase())return;
      try{
        const first=opt.related(month,{...params})?.[0];
        if(!first)return;
        relatedId=first.id;el.hidden=false;
        el.innerHTML='<div><strong>研究记忆</strong><span>'+esc(first.month)+' · '+esc(first.match)+(first.sample?' · 教学示例':'')+'</span>'+
          (opt.openRecord?btn('related','查看原实验 '+icon('arrow'),'tu-link'):'')+'</div>'+
          '<p>'+esc(first.reason||'此前有同类配置的回测记录。')+'</p>';
      }catch{
        el.hidden=false;el.textContent='暂时无法读取研究记忆，仍可进行对照回测。';
      }
    }
    function result(r){
      const done=trial(),status=viewNext?'锁定后复核':done?'已回测':decided?'维持基准':source;
      const hint=isBase()?'与 V10 基准相同。可以先把大盘调到 5%，观察回撤变化。':(idea?esc(idea.challenge):
        source==='示例方案'?(params.weight===5?'示例已把大盘从 10% 降至 5%。点击「运行对照回测」，检查波动和回撤能否一起下降。':'示例已把大盘从 10% 提至 15%。点击「运行对照回测」，检查收益改善是否伴随更大的回撤。'):
        '参数变化已反映在图中。运行对照回测后，查看风险和两档交易成本下的结果。');
      return '<div class="tu-panel tu-results"><div class="tu-resulthead"><div><h2>'+(decided?'':'<i>02</i> ')+'对照回测</h2><span>'+esc(status)+'</span></div>'+
        seg('fees',[[10,'10 bp'],[20,'20 bp']],fees,'单边交易成本')+'</div>'+
        '<div class="tu-sub">'+(after?seg('period',[['past','历史 36 个月'],['next','后续 6 个月']],viewNext?'next':'past','复核区间'):'')+
        '<span>'+r.from+' — '+r.to+'　·　单边成本 '+fees+' bp</span></div>'+
        summary(r)+graph(r)+
        (done?gates(r)+receipt(done)+(decided?'':'<div class="tu-mobile-lock tu-go">'+lockAction(true)+btn('change','返回修改参数','tu-link tu-center')+'</div>'):'<div class="tu-hint">'+icon('chart')+'<span><b>'+(decided?'基准':'即时预览')+'</b>　'+(decided?'本次未选择候选方案，图中两条路径重合。':hint)+'</span></div>')+
        (!done&&!decided?'<div class="tu-memory" hidden></div>':'')+'</div>';
    }
    function archive(){
      if(!tests.length)return '';
      return '<section class="tu-panel tu-history"><div><h2>本轮方案</h2><small>单边 10 bp · 历史 36 个月　'+tests.length+' / 3　'+(decided?'参数已锁定':'可点选已测方案，锁定前只比较历史区间')+'</small></div>'+
        tests.map((x,i)=>btn('pick:'+i,'<b>0'+(i+1)+'</b><span class="tu-id">'+spec(x.params)+'<small>'+esc(x.source)+'</small></span><span class="tu-row-metrics">'+['净收益','年化波动','最大回撤'].map((l,j)=>'<span>'+l+'<b>'+pct([x.r.candidate.ret,x.r.candidate.vol,x.r.candidate.dd][j])+'</b></span>').join('')+'</span><strong class="'+(x.r.passed?'ok':'fail')+'">'+x.r.checks.filter(t=>t[1]).length+'/4 通过</strong><span>'+(i===selected?'当前方案':decided?'已归档':'查看 →')+'</span>','tu-row',decided||saving,'aria-pressed="'+(i===selected)+'"')).join('')+'</section>';
    }
    function paint(){
      const r=viewNext?after:trial()?.r||A.run(data,month,params);
      root.innerHTML=top()+'<div class="tu-layout">'+(decided?recordPane():inputs())+result(r)+'</div>'+archive()+
        '<div class="tu-end"><span>检查月 '+months[0]+' 至 '+last+' · 历史月账回放</span>'+
        (opt.viaStory?'<a href="'+esc(opt.report('portfolio.html#present=conclusion'))+'">返回汇报</a>':'')+btn('method','计算方法与限制 '+icon('help'),'tu-link')+'</div>';
      bindChart(r);refreshMemory();
      $('#tu-date').onchange=e=>{if(guardReset()){reset(e.target.value);opt.onDate(month);}else e.target.value=month;};
      if(!decided){
        if($('#tu-why'))$('#tu-why').oninput=e=>hypothesis=e.target.value;
        if($('#tu-origin'))$('#tu-origin').onchange=e=>origin=e.target.value;
        $('#tu-drop').onchange=e=>edit({...params,drop:e.target.value,policy:e.target.value==='none'?'full':params.policy==='full'?'iv':params.policy});
        if($('#tu-policy'))$('#tu-policy').onchange=e=>edit({...params,policy:e.target.value});
      }else if(!saved){
        $('#tu-note').oninput=e=>{note=e.target.value;$('.tu-error').textContent=err='';};
        $('#tu-choice').onchange=e=>{choice=e.target.value;};
      }
    }
    function show(title,html,action='知道了'){
      const d=document.createElement('dialog');d.className='tu-dialog';
      d.innerHTML='<div><h2>'+title+'</h2><button aria-label="关闭">'+icon('fail')+'</button></div>'+html+
        '<button class="tu-main">'+action+'</button>';
      for(const b of d.querySelectorAll('button'))b.onclick=()=>d.close();
      d.onclose=()=>d.remove();document.body.appendChild(d);d.showModal();
    }
    function explain(what){
      if(what==='help')show('第一次做组合调优',
        '<h3>01　先改一项</h3><p>初始示例只改变大盘权重，其余不动。也可以点「AI 调参建议」，查看模型的理由后再填入。</p>'+
        '<h3>02　运行对照回测</h3><p>点绿色按钮，把候选与原版 V10 放在同一段历史里比较。除了看夏普，还要看最大回撤、波动和两档成本下的收益。每轮最多保留 3 组方案。</p>'+
        (opt.onArchive?'<h3>03　复核与归档</h3><p>运行后自动保留初筛结果，包括未通过的方案。点「查看实验与复核」可提交给复核人。预览、切换成本和查看旧方案均不重复归档。</p>':'')+
        '<h3>个人回看与研究日志</h3><p>也可以锁定一组参数，单独回看随后 6 个月的表现。写下判断并保存到「研究日志」。个人回看不改变审批状态。</p>','开始操作');
      else if(what==='inspect')show(month+' 月末巡检','<p>只有检查月及以前的数据会进入 AI 复核。没有预警时也可以按月检查。</p>'+
        obs.triggers.map((t,i)=>'<h3>'+t.name+'　'+(i===1?num(t.value)+'×':pct(t.value))+'</h3><p>'+(t.hit?'触发预警':'未触发')+'　·　'+esc(t.rule)+'</p>').join(''));
      else show('计算方法与限制',
        '<h3>资金如何分配</h3><p>基准 V10 每月按 90% 主动组合 V0 和 10% 美股大盘配置。候选先分给大盘和额外现金，剩余资金进入主动组合。暂停一项时，该项预算可以在组合内留作现金，或按其他策略的逆波动率重新分配。</p>'+
        '<h3>如何比较</h3><p>复用已计费的 10 bp 和 20 bp 两套主动组合月账。每月按权重合成净收益，初始净值归一为 1。未另计外层换仓的费用。夏普用相对现金的月收益计算并年化，回撤仅按月末净值计算。</p>'+
        '<h3>四项初筛标准</h3><p>单边 10 bp 下，最大回撤不加深、年化波动率不增加。10 bp 和 20 bp 两种成本下，累计净收益各自落后基准不超过 1 个百分点。切换查看成本不会改变标准。</p>'+
        '<h3>检验的边界</h3><p>这里仅复算组合层权重，不重训选股模型，也不重新模拟逐笔订单。后续区间使用同一份开发期历史数据，重复回看不能作为独立样本外证据。</p>');
    }
    function payload(){
      return {study:'R1 allocation-v2',version:data.meta.commit,asOf:month,extracted:A.packet(data,month),answers,params,idea,source,selected,
        history:tests,followingSix:after,decision:choice,note,assumptions:'历史月账，不含新增外层换仓成本。仅研究，不下单。'};
    }
    function log(){
      const line=r=>r.from+' 至 '+r.to+' · '+gateText(r)+'\nV10　'+numbers(r.base)+'\n候选　'+numbers(r.candidate)+'\n20 bp 累计净收益　'+pct(r.baseCost.ret)+' → '+pct(r.cost.ret);
      return ['组合调优 · '+month+' · '+choice+' · '+String(data.meta.commit).slice(0,7), spec(params)+'　来源 '+source,idea&&!Object.values(answers).some(a=>same(a.proposal,idea)&&a.proposal.reason===idea.reason)?'提案依据　'+idea.reason+'\n反证条件　'+idea.challenge:'',
        ...Object.values(answers).filter(x=>x.proposal).map(x=>x.source+'　'+spec(x.proposal)+'\n'+x.proposal.reason+'\n反证条件　'+x.proposal.challenge),
        ...tests.map((t,i)=>(selected===i?'已锁定':'已测试')+' 0'+(i+1)+' · '+spec(t.params)+' · '+t.source+(t.archived?' · '+t.archived.id:'')+(t.manual?'\n研究假设　'+t.manual:'')+'\n'+line(t.r)),
        after?'后续复核　'+line(after):trial()?'后续月份不足，未做后验复核。':'保持 V10，未锁定新方案。','研究员判断　'+note.trim(),
        '使用开发期月账。仅复算组合配置，不改变实盘。'].filter(Boolean).join('\n\n');
    }
    const bring=(selector)=>{const el=$(selector);if(!el)return;
      if(el.getBoundingClientRect().top<80||el.getBoundingClientRect().bottom>innerHeight)el.scrollIntoView({block:'center'});
    };
    function revealResult(){
      const block=$('.tu-gates');
      if(matchMedia('(max-width:760px)').matches)block.scrollIntoView({block:'center'});
      else bring($('.tu-receipt')?'.tu-receipt':'.tu-gates');
    }
    function runOne(p,from,hypothesis){
      let idx=tests.findIndex(t=>same(t.params,p));
      if(idx<0&&tests.length<3){
        tests.push({params:A.check(p),source:from,idea:hypothesis,r:A.run(data,month,p)});idx=tests.length-1;
      }
      if(tests[idx]){tests[idx].source=from;tests[idx].idea=hypothesis;tests[idx].manual='';}
      return idx;
    }
    function series(ideas){
      const unique=tests.map(t=>t.params);
      for(const {proposal:p} of ideas)if(!unique.some(q=>same(q,p)))unique.push(p);
      if(unique.length>3)return '本轮最多保留 3 种配置。请单独填入建议或先记录本轮判断。';
      const groups=[];
      for(const entry of ideas){
        const group=groups.find(g=>same(g[0].proposal,entry.proposal));
        if(group)group.push(entry);else groups.push([entry]);
      }
      const indices=groups.map(group=>{
        const p=group[0].proposal;
        const summarize=key=>group.map(x=>x.source+'　'+(x.proposal[key].length>190?x.proposal[key].slice(0,189)+'…':x.proposal[key])).join('\n');
        const combined=group.length===1?p:{...p,reason:summarize('reason'),challenge:summarize('challenge')};
        const index=runOne(p,group.map(x=>x.source).join(' / '),combined);
        saveTrial(tests[index]);
        return index;
      });
      selected=indices[0];
      ({params,source,idea}=tests[selected]);fees=10;paint();
      requestAnimationFrame(()=>$('.tu-history').scrollIntoView({block:'center'}));
    }
    function ai(){
      window.SFAdvisor.open({packet:A.packet(data,month),esc,answers,guide,onSeries:series,onApply:(p,s)=>{
        const proposed=A.validate(p);
        edit(proposed,s,proposed);
        requestAnimationFrame(()=>bring('.tu-go'));
      }});
    }
    root.onclick=async e=>{
      const b=e.target.closest('button[data-tu]');if(!b||b.disabled||saving)return;
      const [which,v]=b.dataset.tu.split(':');
      const a=which==='lockmobile'?'freeze':which;
      if(['inspect','help','method'].includes(a))return explain(a);
      if(a==='ai')return ai();
      if(a==='related'&&relatedId)return opt.openRecord(relatedId,month);
      if(a==='record'&&trial()?.archived)return opt.openRecord(trial().archived.id,month);
      if(a==='retry'&&trial()?.archiveError){saveTrial(trial());paint();revealResult();return;}
      if(a==='see')return revealResult();
      if(a==='change')return $('.tu-sidehead').scrollIntoView({block:'center'});
      if(a==='weight'||a==='cash'){if(params[a]!==Number(v))edit({...params,[a]:Number(v)});}
      if(a==='reset')edit(A.base,'V10 基准');
      if(a==='metric'){metric=v;paint();}
      if(a==='fees'){fees=Number(v);paint();}
      if(a==='period'){viewNext=v==='next';paint();}
      if(a==='new'){if(guardReset())reset(month);return;}
      if(a==='run'||a==='pick'){
        const idx=a==='pick'?Number(v):runOne(params,source,idea);
        if(!tests[idx])return;
        if(a==='run'){
          const t=tests[idx];t.manual=idea?'':hypothesis.trim();
          if(!idea&&(t.manual||origin!=='研究员提案'))t.source=origin;
          saveTrial(t);
          if(!idea){hypothesis='';origin='研究员提案';}
        }
        selected=idx;({params,source,idea}=tests[idx]);paint();revealResult();return;
      }
      if(a==='keep'||a==='freeze'){
        if(a==='freeze'&&!trial())return;
        decided=true;after=trial()?A.run(data,month,params,'future'):null;
        viewNext=Boolean(after);choice=trial()?.r.passed?'继续观察':'保留 V10';fees=10;
        paint();bring('.tu-sidehead');return;
      }
      if(a==='export')return opt.saveFile(JSON.stringify(payload(),null,2),'Stoneflow-R1-'+month+'.json','application/json');
      if(a==='save'){
        if(!note.trim()){err='请写下判断依据，方便下次复核。';$('.tu-error').textContent=err;$('#tu-note').focus();return;}
        saving=true;paint();
        try{storeOK=await opt.record(log());saved=true;}
        catch(ex){err=ex.message;}
        finally{saving=false;paint();bring(saved?'.tu-saved':'.tu-error');}return;
      }
      if(a==='journal')return opt.journal();
      if(e.detail===0)root.querySelector('[data-tu="'+b.dataset.tu+'"]')?.focus({preventScroll:true});
    };
    reset(month);
    if(['live','compare'].includes(opt.example))ai();
    return {date:()=>month,guardReset,unsaved,loadPlan,refreshMemory};
  }
  window.SFTuner={mount};
})();
