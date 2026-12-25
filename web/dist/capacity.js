(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = JSON.parse($('capacity-data').textContent);
  const local = ['127.0.0.1','localhost'].includes(location.hostname) && location.pathname.startsWith('/reports/');
  if (local) $('workbench').href = '/strategies?project=alpha_strategy';
  const names = {old:'原五策略（含小盘隔夜反转）', v0:'V0（IBES6 替代小盘反转）', v10:'V10（90% V0 + 10% 市场）'};
  const fmt = (v, digits = 2) => v.toLocaleString('zh-CN', {minimumFractionDigits:digits, maximumFractionDigits:digits});
  const money = x => x >= 1e8 && x % 1e8 === 0 ? fmt(x/1e8, 0) + ' 亿美元' :
    x < 1e4 ? fmt(x,0) + ' 美元' : fmt(x/1e4, x % 1e4 === 0 ? 0 : x < 1e6 ? 2 : 1) + ' 万美元';
  const option = id => $(id).selectedOptions[0].textContent;
  const example = CapacityReview.header + '\n1000000,1.38,12,3\n5000000,1.21,19,8\n10000000,1.08,25,18\n20000000,0.91,34,26\n';
  let book = 'old', team = null, memo = '', busy = false, lastSaved = '';
  const desc = {
    old:[
      '原五策略含小盘隔夜反转。按执行时点分开处理次日开盘与收盘订单，同一时点先合并净额。假设单日成交，外层权重固定。股票成本按半价差加 Y × 日波动率 × √(订单金额 / 可用成交额) 估算。成交额基准取过去 21 个交易日成交额中位数，日波动率用 63 日数据。1 bp 等于 0.01%。',
      'B0 按大、中、小盘固定 40% / 30% / 30% 分布，年费率 50 / 150 / 350 bp。B1 沿用费率并改用逐月模拟持仓分布。B2 采用逐月持仓与 35 / 100 / 200 bp。B3 对低于 10 美元且市值排名在 2000 名之后的股票另按年化 10% 计费。所有费率均为假设。',
      '小圆点对应上游重算的历史情景，深色标记为当前资金。点与点之间按资金规模的对数线性插值，各指标单独估算。高参与成交额占比只看股票成交额。此占比较高时，模型可靠性下降。初筛只比较两项自定门槛，不能据此承诺实盘容量。',
      '样本反复用于研究。WQ40 历史排名可能受后来入池股票影响，偏差尚未量化。实际成交、借券可得性和分日执行仍待核实。'
    ],
    v0:[
      'V0 用分析师盈利预期修正信号替换小盘反转。上游在已有账本上追加一项冲击，按目标权重变化和 20 日成交额中位数估计。页面按原式把随资金平方根变化的年化冲击均摊到每月，再计算相对现金的夏普。',
      '此法没有逐笔重计成交。源代码按当期目标名单遍历，可能遗漏已从目标中消失的平仓单，也未按成交前漂移后的持仓算差额。缺少与原五策略同口径的高参与成交额占比，不据此给出扩资通过结论。',
      '同一上游简化模型在 1 亿美元时，小盘反转与 IBES6 单条策略的平均订单参与率约为 51.5% 和 0.39%。它衡量单条策略的订单大小，不能与组合高参与成交额占比对比。借券费率、I/B/E/S 可得时点及 WQ40 排名仍待核验。'
    ],
    v10:[
      'V10 在已发布的月度收益序列上混合 90% V0 和 10% 市场总收益。已有历史业绩可供查阅。缺少同版本、同执行规则下的逐档容量重算，不能借用 V0 或原五策略的容量结论。',
      '市场部分还需要指定实际交易工具，并计入增量交易成本与跟踪误差。此页可导出待补证据清单。'
    ],
    own:[
      '导入曲线只在当前浏览器内处理。系统根据所提供的资金、相对现金夏普、单位成交成本和高参与成交额占比评审，无法核实来源。请确保所有行均来自同一账本和同一成本、借券、时间窗口假设。',
      '按资金从小到大排序，档间按资金对数线性插值，不向区间外推算。对非单调曲线，首次越界后仍可能再次达标。判断当前规模时只用当前估值，使用者应核对原始规模点。'
    ]
  };

  function currentSeries() {
    if (book === 'old') return data.legacy[$('cost').value + '|' + $('borrow').value];
    if (book === 'v0') return data.v0[$('impact').value];
    if (book === 'own') return team;
    return null;
  }
  function asText(parent, tag, text, cls) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  }
  function metric(label, value, note, bad = false) {
    const item = document.createElement('div');
    if (bad) item.className = 'bad';
    asText(item,'span',label);
    asText(item,'strong',value);
    asText(item,'small',note);
    $('metrics').append(item);
  }
  function showSources() {
    const panel = $('sources');
    panel.replaceChildren();
    if (book === 'own') return;
    const old = book === 'old';
    asText(panel, 'p', old
      ? 'ALPHA-STRATEGY · ljf / 1983b6f · 131 个月。穿石核对原资本账本，复算 B0 和 B2 的 60 条月收益序列，并对照 16 组临界值。B1 与 B3 取自上游汇总表。'
      : 'ALPHA-STRATEGY · main / 0eca221 · 130 个月。穿石核对了 V0 的 3 组冲击系数与发布的资金规模点。V10 只有组合业绩，缺少对应容量表。');
    asText(panel, 'p', '核验限于公开派生结果，未从授权行情重新生成订单。');
    const link = (parent, label, url) => {
      const a = asText(parent,'a',label);
      a.href = url; a.target = '_blank'; a.rel = 'noopener';
    };
    link(panel, old ? '查看原五策略成本与容量说明' : '查看 V0 冲击模型代码', old ? data.legacyNotes : data.currentNotes);
    const ul = document.createElement('ul');
    for (const [file, source] of Object.entries(data.sources)) {
      if (source.url.includes(data.meta.commit) !== old) continue;
      const li = document.createElement('li');
      link(li,file,source.url);
      asText(li,'span','　SHA-256 ' + source.sha256.slice(0,12) + '…','small').title=source.sha256;
      ul.append(li);
    }
    panel.append(ul);
  }
  function table(points) {
    const h = $('head'), body = $('rows');
    h.replaceChildren(); body.replaceChildren();
    const cols = ['资金（美元）','超额夏普'];
    if (book !== 'v0') cols.push('单位成交成本（bp）','高参与成交额占比');
    if (book === 'old') cols.push('月均交易成本 / 权益（bp）','年化借券负担','月末最大回撤');
    const headRow = document.createElement('tr');
    cols.forEach(c => asText(headRow,'th',c));
    h.append(headRow);
    for (const p of points) {
      const tr = document.createElement('tr');
      tr.dataset.aum = p.aum;
      const values = [fmt(p.aum,0),fmt(p.sharpe,3)];
      if (book !== 'v0') values.push(fmt(p.cost),fmt(p.high)+'%');
      if (book === 'old') values.push(fmt(p.monthlyCost),fmt(p.borrow)+'%',fmt(p.mdd)+'%');
      values.forEach(v => asText(tr,'td',v));
      body.append(tr);
    }
  }
  function plot(points, p, floor, series) {
    const compact = matchMedia('(min-width:981px) and (max-height:850px)').matches;
    const w = Math.max(260, $('chart').clientWidth), h = compact ? 176 : w < 470 ? 216 : 239;
    const left = 46, right = w-19, top = 21, bottom = h-33;
    const x0 = Math.log(points[0].aum), x1 = Math.log(points.at(-1).aum);
    const x = a => left + (Math.log(a) - x0) / (x1 - x0) * (right - left);
    const values = [...points.map(v => v.sharpe), floor];
    const lo = Math.min(...values), hi = Math.max(...values), pad = (hi-lo)*.12 || .1;
    const y = v => top + (hi+pad-v)/(hi-lo+2*pad)*(bottom-top);
    const line = (x1,y1,x2,y2,color,pattern='') =>
      '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+color+'" stroke-dasharray="'+pattern+'"/>';
    const label = (x,y,anchor,text,cls='') =>
      '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" class="'+cls+'">'+text+'</text>';
    let svg = '<svg role="img" aria-label="资金规模与夏普曲线，当前夏普 '+fmt(p.sharpe,3)+'，门槛 '+fmt(floor)+'" viewBox="0 0 '+w+' '+h+'">';
    for(let i=0; i<=4; i++) {
      const v = lo - pad + (hi-lo+2*pad) * i/4;
      svg += line(left,y(v),right,y(v),'#e3e8df') + label(left-8,y(v)+4,'end',fmt(v,1));
    }
    const mark = w < 480 ? 2 : 5;
    let prev = -Infinity;
    const ticks = points.filter((d,i) => {
      const coord = x(d.aum);
      if (i === points.length-1) return true;
      if (i && (coord-prev < (right-left)/mark || right-coord < 78)) return false;
      prev = coord; return true;
    });
    ticks.forEach((d,i) => {
      svg += label(x(d.aum),bottom+23,i===0?'start':i===ticks.length-1?'end':'middle',
        money(d.aum).replace('美元','').replace(' ',''));
    });
    svg += line(left,y(floor),right,y(floor),'#b2643e','6 4');
    const samples = book === 'v0' ? Array.from({length:81},(_,i)=>{
      const aum = Math.exp(x0+(x1-x0)*i/80);
      return {aum,sharpe:series.base-series.slope*Math.sqrt(aum)};
    }) : points;
    svg += '<polyline fill="none" stroke="#306c4f" stroke-width="2.6" stroke-linejoin="round" points="' +
      samples.map(d=>x(d.aum)+','+y(d.sharpe)).join(' ')+'"/>';
    for(const d of points) {
      svg += '<circle cx="'+x(d.aum)+'" cy="'+y(d.sharpe)+'" r="3.6" fill="#fffefb" stroke="#306c4f" stroke-width="1.8"><title>'+
        money(d.aum)+'　夏普 '+fmt(d.sharpe,3)+'</title></circle>';
    }
    const xx=x(p.aum), yy=y(p.sharpe);
    svg += line(xx,yy,xx,bottom,'#7a9681','3 4') +
      '<circle cx="'+xx+'" cy="'+yy+'" r="6" stroke="white" stroke-width="2" fill="#233e32"/>'+
      label(Math.min(right-18,Math.max(left+18,xx)),yy-13,'middle',fmt(p.sharpe,3),'marker')+'</svg>';
    $('chart').innerHTML = svg;
  }

  function feedback(message, isError = false) {
    $('feedback').hidden = !message;
    $('feedback').textContent = message;
    $('feedback').classList.toggle('error', isError);
  }
  function setMemo(lines) {
    memo = lines.length ? lines.join('\n') : '';
    $('download').disabled = !memo;
    $('record').disabled = busy || !memo || lastSaved === memo;
    $('record').textContent = busy ? '正在保存…' : lastSaved === memo && memo ? '已记入工作台' : '记入工作台';
  }
  function invalidate(message) {
    $('readout').hidden = $('visual').hidden = $('gap').hidden = true;
    $('invalid').textContent = message; $('invalid').hidden = false;
    setMemo([]);
  }
  function describeLimit(bound) {
    if (bound.kind === 'below') return bound.label+'在最低档已越界';
    if (bound.kind === 'above') return bound.label+'在测试范围内未越界';
    return bound.label+'的临界规模约为 ' + fmt(bound.aum/1e4, bound.aum >= 1e6 ? 0 : 2) + ' 万美元';
  }
  function evaluate() {
    feedback('');
    if (book === 'own' && !team) return;
    $('invalid').hidden = true;
    const noCurve = book === 'v10', v0 = book === 'v0', own = book === 'own';
    const amount = $('amount').valueAsNumber, aum = Math.round(amount*1e4);
    const floor = $('floor').valueAsNumber, limit = $('limit').valueAsNumber;
    if (!$('amount').value || !$('amount').validity.valid || !(aum > 0)) {
      invalidate('请输入 ' + $('amount').min + ' 至 ' + $('amount').max + ' 万美元。超出已知区间时不做外推。'); return;
    }
    $('quick').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.amount)===amount)));
    $('rows').querySelectorAll('tr').forEach(tr=>tr.classList.toggle('current',Number(tr.dataset.aum)===aum));
    $('readout').hidden = false;
    $('gap').hidden = !noCurve;
    $('visual').hidden = noCurve;
    $('metrics').hidden = noCurve;
    $('metrics').replaceChildren();
    const lines = ['穿石 · 组合扩资评审单', (own ? team.name : names[book]) + '　｜　' + $('period').textContent,
      '拟管理资金　'+fmt(aum,0)+' 美元'];
    if (noCurve) {
      $('verdict').textContent = '证据不足'; $('verdict').dataset.level='check';
      $('basis').textContent = 'V10 · 尚无匹配的容量曲线';
      $('headline').textContent = '暂不能判断 ' + money(aum) + '是否达标';
      $('explain').textContent = '已有 V10 的历史收益。原五策略已经换过子策略，V0 又少了市场仓位，两条曲线都无法回答这次扩资问题。';
      const gaps = ['冻结 V10 的权重和可交易市场工具，按实际时点生成并合并订单。',
        '用同一历史窗口重算价差、冲击、借券、融资及市场工具成本。',
        '逐档输出净收益和高参与成交额占比，补查历史股票池、数据可得日和可借量。'];
      $('missing').replaceChildren();
      gaps.forEach(g=>asText($('missing'),'li',g));
      setMemo([...lines,'结论　证据不足，未计算 V10 容量。',...gaps.map(g=>'· '+g),
        '组合历史来源　'+data.meta.main_commit,'https://github.com/'+data.meta.repository+'/blob/'+data.meta.main_commit+'/'+data.meta.main_directory+'/PRESENTATION_MAP.md']);
      return;
    }
    const series = currentSeries();
    let result;
    try { result = CapacityReview.assess(series.points,aum,floor,limit,v0 ? series : null); }
    catch(e) { invalidate(e.message); return; }
    const {p,failed,bounds,verdict} = result;
    const basis = p.exact ? (own ? '导入数据点' : '已发布规模点') : v0 ? '按平方根模型复算' : '档间对数插值';
    $('basis').textContent = basis + (own ? ' · 用户提供，未核验' : v0 ? ' · 简化冲击模型' : ' · 历史情景');
    $('verdict').textContent = verdict; $('verdict').dataset.level=v0?'check':failed.length?'fail':'pass';
    const condition = failed.length ? failed.join('，') : '两项指标均达标';
    const scenario = v0 ? '冲击系数 '+option('impact') : own ? '用户导入的同口径曲线' : option('cost')+'，'+option('borrow');
    if (v0) {
      $('headline').textContent = money(aum) + (failed.length ? '的估算夏普低于门槛' : '的估算夏普达到门槛');
      $('explain').textContent = '只估算额外冲击。缺少同口径的高参与成交额占比，不能给出完整初筛结论。';
    } else {
      $('headline').textContent = money(aum) + '，' + condition;
      $('explain').textContent = failed.length ? '先核对下方越界位置，再调整拟管理资金或检查成本假设。' :
        '给定门槛下可进入下一步复核，仍需确认实际交易与借券条件。';
    }
    metric('成本后夏普',fmt(p.sharpe,3),'门槛 ≥ '+fmt(floor,2),p.sharpe<floor);
    if (v0) {
      metric('年化额外冲击',fmt(p.drag,1)+' bp','按总资金估算');
      metric('高参与成交额占比','缺数据','未按相同规则统计');
    } else {
      metric('单位成交成本',fmt(p.cost,1)+' bp','每成交 1 美元');
      metric('高参与成交额占比',fmt(p.high,2)+'%','上限 '+fmt(limit,2)+'%',p.high>limit);
    }
    $('legend').textContent = '虚线为夏普门槛 · 横轴为美元对数刻度';
    plot(series.points,p,floor,series);
    let boundary = '';
    if (!v0) {
      const first = bounds.filter(b=>b.kind!=='above').sort((a,b)=>a.aum-b.aum)[0];
      const simultaneous = first && bounds.every(b=>b.kind===first.kind && Math.abs(b.aum-first.aum)<.01);
      boundary = first ? (simultaneous ? '两项指标同时触及限制。' : first.label+'先触及限制。')+
        bounds.map(describeLimit).join('，')+'。' : '两个指标在已测试的资金范围内均未越界。';
      if (own) boundary += ' 仅报告首次越界位置。';
      else boundary += ' 同一借券口径下，固定单边 10 bp 的夏普为 '+fmt(series.flat,3)+'。';
    } else {
      boundary = '这里只诊断 V0。加大资金会提高模型中的冲击成本。模型里因子调整后的收益归零点不能当作可成交规模。';
    }
    $('boundary').textContent = boundary;
    const estimate = p.bracket ? '相邻测试点为 '+p.bracket.map(money).join(' 和 ')+'。' : '';
    if (estimate) $('explain').textContent += ' '+estimate;
    if (book === 'old') {
      const gap = aum * (p.monthlyCost - series.flatMonthlyCost) / 10000;
      const delta = gap >= 0 ? '多' : '少';
      const gapText = '按固定权益折算，月均交易成本比单边 10 bp 假设' + delta + '约 ' +
        fmt(Math.abs(gap),0) + ' 美元。此差额为模型估算。';
      $('explain').textContent = gapText + (estimate ? ' '+estimate : '');
      lines.push(gapText);
    }
    lines.push('情景　'+scenario,'计算　'+basis+'。'+estimate,
      '初筛　'+verdict+'。'+(v0?$('headline').textContent:condition)+'。',
      '成本后夏普　'+fmt(p.sharpe,4)+'，下限 '+floor);
    if (v0) lines.push('额外年化冲击　'+fmt(p.drag,2)+' bp。缺少可比的高参与成交额占比。');
    else lines.push('单位成交成本　'+fmt(p.cost,2)+' bp','高参与成交额占比　'+fmt(p.high,3)+'%，上限 '+limit+'%。参与率超过 10% 的股票订单计入分子。');
    if (book === 'old') lines.push('交易成本占权益　月均 '+fmt(p.monthlyCost,2)+' bp。借券与不可借负担年化 '+fmt(p.borrow,3)+'%。');
    lines.push(boundary,'',own ? '用户提供，未经核验。下列各档包含导入的原始数值。' :
      '来源　'+(v0?data.currentNotes:data.legacyNotes),
      v0?'规模（美元）,夏普':'规模（美元）,夏普,单位成交成本（bp）,高参与成交额占比（%）');
    for (const d of series.points) lines.push((v0?[d.aum,d.sharpe]:[d.aum,d.sharpe,d.cost,d.high]).join(','));
    lines.push('', ...desc[book].slice(-2));
    setMemo(lines);
  }
  function setup(resetAmount = false) {
    const own = book==='own', v0 = book==='v0', v10=book==='v10';
    const series = currentSeries();
    $('custom').hidden = !own;
    $('review').hidden = $('evidence').hidden = own && !team;
    $('legacy-settings').hidden = book!=='old';
    $('v0-settings').hidden = !v0;
    $('rules').hidden = v10; $('limit-field').hidden = v0;
    $('rules-note').textContent = v0 ? '仅复核夏普门槛。V0 的组合成交额分布尚待补充。' :
      '高参与指股票订单超过可用日成交额的 10%。两项初筛门槛均可调整。';
    $('table-panel').hidden = v10;
    $('sources-panel').hidden = own;
    $('record').hidden = !local || own;
    $('period').textContent = own ? (team ? team.name : '由团队提供压力测试数据') :
      book==='old'?'2015.02 – 2025.12　·　131 个月':'2015.02 – 2025.11　·　130 个月';
    document.querySelectorAll('[data-book]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.book===book)));
    $('method').replaceChildren();
    desc[book].forEach(t=>asText($('method'),'p',t));
    feedback('');
    if (own && !team) { setMemo([]); return; }
    const q = $('quick'); q.replaceChildren();
    const a = $('amount');
    a.min = v10 ? .0001 : series.points[0].aum / 1e4;
    a.max = v10 ? 1e10 : series.points.at(-1).aum / 1e4;
    const quick = own ? [...new Set([series.points[0], series.points[Math.floor(series.points.length/2)],series.points.at(-1)])].map(pt=>pt.aum/1e4) : [1000,3000,10000];
    // Preserve the requested budget across model changes, including out-of-range requests.
    if (resetAmount) a.value = own ? quick[0] : 3000;
    for (const value of quick) {
      const item = asText(q,'button',Number(value).toLocaleString('zh-CN',{maximumFractionDigits:4}));
      item.dataset.amount = value;
      item.addEventListener('click',()=>{a.value = value; evaluate();});
    }
    if (series) table(series.points);
    showSources();
    evaluate();
  }

  function download(name,text,type) {
    const addr = URL.createObjectURL(new Blob([text],{type}));
    const a = document.createElement('a'); a.href=addr; a.download=name;
    a.click(); setTimeout(()=>URL.revokeObjectURL(addr),2000);
  }
  function clearTeam() {
    if (team) { team = null; setup(); }
    $('import-message').textContent=''; $('import-message').classList.remove('error');
  }
  ['label','paste'].forEach(id=>$(id).addEventListener('input', clearTeam));
  $('example').addEventListener('click',()=>{
    clearTeam();
    $('label').value='教学样例 · 合成数据'; $('paste').value=example; $('upload').value='';
  });
  $('template').addEventListener('click',()=>download('stoneflow-example.csv',example,'text/csv;charset=utf-8'));
  $('upload').addEventListener('change',async()=>{
    const f=$('upload').files[0];
    if (!f) return;
    clearTeam(); $('paste').value='';
    try {
      if (f.size>128*1024) throw Error('请选用不超过 128 KB 的 CSV。');
      const content = await f.text();
      if (f !== $('upload').files[0]) return;
      clearTeam(); $('paste').value=content;
    } catch(e) { $('import-message').textContent=e.message; $('import-message').classList.add('error'); }
  });
  $('load').addEventListener('click',()=>{
    clearTeam();
    try {
      const name = $('label').value.trim();
      if (!name) throw Error('请先填写策略名称、版本与区间。');
      const points=CapacityReview.parseCurve($('paste').value);
      team = {name,points};
      setup(true);
      $('import-message').textContent='已载入 '+points.length+' 个规模点。下方可修改资金和初筛门槛。';
    } catch(e) { $('import-message').textContent=e.message; $('import-message').classList.add('error'); }
  });
  $('download').addEventListener('click',()=>{
    if (memo) download('stoneflow-review-'+book+'-'+Math.round($('amount').valueAsNumber*1e4)+'.txt',
      memo+'\n\n生成时间　'+new Date().toLocaleString('zh-CN')+'\n','text/plain;charset=utf-8');
  });
  $('record').addEventListener('click',async()=>{
    if (!local || !memo || busy || book==='own' || memo===lastSaved) return;
    const snapshot = memo;
    busy=true; setMemo(memo ? [memo] : []);
    try {
      const url = '/api/strategies/alpha_strategy';
      const state=await fetch(url,{cache:'no-store'});
      if (!state.ok) throw Error('请确认本机策略工作台已启动。');
      const active = await state.json();
      const saved=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'add_entry',kind:'note',expected_revision:active.revision,body:snapshot})});
      const updated=await saved.json();
      if (!saved.ok) throw Error(updated.error || '工作记录保存失败。');
      lastSaved=snapshot;
      feedback(snapshot===memo?'已记入 ALPHA 的工作记录。':'已保存点击时的评审单。当前条件已有变动。');
    } catch(e) { feedback('保存未完成。'+e.message,true); }
    finally { busy=false; setMemo(memo ? [memo] : []); }
  });
  document.querySelectorAll('[data-book]').forEach(b=>b.addEventListener('click',()=>{
    book=b.dataset.book; setup();
  }));
  ['cost','impact','borrow'].forEach(id=>$(id).addEventListener('change',()=>setup()));
  ['amount','floor','limit'].forEach(id=>$(id).addEventListener('input',evaluate));
  $('reset').addEventListener('click',()=>{
    $('cost').value='main'; $('borrow').value='B2'; $('impact').value='20';
    $('floor').value='1'; $('limit').value='10'; setup(true);
  });
  let pending;
  window.addEventListener('resize',()=>{
    clearTimeout(pending);
    pending=setTimeout(()=>{
      if (!$('visual').hidden && !$('review').hidden && memo) {
        const series=currentSeries();
        const p=CapacityReview.estimate(series.points,Math.round($('amount').valueAsNumber*1e4),book==='v0'?series:null);
        plot(series.points,p,$('floor').valueAsNumber,series);
      }
    },100);
  });
  setup(true);
})();
