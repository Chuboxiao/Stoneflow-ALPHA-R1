(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  if (['localhost','127.0.0.1','[::1]'].includes(location.hostname) && location.pathname.startsWith('/reports/')) {
    $$('a[href="strategies.html"]').forEach(link => { link.href = '/strategies'; });
  }
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const pct = (value, digits=2) => value == null ? '—' : (value * 100).toFixed(digits) + '%';
  const num = (value, digits=2) => value == null ? '—' : Number(value).toFixed(digits);
  let data;
  try {
    data = JSON.parse($('#portfolio-data').textContent);
    if (!data.meta.reconciled || data.monthly.length !== 130) throw Error('结果数据未通过校验');
  } catch (error) {
    $('#load-error').hidden = false;
    $('#load-error').textContent = '无法加载组合结果。请在项目中重新运行 build_report_site.py，再打开 report_site/portfolio.html。';
    $('#present').disabled = true;
    return;
  }
  const main = data.variants.find(v => v.weight === 0.1);
  let weight = 0.1, chartMode = 'nav', inspectIndex = null, chapterIndex = 0, presenting = false;
  const colors = {selected:'#38664d', pure:'#b36945', passive:'#8b9c74', cash:'#b8b9a3', market:'#ad944e'};
  const strategies = [
    {name:'核心动量',tag:'价格趋势 · 多信号',question:'过去的强势，会延续吗？',input:'历史动量、日内动量和距 52 周高点等价格信息。',logic:'组合动量信号形成股票分数，再进行多空构建、波动管理与对冲。',risk:'趋势反转、动量拥挤和市场风格切换；内部多个动量信号也可能高度相似。'},
    {name:'IBES6 盈利预期',tag:'分析师预测 · 六个月窗口',question:'盈利预期正在被上调吗？',input:'I/B/E/S 的预测快照、上调与下调数量及覆盖预测数量。',logic:'将预测修正方向指标做六个月滚动平均，再形成多空目标；替换原小盘腿。',risk:'覆盖不均、链接与调整版本、数据实际可得时间，以及预期变化是否已经被价格反映。'},
    {name:'WQ40 改写版',tag:'量价关系 · 季频持有',question:'价格与成交量的关系透露了什么？',input:'价格高点与成交量的横截面排名及短期关系。',logic:'使用仓库修改后的量价公式形成信号；不是原始 WQ40 公式的直接复现。',risk:'符号选择、股票池排序范围和换手成本；公式不同不代表收益来源独立。'},
    {name:'净发行',tag:'股本变化 · 季频持有',question:'公司在增发，还是回购？',input:'经过调整的股份数量变化，描述净股权发行行为。',logic:'将股本变化转化为选股信号，以较慢的持有频率形成子组合。',risk:'公司行为口径、融资动机差异，以及与规模或价值风格的共同暴露。'},
    {name:'OLS ＋ IPCA',tag:'收益估计 · 风险结构',question:'把收益判断放进共同风险里，会怎样？',input:'多个股票特征；当前主方案沿用旧 K9 分支。',logic:'OLS / Fama–MacBeth 提供收益估计，IPCA 描述协方差结构，再由组合优化形成持仓。',risk:'估计误差、训练窗和模型选择偏差；新 IPCA 重建未取代这条历史分支。'},
  ];
  function metric(label, value, note='') { return `<div class="metric"><span>${esc(label)}</span><strong>${value}</strong><small>${esc(note)}</small></div>`; }
  $('#hero-metrics').innerHTML = metric('V10 年化复合收益',pct(main.cagr),'由月度总收益复算') + metric('超额收益夏普',num(main.sharpe),'扣除同期现金收益') + metric('月末最大回撤',pct(main.mdd),'不含月内未观察到的回撤') + metric('年化波动率',pct(main.vol),'月度标准差 × √12');
  function strategy(index) {
    const s = strategies[index];
    const budgets = ['momentum','ibes6','wq40','issuance','ipca'].map(k=>(1-plan.weight)*budgetRow.v0_budget[k]);
    $('#budget-month').textContent = budgetRow.month+' · '+plan.label+' 总资金中，五策略占 '+pct(1-plan.weight,0)+'，市场占 '+pct(plan.weight,0)+'。';
    $('#strategy-list').innerHTML = strategies.map((x,i) => `<button class="strategy-button" data-strategy="${i}" aria-pressed="${i===index}"><span>0${i+1}</span><div><strong>${esc(x.name)} · ${pct(budgets[i])}</strong><small>${esc(x.tag)}</small></div></button>`).join('');
    $('#strategy-detail').innerHTML = `<span class="eyebrow">${esc(s.name)}</span><h3>${esc(s.question)}</h3>` + [['信息',s.input],['方法',s.logic],['边界',s.risk]].map(([key,value])=>`<div class="detail-row"><b>${key}</b><p>${esc(value)}</p></div>`).join('');
    $$('[data-strategy]').forEach(button => button.addEventListener('click',()=>strategy(Number(button.dataset.strategy))));
  }
  const params = new URLSearchParams(location.search);
  const plan = data.variants.find(v=>v.label===params.get('variant')) || main;
  const budgetRow = data.monthly.find(r=>r.month===params.get('month')) || data.monthly[data.monthly.length-1];
  const leg = Number(params.get('leg'));
  strategy(Number.isInteger(leg) && leg >= 0 && leg < strategies.length ? leg : 0);
  function netting() {
    const a = Number($('#budget-a').value), held = Number($('#held').value);
    const positive = a * 0.2, negative = (100-a) * 0.1, net = positive-negative;
    $('#budget-a-value').value = a+'%';
    const bars = [['A 多头',positive,false],['B 空头',-negative,true],['合计目标',net,net<0]];
    $('#netting-bars').innerHTML = bars.map(([label,value,short])=>`<div class="net-bar"><span>${label}</span><div class="track"><div class="fill ${short?'short':''}" style="width:${Math.abs(value)/20*100}%"></div></div><b>${value>0?'+':''}${num(value,1)} 万</b></div>`).join('');
    $('#netting-equation').textContent = `${num(positive,1)} − ${num(negative,1)} = ${num(net,1)} 万元`;
    if ($('#held').value === '' || !Number.isFinite(held) || !$('#held').checkValidity()) {
      $('#netting-order').textContent = '请输入 −50 至 100 万元之间的原有持仓。'; return;
    }
    const order = net-held;
    $('#netting-order').textContent = Math.abs(order)<1e-8 ? '目标与现有持仓相同，无需交易。' : `已有 ${num(held,1)} 万元，差额为${order>0?'买入':'卖出'} ${num(Math.abs(order),1)} 万元。实际订单还需通过全局约束与成交检查。`;
  }
  $('#budget-a').addEventListener('input',netting); $('#held').addEventListener('input',netting); netting();
  function current() { return data.variants.find(v => v.weight === weight); }
  function chartSeries() {
    const selected = current();
    const series = [{label: selected.label+(weight===0?' · 五策略组合':' · '+Math.round(weight*100)+'% 市场'), values:selected[chartMode], color:colors.selected}];
    if (weight!==0) series.push({label:'V0 · 五策略组合',values:data.variants[0][chartMode],color:colors.pure});
    series.push({label:weight===0?'现金对照':Math.round(weight*100)+'% 市场＋其余现金',values:selected.passive[chartMode],color:colors.passive});
    if ($('#show-market').checked) series.push({label:'全市场 · 风险不同',values:data.market[chartMode],color:colors.market});
    return series;
  }
  function inspect(index) {
    inspectIndex = Math.max(0,Math.min(data.dates.length-1,index));
    const i = inspectIndex, chart = $('#performance-chart svg');
    const x = 55+i*(920-55-24)/(data.dates.length-1);
    const line = $('#chart-crosshair');
    if (line) {line.setAttribute('x1',x); line.setAttribute('x2',x);line.setAttribute('opacity','1');}
    $('#chart-inspection').textContent = data.dates[i]+(i===0?' · 初始值':' · 月末')+' ｜ '+chartSeries().map(s=>s.label+' '+(chartMode==='drawdown'?pct(s.values[i]):num(s.values[i],3))).join(' ｜ ');
    if (chart) chart.setAttribute('aria-label',$('#chart-inspection').textContent);
  }
  function plot() {
    const selected = current(), series = chartSeries();
    $('#comparison-metrics').innerHTML = metric(selected.label+' 年化收益',pct(selected.cagr))+metric('超额夏普',num(selected.sharpe))+metric('月末最大回撤',pct(selected.mdd))+metric('市场 β',num(selected.beta),'历史收益的市场敏感度');
    const values = series.flatMap(s=>s.values), min = Math.min(...values), max = Math.max(...values), pad = (max-min)*0.08||0.01;
    const lo = min-pad, hi = max+pad, W=920,L=55,R=24,T=23,B=35;
    const width = $('#performance-chart').clientWidth;
    const H = presenting && innerWidth >= 960 && width
      ? Math.max(155, Math.min(345, (innerHeight - 485) * W / width)) : 330;
    const px=i=>L+i*(W-L-R)/(data.dates.length-1), py=v=>T+(hi-v)*(H-T-B)/(hi-lo);
    let svg=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${selected.label} ${chartMode==='nav'?'净值':'回撤'}对照图">`;
    for(let i=0;i<5;i++) { const v=lo+(hi-lo)*i/4,y=py(v);svg+=`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="#e4e7df"/><text x="${L-10}" y="${y+4}" text-anchor="end">${chartMode==='nav'?v.toFixed(1):pct(v,0)}</text>`; }
    for(const i of [0,Math.floor(data.dates.length/3),Math.floor(data.dates.length*2/3),data.dates.length-1])svg+=`<text x="${px(i)}" y="${H-9}" text-anchor="${i===0?'start':i===data.dates.length-1?'end':'middle'}">${data.dates[i]}</text>`;
    series.slice().reverse().forEach(s=>{svg+=`<polyline fill="none" stroke="${s.color}" stroke-width="${s===series[0]?2.7:1.8}" stroke-linejoin="round" points="${s.values.map((v,i)=>px(i).toFixed(2)+','+py(v).toFixed(2)).join(' ')}"><title>${esc(s.label)}</title></polyline>`;});
    svg+=`<line id="chart-crosshair" x1="${L}" x2="${L}" y1="${T}" y2="${H-B}" stroke="#798b75" stroke-dasharray="4 4" opacity="0"/></svg>`;
    $('#performance-chart').innerHTML=svg;
    $('#chart-legend').innerHTML=series.map(s=>`<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('');
    $('#monthly-table').innerHTML=data.monthly.map((r,i)=>`<tr><td>${r.month}</td><td>${pct(selected.returns[i])}</td><td>${pct(r.net)}</td><td>${pct(r.mkt)}</td><td>${pct(r.rf)}</td></tr>`).reverse().join('');
    $('#performance-chart svg').addEventListener('pointermove',event=>{const svgNode=event.currentTarget,point=svgNode.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(svgNode.getScreenCTM().inverse());inspect(Math.round((local.x-L)/(W-L-R)*(data.dates.length-1)));});
    if(inspectIndex!==null)inspect(inspectIndex);
  }
  $('#blend').addEventListener('change',()=>{weight=Number($('#blend').value);plot();});
  $('#show-market').addEventListener('change',plot);
  $$('[data-chart]').forEach(button=>button.addEventListener('click',()=>{chartMode=button.dataset.chart;$$('[data-chart]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));plot();}));
  $('#performance-chart').addEventListener('keydown',event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();event.stopPropagation();inspect((inspectIndex??0)+(event.key==='ArrowRight'?1:-1));}});
  plot();
  function bar(label,value,max,color) {return `<div><div class="bar-label"><span>${esc(label)}</span><strong>${pct(value)}</strong></div><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100,Math.abs(value)/max*100)}%;background:${color}"></div></div></div>`;}
  const feeRows=[['交易成本',data.cost.trade_cost],['借券费用',data.cost.borrow_fee],['融资费用',data.cost.financing_cost]];
  const maxFee=Math.max(...feeRows.map(r=>r[1]),0.0001);
  $('#cost-bars').innerHTML=feeRows.map(([label,value])=>bar(label,value,maxFee,colors.pure)).join('')+`<p class="footnote">同期现金利息：平均年化 ${pct(data.cost.cash_interest)}，单独列示为收入。</p>`;
  const march=data.monthly.findIndex(r=>r.month==='2020-03'),crisis=[['V0',data.variants[0].returns[march],colors.pure],['V10 主方案',main.returns[march],colors.selected],['市场',data.market.returns[march],colors.market]];
  $('#crisis-bars').innerHTML=crisis.map(([label,value,color])=>bar(label,value,Math.max(...crisis.map(r=>Math.abs(r[1]))),color)).join('');
  $('#capacity-note').innerHTML=`原小盘腿：<strong>${pct(data.capacity.old_small_participation,1)}</strong>；IBES6：<strong>${pct(data.capacity.ibes_participation,2)}</strong>。替换后模型中的参与率下降，但这并不等于已验证可成交。`;
  const adoptionLabels={base5:'旧五腿',four_leg:'移除小盘腿',ibes6:'IBES6 替换 · V0'};
  $('#ablation-table').innerHTML=['base5','four_leg','ibes6'].map(name=>{const v=data.adoption.find(r=>r.variant===name);return `<tr><td>${adoptionLabels[name]}</td><td>${pct(v.cagr)}</td><td>${num(v.sharpe)}</td><td>${pct(v.mdd)}</td></tr>`;}).join('');
  function ci(title,row) {const lo=-0.55,hi=0.65,pos=v=>(v-lo)/(hi-lo)*100;return `<article><h4>${esc(title)}</h4><strong>${row.d_sharpe>=0?'+':''}${num(row.d_sharpe,3)}</strong><span class="muted">　夏普差值</span><div class="ci-track" role="img" aria-label="夏普差置信区间 ${num(row.d_sharpe_ci_lo,3)} 到 ${num(row.d_sharpe_ci_hi,3)}，跨过零"><span class="ci-range" style="left:${pos(row.d_sharpe_ci_lo)}%;width:${pos(row.d_sharpe_ci_hi)-pos(row.d_sharpe_ci_lo)}%"></span><span class="ci-zero" style="left:${pos(0)}%"></span><span class="ci-point" style="left:${pos(row.d_sharpe)}%"></span></div><p>区间 [${num(row.d_sharpe_ci_lo,3)}, ${num(row.d_sharpe_ci_hi,3)}] · 跨过零</p></article>`;}
  $('#confidence').innerHTML=ci('V10 相对 V0',data.blend_bootstrap.find(r=>r.w_mkt===0.1))+ci('IBES6 替换相对移除小盘腿',data.adoption_ci.find(r=>r.comparison==='ibes6_vs_four_leg'));
  $('#fallback-note').textContent=`借券费率是估计值，${data.meta.fallback_months}/${data.meta.months} 个月存在借券市值档回退标记；费用、可借量与容量仍需进一步验证。`;
  $('#source-meta').innerHTML=`结果快照：${esc(data.meta.snapshot_date)} · 上游版本 <a href="https://github.com/${esc(data.meta.repository)}/commit/${esc(data.meta.commit)}" target="_blank" rel="noopener">${esc(data.meta.commit.slice(0,7))}</a> · <a href="${esc(data.meta.presentation_url)}" target="_blank" rel="noopener">上游汇报说明</a>。`;
  $('#source-links').innerHTML=data.sources.map(s=>`<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a></li>`).join('');
  const chapters=$$('.chapter');
  function updateChapter(index,scroll=false) {
    chapterIndex=Math.max(0,Math.min(chapters.length-1,index));
    chapters.forEach((node,i)=>node.classList.toggle('current',i===chapterIndex));
    $$('#chapters a').forEach((link,i)=>{link.classList.toggle('active',i===chapterIndex);if(i===chapterIndex)link.setAttribute('aria-current','step');else link.removeAttribute('aria-current');});
    $('#page-count').textContent=String(chapterIndex+1).padStart(2,'0')+' / '+String(chapters.length).padStart(2,'0');
    $('#prev').disabled=chapterIndex===0;$('#next').disabled=chapterIndex===chapters.length-1;
    if (presenting && chapters[chapterIndex].id==='performance') plot();
    if(scroll){history.replaceState(null,'','#'+chapters[chapterIndex].id);if(presenting)window.scrollTo({top:0,behavior:'instant'});else chapters[chapterIndex].scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  }
  function togglePresentation() {presenting=!presenting;document.body.classList.toggle('presenting',presenting);$('#present').textContent=presenting?'退出汇报 Esc':'进入汇报';$('#present').setAttribute('aria-pressed',String(presenting));if(!presenting)plot();updateChapter(chapterIndex,true);}
  $('#present').addEventListener('click',togglePresentation);
  window.addEventListener('resize',()=>{if(presenting && chapters[chapterIndex].id==='performance')plot();});
  $$('[data-chapter]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();updateChapter(Number(link.dataset.chapter),true);}));
  $('#prev').addEventListener('click',()=>updateChapter(chapterIndex-1,true));$('#next').addEventListener('click',()=>updateChapter(chapterIndex+1,true));
  function notes(){const note=chapters[chapterIndex].querySelector('.speaker-notes');note.open=!note.open;}
  $('#notes').addEventListener('click',notes);
  async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();}catch(_){$('#fullscreen').textContent='请用浏览器全屏';}}
  $('#fullscreen').addEventListener('click',fullscreen);
  document.addEventListener('keydown',event=>{if(!presenting||event.altKey||event.ctrlKey||event.metaKey||event.target.closest('input,select,textarea,[contenteditable=true]')||(event.key===' '&&event.target.closest('button')))return;
    if(event.key==='Escape'){event.preventDefault();togglePresentation();}
    else if(['ArrowRight','PageDown',' '].includes(event.key)){event.preventDefault();updateChapter(chapterIndex+1,true);}
    else if(['ArrowLeft','PageUp'].includes(event.key)){event.preventDefault();updateChapter(chapterIndex-1,true);}
    else if(event.key==='Home'){event.preventDefault();updateChapter(0,true);}
    else if(event.key==='End'){event.preventDefault();updateChapter(chapters.length-1,true);}
    else if(event.key.toLowerCase()==='n')notes();else if(event.key.toLowerCase()==='f')fullscreen();
  });
  if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{if(presenting)return;const visible=entries.filter(e=>e.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio);if(visible.length)updateChapter(chapters.indexOf(visible[0].target));},{rootMargin:'-100px 0px -35% 0px',threshold:[0,.15,.4,.7]});chapters.forEach(c=>observer.observe(c));}
  const initial=chapters.findIndex(c=>'#'+c.id===location.hash);updateChapter(initial<0?0:initial);
  if (params.get('present')==='1') togglePresentation();
})();
