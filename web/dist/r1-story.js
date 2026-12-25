(() => {
  'use strict';
  const root = document.getElementById('r1-story');
  const get = id => root.querySelector('#rs-' + id);
  const pages = [...root.querySelectorAll('section[data-label]')];
  const pct = (x,d=2) => (100*x).toFixed(d) + '%';
  const num = x => x.toFixed(2);
  const index = i => String(i+1).padStart(2,'0');
  const money = x => (x>0?'+':'')+x.toFixed(1)+' 万';
  const fmtY = (x,key) => key === 'nav' ? x.toFixed(1) : pct(x,0);
  let data;
  try {
    data = JSON.parse(document.getElementById('r1-data').textContent);
    if (data.meta.baseline !== 'four_iv_k6_r1' || !data.meta.verified || data.weights.length !== 130) throw Error();
  } catch {
    get('error').hidden = false;
    return;
  }
  const plan = (account='V10',bp=10,policy='full',sample=data) => sample.plans.find(r =>
    r.account === account && r.bp === bp && r.policy === policy && (policy === 'full' || r.drop === 'ipca'));
  const main = plan(), active = plan('V0');
  const series = [['V10',main,'#1b6263'],['V0',active,'#ad773e'],['被动对照',data.benchmarks.passive,'#597198']];
  const table = (rows,oos=false) =>
    '<table><thead><tr><th>方案</th><th>'+(oos?'累计收益':'复合年化')+'</th><th>最大回撤</th><th>超额夏普</th></tr></thead><tbody>'+
    rows.map(([name,r])=>'<tr><th scope="row">'+name+'</th><td>'+pct(oos?r.total:r.cagr)+'</td><td>'+pct(r.mdd)+'</td><td>'+num(r.sharpe)+'</td></tr>').join('')+'</tbody></table>';
  get('hero').innerHTML = [['复合年化收益',pct(main.cagr)],['年化波动率',pct(main.vol)],['超额夏普',num(main.sharpe)],['月末最大回撤',pct(main.mdd)]]
    .map(([title,value])=>'<div><small>'+title+'</small><strong>'+value+'</strong></div>').join('');
  const legs = [
    ['core','核心动量','Core V2','沿着价格趋势选股','结合盘中动量与股价接近一年高点的程度，每月买入得分前 10%、卖空后 10%，并对冲部分市场风险。','趋势逆转时，前期强势的股票可能跌得更快。'],
    ['ibes','盈利预期修正','IBES6','跟踪盈利预测的上调与下调','统计上调与下调盈利预测的人数，用六个月数据平滑信号。买入上修较多的股票，卖空下修较多的股票。','分析师可能只是在追随股价，信息也可能已被市场消化。'],
    ['issuance','季度净发行','NET ISSUANCE','对比公司股数的扩张与收缩','每季度比较过去 252 个交易日调整后的股数变化。买入股数收缩较多的公司，卖空股数扩张较多的公司。','增发也可能为高回报项目融资，缩股未必意味着低估。'],
    ['ipca','收益与风险建模','OLS18 + IPCA6','让共同风险参与仓位分配','OLS 用 18 项股票特征估计预期收益。IPCA 用六个潜在因子估算共同风险，帮助这一子策略避免重复承担相似风险。','模型参数冻结，特征和风险之间的关系可能随市场变化。']
  ];
  get('list').innerHTML = legs.map(([key,name],i)=>{
    const avg=data.weights.reduce((s,w)=>s+w[key],0)*.9/data.weights.length;
    return '<button data-leg="'+key+'"><small>'+index(i)+'</small>'+name+'<b>'+pct(avg)+'</b></button>';
  }).join('');
  const legButtons=[...get('list').querySelectorAll('button')];
  function showLeg(i){
    const [key,,title,heading,idea,limit]=legs[i];
    legButtons.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.leg===key)));
    get('detail').innerHTML='<small>'+title+'</small><h3>'+heading+'</h3><p>'+idea+'</p><p class="rs-caption">风险　'+limit+'</p>';
  }
  legButtons.forEach((btn,i)=>btn.onclick=()=>showLeg(i));
  showLeg(0);

  function net(){
    const a=+get('budget').value, held=+get('held').value, target=(a*3-100)/10, diff=target-held;
    get('a').value=a+' 万元';
    get('position').value=money(held)+'元';
    get('net').innerHTML=[['A 多头',a/5],['B 空头',(a-100)/10],['合计目标',target]].map(([label,x])=>
      '<div class="rs-bar">'+label+'<div><i style="left:'+ (50+Math.min(x,0)*2.5)+'%;width:'+(Math.abs(x)*2.5)+'%;background:'+(x<0?'#ac6038':'#247657')+'"></i></div><b>'+money(x)+'</b></div>'
    ).join('')+'<h3>'+(Math.abs(diff)<1e-7?'无需再交易':(diff>0?'需买入 ':'需卖出 ')+Math.abs(diff).toFixed(1)+' 万元')+'</h3>';
  }
  get('budget').oninput=get('held').oninput=net;
  get('reset').onclick=()=>{get('budget').value=60;get('held').value=0;net();};
  net();

  get('legend').innerHTML=series.map(([s,,color])=>'<span style="--swatch:'+color+'">'+s+'</span>').join('');
  let mode='nav';
  const modes=[...root.querySelectorAll('[data-plot]')];
  function plot(){
    const box=get('chart'), width=box.clientWidth, height=box.clientHeight;
    if(!width || !height)return;
    root.querySelector('#performance h2').textContent=mode==='nav'
      ?'配置 10% 大盘仓位后，年化收益从 '+pct(active.cagr)+' 升至 '+pct(main.cagr)
      :'配置 10% 大盘仓位后，最大回撤从 '+pct(-active.mdd)+' 收窄至 '+pct(-main.mdd);
    const values=series.flatMap(([,v])=>v[mode]), n=data.dates.length-1;
    const lo=Math.min(...values),hi=Math.max(...values);
    const x=i=>48+(width-62)*i/n;
    const y=v=>12+(height-42)*(hi-v)/(hi-lo);
    let chart='<svg width="100%" height="100%" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="V10、V0 和被动对照的'+(mode==='nav'?'净值':'回撤')+'比较">';
    for(let i=0;i<=3;i++){
      const v=lo+(hi-lo)*i/3;
      chart+='<path d="M48 '+y(v)+'H'+(width-14)+'" stroke="#dbe1d8"/><text x="40" y="'+(y(v)+4)+'" text-anchor="end">'+fmtY(v,mode)+'</text>';
    }
    for(const i of width<520?[0,60,120]:[0,24,48,72,96,120])chart+='<text x="'+x(i)+'" y="'+(height-6)+'" text-anchor="middle">'+data.dates[i].slice(0,4)+'</text>';
    for(const [,v,color] of [...series].reverse())chart+='<polyline fill="none" stroke="'+color+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(v===main?'2.7':'1.9')+'" points="'+v[mode].map((p,i)=>x(i)+','+y(p)).join(' ')+'"/>';
    box.innerHTML=chart+'</svg>';
  }
  modes.forEach(btn=>btn.onclick=()=>{
    mode=btn.dataset.plot;
    modes.forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
    plot();
  });
  if(window.ResizeObserver)new ResizeObserver(plot).observe(get('chart'));
  else window.addEventListener('resize',plot);
  get('perf').innerHTML=table(series);
  const caseMap=new Map();
  function exhibitPage(section,key,choice){
    const show=r=>{
      caseMap.set(section.id,r);
      const title=section.querySelector('h2');
      title.textContent=r.heading;
      section.querySelector('[data-eval]').href='evaluation.html#'+r.hash;
      if(section.id==='execution'){
        const auction=key==='auction';
        const alt=section.querySelector('.rs-jump a:last-child');
        section.querySelector('[data-eval]').textContent=auction?'查看竞价限额':'查看容量测试';
        alt.href='evaluation.html#view='+(auction?'five':'auction');
        alt.textContent=auction?'查看五日容量':'查看竞价限额';
      }
    };
    const r=StoneLab.mount(section.querySelector('.rs-experiment'),key,choice,v=>{show(v);if(presenting)writeRoute();});
    show(r);
  }
  for(const section of pages.filter(p=>p.dataset.exhibit))exhibitPage(section,section.dataset.exhibit,'');
  const engine=window.StoneEngine, book=engine.fromReview(data);
  const workspacePath=get('continue').getAttribute('href').split('#')[0];
  get('monthly').textContent='定期复核 · '+book.at(-1)[0].replace('-','.');
  // Hypothetical operating costs. No trading returns or provider pricing.
  function costOfReview(node){
    const inputs=[['saved','净省时间（分钟）',15],['hour','工时价值（元 / 小时）',200],['api','模型费（元 / 次）',.5],['other','其他增量成本（元 / 次）',5]];
    node.innerHTML='<div class="rs-service">'+inputs.map(([id,label,example])=>'<label>'+label+'<input id="rs-unit-'+id+'" type="number" value="'+example+'" min="'+(id==='hour'?.01:0)+'" step="any" max="1000000"></label>').join('')+'</div>'+
      '<div class="rs-answer" aria-live="polite"></div><p class="rs-caption">示例假设，可现场改。净省时间扣除人工复核与返工，其他成本可计入数据、算力和维护分摊。金额均按一次复核估算，未扣订阅费。</p>'+
      '<div class="rs-business"><button id="rs-unit-zero">试试不节省时间</button><button id="rs-unit-reset">恢复示例</button></div>';
    const update=()=>{
      const fields=inputs.map(([id])=>get('unit-'+id));
      const [minutes,hour,api,other]=fields.map(f=>f.valueAsNumber);
      const target=node.querySelector('.rs-answer');
      if(!fields.every(f=>f.validity.valid&&Number.isFinite(f.valueAsNumber))){
        target.textContent='请填写有效数字。工时价值需大于零，其他金额和时长不能为负。';return;
      }
      const value=minutes*hour/60,cost=api+other,balance=value-cost;
      const stats=[['节省的工时价值','¥'+num(value)],['合计增量成本','¥'+num(cost)],['需要省下',num(cost*60/hour)+' 分钟'],['订阅前净价值',balance<0?'−¥'+num(-balance):'¥'+num(balance)]];
      target.innerHTML='<div class="rs-metrics">'+stats.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+
        '<div class="rs-callout"><b>'+(Math.abs(balance)<.005?'刚好覆盖增量成本。':balance>0?'可用于支付服务费的空间约为 '+num(balance)+' 元 / 次。':'每次复核还差 '+num(-balance)+' 元才能回本。')+'</b>'+
        '<p>面向维护多条策略的小型量化团队，按团队订阅或私有部署收费。试用时记录复核耗时、返工率和真实账单，验证付费意愿。</p></div>';
    };
    node.querySelector('.rs-service').oninput=update;
    get('unit-zero').onclick=()=>{get('unit-saved').value=0;update();};
    get('unit-reset').onclick=()=>{for(const [k,,v] of inputs)get('unit-'+k).value=v;update();};
    update();
  }
  function replay(step){
    if(!['scan','proposal','test','walk','value'].includes(step))step='scan';
    const rolling=step==='walk';
    const heading=root.querySelector('#maintenance h2');
    heading.textContent=rolling?'三种减仓规则的逐月对照':'市场波动触发复核';
    heading.nextElementSibling.textContent=rolling?'固定三套规则。每月末只看过去 36 个月，决定下个月的市场仓位。此处不调用模型。':'2020 年 3 月大盘下跌 13.18%。保持四个选股信号不变，对照市场仓位为 10% 和 5% 时的组合表现。';
    get('continue').href=workspacePath+'#project=alpha_r1&tab=evolve&month='+(rolling?book.at(-1)[0]:'2020-03')+'&via=story&demo='+step;
    get('continue').textContent=rolling?'到工作台查阅逐月决定':'到研究工作台继续实验';
    const a=engine.inspect(book,'2020-03');
    root.querySelectorAll('[data-demo]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.demo===step)));
    const message=(title,body)=>'<div class="rs-callout"><b>'+title+'</b><p>'+body+'</p></div>';
    if(step==='value'){
      heading.textContent='按节省的工时估算复核价值';
      heading.nextElementSibling.textContent='把整理月账、生成提案和记录结果交给穿石。研究员负责验收，价值按节省的工时估算。';
      get('continue').href=workspacePath+'#project=alpha_r1&tab=overview';
      get('continue').textContent='查看团队如何维护 ALPHA';
      costOfReview(get('replay'));
    }else if(step==='scan'){
      get('replay').innerHTML='<div class="rs-metrics">'+[['市场月收益',pct(a.last)],['波动放大',num(a.ratio)+' 倍'],['V10 当前回撤',pct(a.drawdown)],['近一年相对现金',pct(a.excess)]].map(([title,value])=>'<div><small>'+title+'</small><strong>'+value+'</strong></div>').join('')+'</div>'+message('四项指标中三项触发复核','大盘当月跌幅超过 8%，近半年波动超过此前两年的 1.5 倍，组合距近期高点回撤超过 1%。');
    }else if(step==='proposal'){
      get('replay').innerHTML=message('Codex 预拟提案 · 测试 5% 市场仓位','降低市场仓位可能使组合少受大盘震荡影响。如果主动组合也在回撤，降低仓位仍有可能让结果更差。')+'<p class="rs-caption">事先设定四项标准。年化波动和最大回撤均不恶化，10 bp 和 20 bp 下的区间累计收益落后均不超过 1 个百分点。此处展示准备好的案例，不调用在线模型。</p>';
    }else if(rolling){
      const report=engine.walk(book,book.at(-1)[0]);
      const count=report.policies[1].months,gains=report.history.filter(t=>t.direct===5&&t.realized[1]>t.realized[0]).length;
      const verdict=report.policies[2].months===0?'没有一次通过初筛，结果与维持 10% 相同。':'有 '+report.policies[2].months+' 次通过初筛。';
      get('replay').innerHTML='<table class="rs-walk"><thead><tr><th>'+report.from+' – '+report.to+'</th><th>减仓月数</th><th>累计净收益</th><th>最大回撤</th><th>超额夏普</th></tr></thead><tbody>'+
        report.policies.map((t,i)=>'<tr><th><span class="rs-long">'+t.label+'</span><span class="rs-short">'+['固定 10%','触发即降','初筛后降'][i]+'</span></th><td>'+t.months+'</td><td>'+pct(t.stats.ret)+'</td><td>'+pct(t.stats.dd)+'</td><td>'+num(t.stats.sharpe)+'</td></tr>').join('')+'</tbody></table>'+
        message(report.n+' 个月，'+count+' 次触发，'+gains+' 次减仓在次月跑赢。',verdict+'门槛可能过严。历史回放未计额外市场交易费，不能证明 AI 有择时能力。');
    }else{
      const r=engine.trial(book,a.date,5);
      get('replay').innerHTML='<table><thead><tr><th>过去 36 个月</th><th>年化波动</th><th>超额夏普</th><th>最大回撤</th></tr></thead><tbody>'+[r.base,r.candidate].map((x,i)=>'<tr><th>'+(i?'候选 · 5%':'基准 · 10%')+'</th><td>'+pct(x.vol)+'</td><td>'+num(x.sharpe)+'</td><td>'+pct(x.dd)+'</td></tr>').join('')+'</tbody></table>'+message('夏普提高，回撤更深。保留原方案。','四项检查只通过三项。记录未通过的原因，下一轮先看主动组合的风险来源。月账复算未计新增市场复制费用。');
    }
  }
  root.querySelectorAll('[data-demo]').forEach(b=>b.onclick=()=>replay(b.dataset.demo));
  replay('scan');
  get('cost').innerHTML=table([['单边 10 bp',main],['单边 20 bp',plan('V10',20)]]);
  get('oos').innerHTML=table([['V10 · 10 bp',plan('V10',10,'full',data.oos)],['V0 · 10 bp',plan('V0',10,'full',data.oos)],['被动对照',data.oos.benchmarks.passive],['美股市场',data.oos.benchmarks.market]],true);

  let pos=0,presenting=false,notes=false;
  get('nav').innerHTML=pages.map((p,i)=>'<a href="#'+p.id+'"><small>'+index(i)+'</small>'+p.dataset.label+'</a>').join('');
  const links=[...get('nav').children];
  const toc=get('toc'),menu=get('menu');
  toc.innerHTML=pages.map((p,i)=>'<button data-goto="'+i+'"><small>'+index(i)+'</small>'+p.dataset.label+'</button>').join('');
  function toggleMenu(flag){
    menu.setAttribute('aria-expanded',String(flag));toc.hidden=!flag;
    if(flag)toc.children[pos].focus({preventScroll:true});
  }
  menu.onclick=()=>toggleMenu(toc.hidden);
  toc.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    select(+b.dataset.goto,true);menu.focus({preventScroll:true});
  };
  document.addEventListener('click',e=>{if(!toc.hidden&&!toc.contains(e.target)&&e.target!==menu)toggleMenu(false);});
  function writeRoute(){
    const page=pages[pos],ex=caseMap.get(page.id);
    let dest=presenting?'#present='+page.id:'#'+page.id;
    if(presenting&&ex)dest+='&case='+ex.choice+(ex.key==='auction'?'&exhibit=auction':'');
    try{history.replaceState(null,'',dest);}catch(error){if(error.name!=='SecurityError')throw error;}
  }
  function select(i,move=false){
    pos=Math.max(0,Math.min(pages.length-1,i));
    pages.forEach((p,j)=>{
      p.classList.toggle('rs-current',j===pos);
      if(j===pos)links[j].setAttribute('aria-current','step');
      else links[j].removeAttribute('aria-current');
    });
    toggleMenu(false);
    [...toc.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===pos)));
    get('prev').disabled=pos===0;
    get('next').disabled=pos===pages.length-1;
    get('page').value=index(pos)+' / '+index(pages.length-1);
    get('progress').style.width=(100*(pos+1)/pages.length)+'%';
    if(move){
      writeRoute();
      if(presenting){window.scrollTo(0,0);pages[pos].querySelector('details').open=notes;}
      else pages[pos].scrollIntoView({block:'start'});
    }
    plot();
  }
  function present(flag,i){
    presenting=flag;
    document.body.classList.toggle('presenting',flag);
    notes=false;
    get('notes').setAttribute('aria-pressed','false');
    pages.forEach(p=>p.querySelector('details').open=false);
    select(i,true);
    if(!flag && document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  }
  function route(){
    const hash=location.hash.slice(1),params=new URLSearchParams(hash);
    if(params.has('present')){
      const id=params.get('present');
      const previous={netting:'costs',savings:'costs',evidence:'allocation',shorts:'conclusion',maintenance:'conclusion'};
      const target=Object.hasOwn(previous,id)?previous[id]:id;
      const i=Math.max(0,pages.findIndex(p=>p.id===target));
      if(pages[i].dataset.exhibit && id===target){
        const entry=caseMap.get(target);
        const next=target==='execution'&&params.get('exhibit')==='auction'?'auction':pages[i].dataset.exhibit;
        if(entry?.key!==next || params.has('case'))exhibitPage(pages[i],next,params.get('case'));
      }
      return present(true,i);
    }
    if(hash==='shorts')return present(false,pages.findIndex(p=>p.id==='conclusion'));
    if(['maintenance','netting'].includes(hash)){
      if(presenting){present(false,pages.length-1);history.replaceState(null,'','#'+hash);}
      const exercise=document.getElementById(hash);
      exercise.open=true;
      requestAnimationFrame(()=>exercise.scrollIntoView({block:'start'}));
      return;
    }
    if(presenting)present(false,Math.max(0,pages.findIndex(p=>p.id===hash)));
    if(params.has('leg')){
      const id=params.get('leg'), leg=legs.findIndex(([k],i)=>k===id||String(i)===id);
      showLeg(Math.max(0,leg));
      select(1);
      pages[1].scrollIntoView({block:'start'});
    }else select(pages.findIndex(p=>p.id===hash));
  }
  window.addEventListener('hashchange',route);
  function syncNote(){
    notes=pages[pos].querySelector('details').open;
    get('notes').setAttribute('aria-pressed',String(notes));
  }
  pages.forEach((p,i)=>p.querySelector('details').ontoggle=()=>{if(presenting && i===pos)syncNote();});
  const toggleNotes=()=>{
    const d=pages[pos].querySelector('details');
    d.open=!d.open;
    syncNote();
    if(notes)d.scrollIntoView({block:'nearest'});
  };
  get('prev').onclick=()=>select(pos-1,true);
  get('next').onclick=()=>select(pos+1,true);
  get('exit').onclick=()=>present(false,pos);
  get('notes').onclick=toggleNotes;
  const full=get('full');
  if(!document.fullscreenEnabled)full.hidden=true;
  full.onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{full.hidden=true;}
  };
  document.addEventListener('fullscreenchange',()=>full.textContent=document.fullscreenElement?'退出全屏':'全屏');
  document.addEventListener('keydown',e=>{
    if(!presenting||e.altKey||e.ctrlKey||e.metaKey)return;
    const key=e.key.toLowerCase();
    if(key==='escape'){if(!toc.hidden){toggleMenu(false);menu.focus();}else present(false,pos);return;}
    if(e.target.closest('input,textarea,select,[contenteditable]'))return;
    if(key===' '&&e.target.closest('a,button,summary'))return;
    if(['arrowright','pagedown',' '].includes(key))select(pos+1,true);
    else if(['arrowleft','pageup'].includes(key))select(pos-1,true);
    else if(key==='home')select(0,true);
    else if(key==='end')select(pages.length-1,true);
    else if(key==='n')toggleNotes();
    else if(key==='f'&&!full.hidden)full.click();
    else return;
    e.preventDefault();
  });
  let handle;
  function focusPage(){
    if(presenting)return;
    const i=pages.reduce((n,p,j)=>p.getBoundingClientRect().top<Math.max(145,window.innerHeight*.38)?j:n,0);
    if(i!==pos)select(i);
  }
  window.addEventListener('scroll',()=>{
    if(!presenting&&!handle)handle=requestAnimationFrame(()=>{handle=null;focusPage();});
  },{passive:true});
  route();
})();
