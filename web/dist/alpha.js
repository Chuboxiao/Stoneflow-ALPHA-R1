(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname) && location.pathname.startsWith('/reports/');
  if (local) {
    $('#workspace').href = '/strategies?project=alpha_strategy';
    $('#lab').href = '/backtest';
  } else {
    $('#lab').textContent = '课程报告';
  }

  let data;
  try {
    data = JSON.parse($('#portfolio-data').textContent);
    if (!data.meta.reconciled || data.monthly.length !== 130 ||
        data.variants.some(v => v.nav.length !== data.dates.length)) throw Error();
  } catch {
    $('#error').hidden = false;
    return;
  }

  const fixed = (x,d=2) => x.toFixed(d).replace(/^-/, '−');
  const percent = (x,d=2) => fixed(x*100,d)+'%';
  const signed = x => x===0 ? '0.00%' : (x>0 ? '+' : '')+percent(x);
  const initial = new URLSearchParams(location.search).get('variant');
  let selected = data.variants.find(v=>v.label===initial) || data.variants[1];
  let mode = 'nav';
  const end = data.monthly.length;
  const march = data.dates.indexOf('2020-03');
  let index = end;
  const margin = {left:49,right:14,top:16,bottom:32};
  const plot = $('#plot');
  const slider = $('#month');
  slider.max = end;
  $('#river').innerHTML = Array.from({length:32},(_,i) =>
    '<path fill="none" stroke="#adc797" stroke-width=".75" opacity=".32" d="M0 '+(204-i*3.1)+
    ' C 202 '+(257-i*6.3)+' 200 '+(26+i*5.2)+' 358 '+(79+i*2.8)+
    ' S 525 '+(94-i*5)+' 650 '+(12-i*1.6)+'"/>').join('');

  const legs = $$('#legs a');
  for (const leg of legs) {
    const amount = document.createElement('strong');
    const track = document.createElement('div');
    track.className = 'budget-bar';
    track.setAttribute('aria-hidden', 'true');
    track.append(document.createElement('i'));
    leg.append(amount, track);
  }
  function showBudget(row, v) {
    $('#budget-caption').textContent = row.month+' · '+v.label+' 总资金占比（按规则还原）　五策略 '+
      percent(1-v.weight,0)+'　市场 '+percent(v.weight,0);
    legs.forEach((leg,i) => {
      const part = (1-v.weight) * row.v0_budget[leg.dataset.key];
      leg.querySelector('strong').textContent = percent(part);
      leg.querySelector('i').style.width = percent(part);
      leg.href = 'portfolio.html?leg='+i+'&month='+row.month+'&variant='+v.label+'#strategies';
    });
  }

  function setVariant(v) {
    selected = v;
    if (location.protocol !== 'file:') {
      const current = new URL(location.href);
      if (v.weight === 0.1) current.searchParams.delete('variant');
      else current.searchParams.set('variant', v.label);
      if (current.href !== location.href) history.replaceState(null, '', current);
    }
    const market = percent(v.weight,0), five = percent(1-v.weight,0);
    $('#variant-caption').textContent = v.label + (v.weight===0.1 ? ' · 主方案' : ' · 对照方案');
    $('#mix').textContent = five + ' 五策略组合' + (v.weight ? ' ＋ '+market+' 市场' : ' · 无额外市场配置');
    $$('#choices button').forEach(button => button.setAttribute('aria-pressed',String(button.value===v.label)));
    const metrics = [
      ['期末净值',fixed(v.terminal_nav,3)], ['年化复合收益',percent(v.cagr)],
      ['年化波动率',percent(v.vol)], ['月末最大回撤',percent(v.mdd)], ['超额收益夏普',fixed(v.sharpe)]
    ];
    $('#metrics').innerHTML = metrics.map(([name,value])=>'<div><span>'+name+'</span><strong>'+value+'</strong></div>').join('');
    $('#note').textContent='全期指标基于 130 个月的开发样本。被动对照'+
      (v.weight ? '保持相同的市场配置，其余持有现金。' : '为全现金组合。') +
      (v.weight ? '市场部分未计新增交易费与跟踪误差。' : '五策略收益已计模型成本。');
    draw();
  }

  function draw() {
    const width=plot.clientWidth, height=plot.clientHeight;
    if (!width || !height) return;
    const series = [selected[mode],selected.passive[mode]];
    const dd = mode==='drawdown';
    const tick = dd ? 0.01 : 0.25;
    const min = Math.floor(Math.min(...series.flat())/tick)*tick;
    const max = Math.ceil(Math.max(...series.flat())/tick)*tick;
    const x = i => margin.left + i/end*(width-margin.left-margin.right);
    const y = value => margin.top+(max-value)/(max-min)*(height-margin.top-margin.bottom);
    const baseline = height-margin.bottom;
    const svg=$('#curve');
    svg.setAttribute('viewBox','0 0 '+width+' '+height);
    const pathFor = values => values.map((v,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(v).toFixed(2)).join('');
    let html = '<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#3d9472" stop-opacity=".20"/><stop offset="1" stop-color="#3d9472" stop-opacity=".01"/></linearGradient></defs>';
    const n = Math.round((max-min)/tick);
    for (let j=0;j<=n;j++) {
      if (n>6 && (j%2===1 && j!==n || j===n-1)) continue;
      const v = min + j*tick;
      html += '<path stroke="#dfe6dd" stroke-dasharray="3 4" d="M'+x(0)+' '+y(v)+'H'+x(end)+'"/>'+
              '<text text-anchor="end" x="'+(x(0)-9)+'" y="'+(y(v)+4)+'">'+(dd?percent(v,0):fixed(v))+'</text>';
    }
    const stride = width<460 ? 4 : width<700 ? 2 : 1;
    data.dates.forEach((date,i)=>{
      if ((i%(12*stride)===0 && x(end)-x(i)>80) || i===end) {
        html += '<text x="'+x(i)+'" y="'+(height-8)+'" text-anchor="'+(i===end?'end':'middle')+'">'+(i===end?date.replace('-','.'):date.slice(0,4))+'</text>';
      }
    });
    html+='<path fill="url(#area)" d="'+pathFor(series[0])+'L'+x(end)+' '+baseline+'H'+x(0)+'Z"/>'+
          '<path d="'+pathFor(series[1])+'" fill="none" stroke="#bc713f" stroke-width="2" stroke-dasharray="5 4"/>'+
          '<path d="'+pathFor(series[0])+'" fill="none" stroke="#247657" stroke-width="2.5" stroke-linejoin="round"/>'+
          '<path d="M'+x(index)+' '+margin.top+'V'+baseline+'" stroke="#66786d" stroke-dasharray="3 3"/>';
    series.forEach((values,i)=>{
      html+='<circle cx="'+x(index)+'" cy="'+y(values[index])+'" r="5" stroke="#fffefa" stroke-width="2" fill="'+(i?'#bc713f':'#247657')+'"/>';
    });
    svg.innerHTML = html;
    const display = v => dd ? percent(v) : fixed(v,3);
    $('#port-key').textContent = selected.label+' 组合  '+display(series[0][index]);
    $('#bench-key').textContent = '被动对照  '+display(series[1][index]);
    svg.setAttribute('aria-label',data.dates[index]+(dd?' 月末回撤，':' 月末净值，')+$('#port-key').textContent+'，'+$('#bench-key').textContent);
    reviewMonth();
  }

  function reviewMonth() {
    const v=selected,w=v.weight, row=data.monthly[index-1];
    const value=v.returns[index-1];
    showBudget(row,v);
    slider.value=index;
    $('#date').value = row.month;
    $('#asof').textContent = row.month;
    slider.setAttribute('aria-valuetext',row.month);
    $('#last').disabled = index===end;
    $('#stress').disabled = index===march;
    const parts = [['五策略',1-w,row.net],['市场',w,row.mkt]];
    const rows = parts.map(([name,budget,r])=>'<tr><th scope="row">'+name+'</th><td>'+percent(budget,0)+
      '</td><td>'+signed(r)+'</td><td>'+signed(budget*r)+'</td></tr>').join('');
    $('#monthly').innerHTML = '<div class="amount"><strong class="'+(value<0?'negative':'')+'">'+signed(value)+
      '</strong><small>'+v.label+' 当月收益</small></div>'+
      '<table><thead><tr><th>来源</th><th>配置</th><th>月收益</th><th>贡献</th></tr></thead><tbody>'+
      rows+'</tbody></table><p>对照收益 '+signed(v.passive.returns[index-1])+'，组合'+ 
      (value>=v.passive.returns[index-1]?'高出 ':'低了 ')+fixed(Math.abs(value-v.passive.returns[index-1])*100)+' 个百分点。</p>';
  }

  function setMonth(i) {
    const next = Math.max(1,Math.min(end,i));
    if (index===next) return;
    index=next;
    draw();
  }
  for (const v of data.variants) {
    const button = document.createElement('button');
    button.value = v.label;
    button.textContent = percent(v.weight,0);
    button.addEventListener('click',()=>setVariant(v));
    $('#choices').append(button);
  }
  $$('[data-mode]').forEach(button=>button.addEventListener('click',()=>{
    mode=button.dataset.mode;
    $$('[data-mode]').forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
    draw();
  }));
  slider.addEventListener('input',()=>setMonth(Number(slider.value)));
  $('#stress').addEventListener('click',()=>setMonth(march));
  $('#last').addEventListener('click',()=>setMonth(end));
  function inspect(event) {
    const rect=plot.getBoundingClientRect();
    setMonth(Math.round((event.clientX-rect.left-margin.left)/(rect.width-margin.left-margin.right)*end));
  }
  plot.addEventListener('pointerdown',event=>{plot.setPointerCapture(event.pointerId);inspect(event);});
  plot.addEventListener('pointermove',event=>{if(plot.hasPointerCapture(event.pointerId))inspect(event);});
  setVariant(selected);
  new ResizeObserver(draw).observe(plot);
})();
