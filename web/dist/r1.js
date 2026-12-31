(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = JSON.parse($('r1-data').textContent);
  const isHome = document.querySelector('main.page').dataset.page === 'alpha';
  const legs = {core:'核心动量', ibes:'盈利预期修正', issuance:'净股权发行', ipca:'OLS + IPCA6'};
  const palette = ['#1b6263','#ad773e','#5b7499','#9b4d3b','#68795a'];
  const tones = ['#245956','#bf9252','#83a5a1','#517776','#d6b977'];
  const exhibits=window.StoneLab;
  let example=null,caseId='';
  const hasChart=()=>!example&&view!=='capacity';
  const pct = (v,n=2) => v==null ? '—' : (v*100).toFixed(n)+'%';
  const fmt = (v,n=2) => v==null ? '—' : v.toFixed(n);
  const usd = v => '$'+Math.round(v).toLocaleString('en-US');
  const signed = v => (v>0?'+':'')+pct(v);
  const full = (source, account, bp=10) => source.plans.find(p=>p.account===account && p.bp===bp && !p.drop);
  const button = (attr,fn) => document.querySelectorAll('[data-'+attr+']').forEach(el=>el.addEventListener('click',()=>fn(el.dataset[attr])));
  const mark = (attr,v) => document.querySelectorAll('[data-'+attr+']').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset[attr]===String(v))));
  let view, account, drop, bp, mode, dateIndex, dates, series, selection, tableRows, scale, base;
  const capacity = data.oos.capacity;
  if(!isHome){
    capacity.forEach((item,i)=>$('aum').add(new Option(usd(item.aum),i)));
    $('aum').onchange = e => {scale=Number(e.target.value); render();};
    $('remove').onchange = e=>{drop=e.target.value; render();};
    $('csv').onclick = exportTable;
  } else {
    $('base').onchange=e=>{base=e.target.value;render();};
    $('crisis').onclick=()=> {dateIndex=dateIndex===data.dates.indexOf('2020-03')?130:data.dates.indexOf('2020-03');paint();};
  }
  for (const source of data.sources) {
    const row=document.createElement('div');
    const label=document.createElement('span');
    const path=document.createElement('code');
    label.textContent=source.name;
    path.textContent=source.path;
    row.append(label,path);
    $('references').append(row);
  }
  function readState(){
    const state = new URLSearchParams(location.hash.slice(1));
    account=state.get('account')==='V0'||state.get('variant')==='V0'?'V0':'V10';
    bp=state.get('bp')==='20'?20:10;
    mode=state.get('mode')==='drawdown'?'drawdown':'nav';
    base=['other','market'].includes(state.get('base'))?state.get('base'):'default';
    drop=Object.hasOwn(legs,state.get('drop'))?state.get('drop'):'ipca';
    scale=capacity.findIndex(p=>String(p.aum)===state.get('aum'));
    if(scale<0)scale=2;
    view=state.get('sample')==='oos'?'oos':state.get('view');
    caseId=state.get('case')||'';
    if(isHome)view='home';
    else if(!Object.hasOwn(exhibits.sources,view)&&!['cost','capacity','oos'].includes(view))view='compare';
    dateIndex=Math.max(1,(view==='oos'?data.oos.dates:data.dates).indexOf(state.get('month')));
    if(dateIndex===1 && !state.has('month'))dateIndex=Infinity;
    render();
    if(state.has('sources')){
      const panel=$('sources');
      panel.open=true;
      panel.scrollIntoView({block:'start'});
    }
  }
  let scrubTimer;
  function saveState(){
    clearTimeout(scrubTimer);
    const state=new URLSearchParams();
    if(view==='oos')state.set('sample','oos');
    if(view==='compare')state.set('drop',drop);
    if(view==='cost'||view==='capacity')state.set('view',view);
    if(view==='capacity')state.set('aum',capacity[scale].aum);
    if(account==='V0'&&view!=='capacity')state.set('account',account);
    if(view==='compare'&&bp===20)state.set('bp',20);
    if(view==='home'&&base!=='default')state.set('base',base);
    if(view!=='capacity'&&mode==='drawdown')state.set('mode',mode);
    if(view!=='capacity'&&dateIndex<dates.length-1)state.set('month',dates[dateIndex]);
    const url=new URL(location.href);
    url.hash=example?example.hash:state.toString();
    if(!isHome){
      const token=example?example.hash:(state.toString()||'drop=ipca');
      $('capture').href=document.querySelector('#sf-global a[data-sf-local]').getAttribute('href').split(/[?#]/)[0]+'#project=alpha_r1&tab=journal&from='+encodeURIComponent(token);
    }
    if(url.href!==location.href){
      try {history.replaceState(null,'',url);}
      catch(error){if(error.name!=='SecurityError')throw error;}
    }
  }
  button('account',a=>{account=a;render();});
  button('mode',m=>{mode=m;mark('mode',mode);paint();});
  button('bp',b=>{bp=Number(b); render();});
  button('view',v=>{view=v;caseId='';dateIndex=Infinity;render();});
  function render(){
    dates=view==='oos'?data.oos.dates:data.dates;
    dateIndex=Math.min(dateIndex,dates.length-1);
    mark('account',account); mark('mode',mode); mark('bp',bp); mark('view',view);
    const custom=Object.hasOwn(exhibits.sources,view);
    document.querySelector('.settings').hidden=custom||view==='capacity';
    example=null;
    if(!isHome){
      $('lab-label').hidden=$('lab-panel').hidden=!custom;
      $('panel').hidden=custom;
      if(custom){
        const active=r=>{
          example=r;
          $('lab-heading').textContent=r.heading;
          $('lab-label').innerHTML='<b>'+r.scope+'</b><span>'+r.period+'</span>';
          const related={net:'交易成本',restore:'资金与风险',short:'历史回放'};
          $('resume').href='portfolio.html#present='+r.chapter+(related[view]?'':'&case='+r.choice)+(view==='auction'?'&exhibit=auction':'');
          $('resume').textContent='回到汇报 · '+(view==='auction'?'五日容量':related[view]||r.name);
          saveState();
        };
        active(exhibits.mount($('lab-experiment'),view,caseId,active));
        return;
      }
      $('eval-heading').textContent=({compare:'移除单项策略后的收益与风险',cost:'两档单边交易费率的收益对照',capacity:'大额订单与成交量约束',oos:'2026 年前九个月历史回放'})[view];
    }
    $('account-caption').textContent=account==='V10'?'90% 四策略组合 + 10% 美股大盘':'100% 四策略组合';
    if(isHome)home(); else review();
    if(view!=='capacity')paint();else saveState();
  }
  function home(){
    $('base').value=base;
    const p=full(data,account),other=account==='V10'?'V0':'V10';
    const comparison=base==='other'?[other,full(data,other)]:base==='market'?['美股大盘',data.benchmarks.market]:
      account==='V10'?['九成现金 + 一成市场',data.benchmarks.passive]:['现金基准',data.benchmarks.cash];
    series=[[account,p],comparison];
    $('stats').innerHTML=[['复合年化收益',pct(p.cagr)],['超额夏普',fmt(p.sharpe)],['年化波动率',pct(p.vol)],
      ['月末最大回撤',pct(p.mdd)],['期末净值',fmt(p.nav.at(-1),3)]].map(([k,v])=>'<div><span>'+k+'</span><strong>'+v+'</strong></div>').join('');
    $('review-link').href='evaluation.html#drop=ipca&account='+account;

  }
  function monthDetail(){
    const w=data.weights[dateIndex-1],mkt=account==='V10'?.1:0;
    const items=Object.keys(legs).map(k=>[legs[k],w[k]*(1-mkt),'portfolio.html#leg='+k]);
    if(mkt)items.push(['美股大盘',mkt,'portfolio.html#performance']);
    $('bar').innerHTML=items.map(([,weight],i)=>'<i style="flex:'+weight+';background:'+tones[i]+'"></i>').join('');
    $('budget').innerHTML=items.map(([name,weight,url],i)=>'<a href="'+url+'"><span class="desc"><i style="--tone:'+tones[i]+'"></i>'+name+'</span><b>'+pct(weight)+'</b></a>').join('');
    $('asof').textContent=w.month;
    const j=dateIndex-1, a=full(data,'V0').returns[j]*(1-mkt), b=data.benchmarks.market.returns[j]*mkt;
    $('monthly').textContent='当月 '+signed(a+b)+(mkt?'　主动 '+fmt(100*a)+' / 市场 '+fmt(100*b)+' 个百分点':'　全部来自主动组合');
    $('crisis').textContent=w.month==='2020-03'?'返回样本末月':'回看 2020 年 3 月';
  }
  function drawTable(head,rows){
    tableRows=[head,...rows];
    $('comparison').innerHTML='<thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map((row,i)=>'<tr class="'+(i===selection?'selected':'')+'"><th scope="row">'+
        (view!=='capacity'&&i<series.length?'<i class="dot" style="--tone:'+palette[i]+'"></i>':'')+
        row[0]+'</th>'+row.slice(1).map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+'</tbody>';
  }
  if(!isHome){
    const frame=$('comparison').parentElement;
    new ResizeObserver(()=>{$('scroll-tip').hidden=frame.scrollWidth<=frame.clientWidth;}).observe($('comparison'));
  }
  function exportTable(){
    const path=example?example.key+'-'+example.choice:[account,view,view==='compare'?drop+'-'+bp+'bp':''].filter(Boolean).join('-');
    const fields=['R1 · '+(view==='capacity'?'V0':account),$('window').textContent,$('graph-label').textContent,
      view==='compare'?legs[drop]+' / '+bp+' bp':'',data.meta.commit];
    const rows=example?[[example.name,example.scope,example.period,example.ref,example.choice],...example.rows,[example.text],[example.caption]]:[fields,...tableRows,[$('reading').innerText]];
    const content=rows.map(r=>r.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='Stoneflow-R1-'+(view==='capacity'?'V0-capacity':path)+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function explain(heading, ...notes){
    $('reading').innerHTML='<h3>'+heading+'</h3>'+notes.map(n=>'<p>'+n+'</p>').join('');
  }
  function review(){
    const compare=view==='compare', cost=view==='cost', limited=view==='capacity',oos=view==='oos';
    const [chapter,title]=compare?['allocation','资金与风险']:limited?['execution','五日容量']:oos?['conclusion','历史回放']:['costs','交易成本'];
    $('resume').href='portfolio.html#present='+chapter;
    $('resume').textContent='回到汇报 · '+title;
    $('choice').hidden=$('fees').hidden=!compare;
    $('scale').hidden=$('capacity-bars').hidden=!limited;
    $('remove').value=drop;
    $('aum').value=String(scale);
    $('window').textContent=oos||limited?'2026.01 – 09 · 9 个月临时回放':'2015.02 – 2025.11 · 开发期 130 个月';
    $('plot-controls').hidden=$('plot-view').hidden=$('legend').hidden=limited;
    selection=0;
    if(limited){
      selection=scale;
      const p=capacity[scale],share=p.notional_over_5pct/p.gross_notional;
      $('graph-label').textContent='超过 5% 参与率的订单金额占比';
      drawTable(['V0 资金规模','参与率中位数','参与率 P90','参与率 P99','超标订单总额','超标金额占比'],
        capacity.map(t=>[usd(t.aum),pct(t.participation_median,4),pct(t.participation_p90,3),pct(t.participation_p99,2),usd(t.notional_over_5pct),pct(t.notional_over_5pct/t.gross_notional)]));
      $('capacity-bars').innerHTML=capacity.map((v,i)=>{
        const value=v.notional_over_5pct/v.gross_notional;
        return '<div class="'+(i===scale?'selected':'')+'"><label>'+usd(v.aum)+'<b>'+pct(value)+'</b></label><div><i style="width:'+pct(value)+'"></i></div></div>';
      }).join('');
      explain('资金规模与成交限制','在 <strong>'+usd(p.aum)+'</strong> 的 V0 情景中，约 <strong>'+pct(share)+'</strong> 的订单金额来自参与率超过 5% 的订单。',
        '参与率按单笔交易金额除以该股过去 20 日平均日成交额估算。P90 表示 90% 的有效订单不超过这一数值。',
        '仅覆盖四策略主动账户。部分订单缺少成交量数据，线性估计未计入非线性冲击、真实借券和结算限制，无法确认可承接的资金上限。');
      return;
    }
    const source=oos?data.oos:data;
    const p=full(source,account,compare?bp:10),stress=full(source,account,20);
    let rows;
    if(compare){
      const reduced=policy=>data.plans.find(v=>v.account===account&&v.bp===bp&&v.policy===policy&&v.drop===drop);
      const a=reduced('cash'),b=reduced('iv');
      series=[['完整 '+account,p],['移除后留现金',a],['移除后重配',b]];
      rows=series;
      $('graph-label').textContent='移除 '+legs[drop]+' 后';
      const change=v=>(v>=0?'上升 ':'下降 ')+fmt(Math.abs(v));
      const interval=b.delta?'重配的夏普差 95% 区间为 ['+fmt(b.delta.lo)+', '+fmt(b.delta.hi)+']，'+
        (b.delta.hi<0?'整个区间低于零。':'区间包含零，差异仍有不确定性。'):'此组未提供配对区间，差异仅作历史描述。';
      const allocation=data.weights.reduce((sum,w)=>sum+w[drop],0)/data.weights.length*(account==='V10'?0.9:1);
      const context=bp===10?[legs[drop]+' 平均占用 '+pct(allocation)+' 的资金，对完整组合净超额收益方差的贡献为 '+pct(data.risk[account][drop])+'。']:[];
      explain('剩余资金的两种安排',...context,'留在现金账户时，其他策略预算不变，复合年化为 <strong>'+pct(a.cagr)+'</strong>。按逆波动重新分给其余策略后，复合年化为 <strong>'+pct(b.cagr)+'</strong>。',
        '重配后夏普'+change(b.sharpe-p.sharpe)+'，月末最大回撤从 '+pct(p.mdd)+' 变为 <strong>'+pct(b.mdd)+'</strong>。',interval);
    }else if(cost){
      rows=series=[['单边 10 bp',p],['单边 20 bp',stress]];
      $('graph-label').textContent='交易费率翻倍';
      explain('费率翻倍后的收益变化','单边费率从 0.10% 提高到 0.20%，年化收益减少 <strong>'+fmt(100*(p.cagr-stress.cagr))+' 个百分点</strong>，夏普从 '+fmt(p.sharpe)+' 变为 '+fmt(stress.sharpe)+'。',
        '两套方案沿用相同的风险预算，分别计算持仓和费用。费用列包括交易、借券、融资和展期等模拟开支。市场部分没有另计复制费用。',
        '费率压力没有覆盖全部流动性风险。可在资金容量页检查大额订单的参与率。');
    }else{
      const other=account==='V10'?'V0':'V10';
      const reference=account==='V10'?['九成现金 + 一成市场',source.benchmarks.passive]:['现金基准',source.benchmarks.cash];
      series=[[account+' · 10 bp',p],[other+' · 10 bp',full(source,other)],reference,['美股大盘',source.benchmarks.market]];
      rows=[...series,[account+' · 20 bp',stress]];
      $('graph-label').textContent='冻结规则后的九个月';
      explain('换一段行情再验证','冻结选股模型和配权规则后，'+account+' 九个月累计收益 <strong>'+pct(p.total)+'</strong>，对照为 '+pct(reference[1].total)+'。费率升至 20 bp 后累计收益为 '+pct(stress.total)+'。',
        '2026 年 2–9 月的分析师数据与股票使用临时映射，尚待正式链接核验。样本较短，年化指标只作参考。',
        '以 R1 月账（60d87ed）为准，与课件的收益差异仍待核对。策略在这段历史结束后才定稿。20 bp 仅有汇总。');
    }
    const headings=['方案',oos?'累计收益':'复合年化','年化波动','超额夏普','月末最大回撤',oos?'市场 β':'月均换手'];
    if(cost) headings.push('年化费用');
    drawTable(headings,rows.map(([name,v])=>{
      const r=[name,pct(oos?v.total:v.cagr),pct(v.vol),fmt(v.sharpe,3),pct(v.mdd),oos?fmt(v.beta,3):pct(v.turnover)];
      if(cost)r.push(pct(v.fees_ann));return r;
    }));
  }
  function paint(scrubbing=false){
    if(!hasChart())return;
    const w=$('plot').clientWidth,h=$('plot').clientHeight;
    if(!w||!h)return;
    const dd=mode==='drawdown',values=series.map(([,p])=>p[mode]),n=dates.length-1;
    const left=dd?53:40,right=11,top=15,bottom=h-29;
    const low=Math.min(...values.flat()),high=Math.max(...values.flat());
    const step=(high-low||.01)/4, unit=10**Math.floor(Math.log10(step));
    const tick=([1,1.25,1.5,2,2.5,3,4,5,6,7,8,10].find(s=>s*unit>=step)||10)*unit;
    const min=dd?Math.floor(low/tick)*tick:Math.min(low,1)-step*.12;
    const max=dd?0:min+Math.ceil((high-min)/tick)*tick;
    const x=i=>left+(w-left-right)*i/n,y=v=>top+(bottom-top)*(max-v)/(max-min);
    const val=v=>dd?pct(v,2):fmt(v,3);
    let svg='<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#31765b" stop-opacity=".14"/><stop offset="1" stop-color="#31765b" stop-opacity=".01"/></linearGradient></defs>';
    for(let v=dd?min:Math.ceil(min/tick)*tick;v<=max+tick*.001;v+=tick){
      svg+='<path d="M'+left+' '+y(v)+'H'+(w-right)+'" stroke="#d7e0d7" stroke-dasharray="3 4"/><text x="'+(left-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+(dd?pct(Math.abs(v)<1e-8?0:v,tick<.01?1:0):fmt(v,tick<.025?3:2))+'</text>';
    }
    const labels=n<12?[0,3,6,9]:w<550?[0,48,96,n]:[0,24,48,72,96,n];
    for(const i of labels)svg+='<text x="'+x(i)+'" y="'+(h-5)+'" text-anchor="'+(i===0?'start':i===n?'end':'middle')+'">'+(n<12?(i===0?'初值':dates[i].slice(5)+' 月'):dates[i].slice(0,4))+'</text>';
    const line=arr=>arr.map((v,j)=>(j?'L':'M')+x(j).toFixed(2)+' '+y(v).toFixed(2)).join('');
    if(!dd)svg+='<path d="'+line(values[0])+'V'+bottom+'H'+left+'Z" fill="url(#shade)"/>';
    for(let i=values.length-1;i>=0;i--)svg+='<path d="'+line(values[i])+'" fill="none" stroke-linejoin="round" stroke="'+palette[i]+'" stroke-width="'+(i?1.85:2.6)+'"/>';
    svg+='<path stroke="#739485" d="M'+x(dateIndex)+' '+top+'V'+bottom+'" stroke-dasharray="3 3"/>';
    values.forEach((arr,i)=>{svg+='<circle cx="'+x(dateIndex)+'" cy="'+y(arr[dateIndex])+'" r="4.5" fill="'+palette[i]+'" stroke="#fff" stroke-width="1.5"/>';});
    $('curve').setAttribute('viewBox','0 0 '+w+' '+h);
    $('curve').innerHTML=svg;
    $('legend').innerHTML=series.map(([name],i)=>'<span><i style="--tone:'+palette[i]+'"></i>'+name+' <b>'+val(values[i][dateIndex])+'</b></span>').join('');
    $('date').textContent=dates[dateIndex];$('month').max=n;$('month').value=dateIndex;
    $('month').setAttribute('aria-valuetext',dates[dateIndex]+' '+$('legend').textContent);
    $('curve').setAttribute('aria-label',(dd?'回撤':'净值')+'走势，'+dates[dateIndex]+'，'+$('legend').textContent);
    $('curve').onpointermove=$('curve').onpointerdown=e=>{
      const next=Math.max(1,Math.min(n,Math.round((e.clientX-$('curve').getBoundingClientRect().left-left)/(w-left-right)*n)));
      if(dateIndex!==next){dateIndex=next;paint(true);}
    };
    if(isHome)monthDetail();
    if(scrubbing){
      clearTimeout(scrubTimer);
      scrubTimer=setTimeout(saveState,160);
    }else saveState();
  }
  $('month').oninput=e=>{dateIndex=Number(e.target.value);paint(true);};
  window.addEventListener('resize',()=>{if(hasChart())paint();});
  window.addEventListener('hashchange',readState);
  readState();
})();
