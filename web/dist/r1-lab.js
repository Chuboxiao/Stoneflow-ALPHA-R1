/* Paired teaching exhibits. Only the actual cases in the R1 account or the
   reviewed Alpha Lab tables are selectable. Every case has a stable link. */
(()=>{
  'use strict';
  const data=JSON.parse(document.getElementById('r1-data').textContent);
  const x=data.exhibits;
  const fmt=(v,n=2)=>Number(v).toFixed(n).replace('-','−');
  const pct=(v,n=2)=>fmt(v,n)+'%';
  const sign=(v,n=2)=>(v>0?'+':'')+fmt(v,n);
  const names=['核心动量','盈利预期修正','净股权发行','OLS + IPCA6','美股市场'];
  const m=val=>Number(val).toLocaleString('en-US')+' 万美元';
  const sources={
    budget:['资金与风险','模型策略分得资金最多，风险贡献低于动量策略','allocation','主动预算与风险'],
    restore:['策略互补性','移除与加回子策略的收益和风险变化','allocation','边际贡献与等风险比较'],
    net:['合单节费','逐股合并订单后的年度成本变化','costs','参考账户合单实验'],
    five:['五日容量','五日成交能力限制了可管理规模','execution','五日执行 · 原订单'],
    auction:['竞价限额','竞价参与率与五日成交覆盖率','execution','五日执行 · 复投账户'],
    loss:['扩资损耗','未成交订单是扩资后收益损失的主要来源','loss','固定本金 · 五日执行'],
    adjust:['执行优化','三种优化方案的原单覆盖率均低于 90%','optimize','一亿美元 · 五日执行'],
    short:['融券压力','期货对冲降低了市场风险，融券损失仍在','conclusion','参考账户 · 融券压力']
  };
  const line=(label,value)=>'<div class="xl-row"><span>'+label+'</span><b>'+value+'</b></div>';
  const metric=(label,value,desc='')=>'<div class="xl-metric"><span>'+label+'</span><strong>'+value+'</strong>'+(desc?'<small>'+desc+'</small>':'')+'</div>';
  const pair=(left,right)=>'<div class="xl-pair"><div>'+left+'</div><aside>'+right+'</aside></div>';
  const title=label=>'<div class="xl-label">'+label+'</div>';
  const note=(label,body)=>'<div class="xl-note"><b>'+label+'</b><p>'+body+'</p></div>';
  const btn=(id,label,selected,cls='')=>'<button type="button" class="'+cls+'" data-case="'+id+'" aria-pressed="'+(selected?'true':'false')+'">'+label+'</button>';
  const group=(label,options,choice)=>'<div class="xl-switch" role="group" aria-label="'+label+'">'+options.map(([v,s])=>btn(v,s,v===choice)).join('')+'</div>';
  const track=(amount,tone='',mark=-1)=>'<span class="xl-track"><i class="'+tone+'" style="width:'+Math.min(100,Math.max(0,amount))+'%"></i>'+(mark>=0?'<em style="left:'+mark+'%"></em>':'')+'</span>';
  const bar=(text,v,max=100,tone='',value=pct(v),mark=-1)=>'<div class="xl-bar"><span>'+text+'</span>'+track(100*v/max,tone,mark)+'<b>'+value+'</b></div>';
  const legend=(a,b)=>'<div class="xl-key"><span>'+a+'</span><span>'+b+'</span></div>';
  const metrics=(...items)=>'<div class="xl-metrics">'+items.join('')+'</div>';
  const choose=(raw,opts,def)=>opts.includes(raw)?raw:def;
  const bp=v=>fmt(v)+' bp';
  const handlers={};
  const months='2015.02 – 2025.11';
  const codes=[...x.sleeves,'market'];
  function paths(key){
    return data.plans.find(p=>p.account==='V10'&&p.bp===10&&(key?p.drop===key&&p.policy==='cash':!p.drop));
  }
  handlers.budget=(raw,r)=>{
    const entire=raw.startsWith('all-'),keys=codes.slice(0,entire?5:4);
    const selected=choose(raw.split('-')[1],keys,'ipca'),i=keys.indexOf(selected);
    const code=k=>(entire?'all-':'active-')+k;
    const a=keys.map((k,j)=>j===4?10:r.active[j]*(entire?90:100));
    const b=keys.map((k,j)=>100*(entire?data.risk.V10[k]:r.forecast[j]));
    const scope=entire?'V10 全账户':'主动组合';
    const risk=entire?'实现方差贡献':'预测方差贡献';
    const controls=group('统计范围',[['active-'+(i===4?'ipca':selected),'主动组合'],['all-'+selected,'V10 全账户']],code(selected));
    const rows=keys.map((key,j)=>btn(code(key),
      '<span>'+names[j]+'</span><span class="xl-duo">'+track(a[j])+track(b[j],'gold')+'</span><span><b>'+pct(a[j])+'</b><b>'+pct(b[j])+'</b></span>',i===j,'xl-budget')).join('');
    const text=names[i]+' 占'+scope+'平均资金的 '+pct(a[i])+'，'+risk+'为 '+pct(b[i])+'。';
    const aside=title(names[i])+metrics(metric('平均资金占比',pct(a[i])),metric(risk,pct(b[i])))+
      (i===3&&!entire?line('自身方差项',pct(r.model[0]*100))+line('与其他策略的协方差项','−'+fmt(100*r.model[1])+' 个百分点')+
       note('负协方差降低了风险贡献','22 次调仓时，这项策略的估计波动率都最低，按逆波动分配得到的资金最多。'):
       note(a[i]>b[i]?'资金占比高于风险贡献':'风险贡献高于资金占比',entire?'加入一成市场后，以 130 个月的实际净超额收益计算方差贡献。':'每半年根据过去 36 个月的波动率分配资金。风险还取决于它和其他三项一起涨跌的程度。'));
    return {choice:code(selected), controls,html:pair(legend('平均资金占比',risk)+rows,aside),text,
      caption:entire?'全账户含一成市场。这里看事后实现的风险，不能与主动组合的事前预测直接相减。':'四项合计占 V10 本金的 90%。此处只在主动资金内分配，风险取调仓时的预测值。',
      rows:[['子策略',scope+'平均资金占比',risk],...keys.map((k,j)=>[names[j],pct(a[j]),pct(b[j])])]};
  };
  handlers.restore=(raw,r)=>{
    const match=raw==='matched'||raw==='reweighted', key=choose(raw,x.sleeves,'ipca'),idx=x.sleeves.indexOf(key);
    const controls=group('对比方法',[[key,'留现金，再逐项加回'],[match?raw:'matched','移除模型后重配']],match?raw:key);
    if(match){
      const j=raw==='matched'?2:1, names2=['完整四策略','移除模型再重配','重配后匹配风险'];
      const v=r.excess,sd=r.sigma, diff=(v[0]-v[j])*1e4;
      const before=(v[0]-v[1])*1e4;
      const left=group('风险水平',[['reweighted','直接重配'],['matched','匹配至相同风险']],raw)+
        title('年化净超额收益')+bar('完整四策略',100*v[0],8)+bar('移除模型',100*v[j],8,'gold')+
        title('年化超额波动率')+bar('完整四策略',100*sd[0],8)+bar('移除模型',100*sd[j],8,'gold');
      const text='相对'+names2[j]+'，完整组合的年化净超额收益差为 '+sign(diff)+' bp，超额波动率为 '+pct(sd[0]*100)+' 对 '+pct(sd[j]*100)+'。';
      return {choice:raw,controls,html:pair(left,metric('保留模型的年化净超额收益差',sign(diff)+' bp')+
        note(j===2?'风险相同时，四策略占优':'直接重配提高收益，也放大风险',j===2?'把三策略主动收益事后缩放至相同的超额波动率，年化净超额收益从 '+pct(100*v[1])+' 降到 '+pct(100*v[2])+'。':'移除后多赚了 '+bp(-before)+'，同时超额波动率升至原来的 '+fmt(sd[1]/sd[0])+' 倍。再匹配风险，看看结论是否改变。')),
        text,caption:'保留 10% 市场仓位，只事后缩放主动部分。这里比较算术年化超额收益，与总账户复合年化的算法不同。',
        rows:[['实验','年化净超额收益','年化超额波动率'],...[0,1,2].map(t=>[names2[t],pct(v[t]*100,3),pct(sd[t]*100,3)])]};
    }
    const restored=paths(null), cash=paths(key);
    const bars=x.sleeves.map((k,j)=>btn(k,'<span>'+names[j]+'</span>'+track(r.sharpeGain[j]*200)+'<b>'+sign(r.sharpeGain[j],3)+'</b>',k===key,'xl-gain')).join('');
    const [all,some,total]=r.offset;
    const delta=(restored.excess_ann-cash.excess_ann)*10000;
    const explanation=idx===3?'<div class="xl-count" aria-hidden="true">'+Array.from({length:total},(_,j)=>'<i class="'+(j<all?'solid':j<some?'jade':'')+'"></i>').join('')+'</div>'+
      '<p>其余三项合计亏损的 <b>'+total+'</b> 个月里，模型有 <b>'+some+'</b> 个月盈利，其中 <b>'+all+'</b> 个月完全抵消了亏损。</p>':
      '<p>资金留在现金账户时，其他三项的资金预算保持不变。加回后的历史夏普有所提高，差异仍有不确定性。</p>';
    const text='将'+names[idx]+'从现金加回，超额夏普从 '+fmt(cash.sharpe,3)+' 变为 '+fmt(restored.sharpe,3)+'，年化净超额收益增加 '+bp(delta)+'。';
    return {choice:key, controls,html:pair(title('逐项加回后的夏普增量')+bars+line('年化净超额收益增量',sign(delta)+' bp'),title(names[idx])+metrics(metric('留现金',fmt(cash.sharpe,3)),metric('加回后',fmt(restored.sharpe,3)))+explanation),
      text,caption:'V10 · 单边 10 bp。四次加回实验中，校正后只有模型项的夏普提升显著。色块按盈亏程度分组，每格代表一个月。',
      rows:[['子策略','留现金夏普','加回后夏普','夏普增量','年化净超额收益增量 bp'],...x.sleeves.map((k,j)=>[names[j],fmt(paths(k).sharpe,3),fmt(restored.sharpe,3),sign(r.sharpeGain[j],3),fmt((restored.excess_ann-paths(k).excess_ann)*10000)])]};
  };
  handlers.net=(raw,r)=>{
    const choice=choose(raw,['separate','netted'],'netted'),on=choice==='netted';
    const controls=group('订单处理',[['separate','分开执行'],['netted','逐股合并']],choice);
    const v=r[choice],sum=v[0]+v[1],saving=r.separate[0]+r.separate[1]-sum;
    const text=on?'合并后两项成本合计节省 '+bp(saving)+'，扣除其他影响后，年化主动净收益提高 '+bp(r.gain)+'。':'分开执行时，交易与借券等费用合计每年 '+bp(sum)+'。';
    const side=metric('年化主动净收益增量',sign(on?r.gain:0)+' bp','相对分开执行')+
      line('交易费节省',bp(r.separate[0]-v[0]))+line('借券费和罚金节省',bp(r.separate[1]-v[1]))+line('其他影响',sign(on?r.gain-saving:0)+' bp');
    const left=title('年均成本合计 · '+bp(sum))+
      '<div class="xl-stacks">'+['交易费','借券费与罚金'].map((s,i)=>'<div>'+line(s,bp(v[i]))+track(v[i]/1.2,i?'gold':'')+'</div>').join('')+'</div>'+
      note('首次建仓有 831 只股票出现反向目标','按股票合并多空目标，股票总敞口从 122.17% 降至 89.06%。');
    return {choice,controls,html:pair(left,side),text,caption:'固定四项预算，比较同一参考账户。合单收益已经包含在报告的净收益中，不能再次相加。1 bp 等于 0.01%。',
      rows:[['项目','分开执行 bp/年','逐股合并 bp/年'],['交易费',...['separate','netted'].map(k=>fmt(r[k][0]))],['借券费和罚金',...['separate','netted'].map(k=>fmt(r[k][1]))],['主动净收益增量','0',fmt(r.gain)]]};
  };
  // R01 capacity experiment. The cost-only curve is separate from the
  // observed five-day simulations. Never interpolate a passing AUM.
  const count=n=>n.toLocaleString('en-US',{maximumFractionDigits:0});
  const dollars=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const kinds=['fixed','reinvest'];
  const accountTitle=k=>k==='fixed'?'固定本金':'复投起点';
  const capViews=[['summary','容量结论'],['limit','单股成交上限'],['coverage','覆盖率计算']];
  function capPanel(choice){
    return choice.startsWith('limit-')?'limit':choice.startsWith('coverage-')?'coverage':'summary';
  }
  function costCurve([intercept,impact]){
    const zero=(intercept/impact)**2;
    const x=a=>42+394*a/6e9,y=v=>14+144*(400-v)/400;
    const coords=Array.from({length:121},(_,i)=>{
      const a=6e9*(i/120)**2;
      return fmt(x(a))+','+fmt(y(intercept-impact*Math.sqrt(a)));
    });
    const ticks=[0,100,200,300,400].map(v=>'<path d="M42 '+y(v)+'H436"/><text x="33" y="'+(y(v)+5)+'" text-anchor="end">'+v+'</text>').join('');
    const sizes=[0,10,20,30,40,50,60].map(v=>'<text x="'+x(v*1e8)+'" y="184" text-anchor="middle">'+v+'</text>').join('');
    const balance=fmt(zero/1e8,1)+' 亿美元';
    return '<div class="cap-curve"><h3>全部成交假设下的盈亏平衡点</h3>'+
      '<div class="cap-formula">α<sub>净</sub>(A) = '+intercept+' − '+impact+' √A</div>'+
      '<div class="cap-solve">令净 α = 0，A = ('+intercept+' ÷ '+impact+')² 美元</div>'+
      '<div class="cap-units">年化净 Alpha（基点）</div>'+
      '<svg viewBox="0 0 460 195" role="img" aria-label="全部成交时，净 Alpha 随本金增加而下降，约在 '+balance+' 归零">'+
      '<g stroke="#cad5cd">'+ticks+'</g>'+sizes+'<path d="M42 158H436" stroke="#829b93"/>'+
      '<polyline points="'+coords.join(' ')+'" fill="none" stroke="#1f6160" stroke-width="3.2" stroke-linecap="round"/>'+
      '<path d="M'+x(zero)+' 150V76h-16" stroke="#a87630" stroke-dasharray="4 3" fill="none"/>'+
      '<circle cx="'+x(zero)+'" cy="158" r="5" fill="#a87630"/>'+
      '<text x="'+(x(zero)-22)+'" y="62" text-anchor="end" class="cap-mark">'+balance+'</text>'+
      '<text x="'+(x(zero)-22)+'" y="82" text-anchor="end">净 Alpha 归零</text></svg>'+
      '<div class="cap-axis">本金（亿美元）</div></div>';
  }
  function capSummary(raw,r){
    const kind=raw.startsWith('reinvest')?'reinvest':'fixed',which=raw.endsWith('-1')?1:0;
    const choice=kind+'-'+which,[amount,coverage,alpha]=r[kind][which],mode=accountTitle(kind);
    const results=kinds.flatMap(k=>r[k].map(([a,c,v],i)=>[k+'-'+i,accountTitle(k),a,c,v,i===0]));
    const cells=results.map(([id,name,a,c,v,pass])=>btn(id,
      '<span>'+name+'</span><b>'+count(a)+'</b><b>'+pct(c)+'</b><span>'+fmt(v)+'</span><strong class="'+(pass?'':'cap-miss')+'">'+(pass?'通过':'未过')+'</strong>',
      id===choice,'cap-row')).join('');
    const next=r[kind][1],best=r[kind][0];
    const takeaway=which===0?mode+'最高通过 '+m(best[0])+'。再加 '+m(next[0]-best[0])+'，覆盖率降至 '+pct(next[1])+'。':
      mode+' '+m(amount)+'，净 α 为 '+pct(alpha/100,3)+'，覆盖率低于门槛 '+fmt(90-coverage)+' 个百分点。';
    const grid='<div class="cap-results"><h3>五日执行模拟 <small>本金按万美元计</small></h3>'+
      '<div class="cap-row cap-label"><span>账户</span><span>本金</span><span>原单覆盖率</span><span>净 α (bp)</span><span>结果</span></div>'+
      '<div role="group" aria-label="选择账户和本金查看成交瓶颈">'+cells+'</div>'+
      '<div class="cap-insight">'+takeaway+'</div>'+
      '<div class="cap-legend">净 α 为年化净 FF6 Alpha，100 bp = 1%。固定本金每月重置。</div></div>';
    return {choice,heading:'五日原单覆盖率先跌破 90%，净 Alpha 仍高于 3%',
      html:'<div class="cap-grid cap-summary">'+costCurve(r.unconstrained)+grid+'</div>',
      caption:'逐档提高本金，取全部达标的最高测试档。原单覆盖率、平均资金部署率和第 5 日平均风险保留率均须达到 90%，年化净 FF6 Alpha 至少 2%，资金与账务检查也须通过。',
      text:mode+' '+m(amount)+'，五日原单覆盖率 '+pct(coverage)+'，年化净 FF6 Alpha '+bp(alpha)+'。该档'+(which?'未通过':'通过')+'五日测试。'+
        '全部成交假设下的盈亏平衡点约为 '+fmt((r.unconstrained[0]/r.unconstrained[1])**2/1e8,1)+' 亿美元。',
      rows:[['账户','规模（万美元）','五日原单覆盖率','年化净 FF6 Alpha（bp）','原报告结论'],
        ...results.map(([,name,a,c,v,pass])=>[name,a,pct(c),fmt(v),pass?'通过':'未通过'])]};
  }
  function capLimit(raw){
    const {rates,coverage,alpha}=x.auction;
    const limit=choose(Number(raw.split('-')[1]),rates,10),j=rates.indexOf(limit);
    const day=1000000,open=day*.02*limit/100,close=day*.08*limit/100,total=open+close;
    const fraction=Number((total/day*100).toFixed(2))+'%';
    const controls=group('每个竞价时段的参与率',rates.map(n=>['limit-'+n,n+'%']),'limit-'+limit);
    const calc='<div><h3>单股算例 <small>假设预估和实际日成交量均为 100 万股</small></h3>'+
      '<div class="cap-equation"><span>开盘</span><span>100 万 × 2% × '+limit+'%</span><b>'+count(open)+' 股</b></div>'+
      '<div class="cap-equation"><span>收盘</span><span>100 万 × 8% × '+limit+'%</span><b>'+count(close)+' 股</b></div>'+
      '<div class="cap-total"><span>每日最多成交</span><b>'+count(total)+' 股</b></div>'+
      '<p>报单前，用过去 20 个交易日的美元成交额中位数除以调整后的昨收价，估算日成交股数。撮合时再受当日实际成交量限制。</p></div>';
    const view='<div><h3>复投起始本金 1 亿美元 <small>五日原单覆盖率</small></h3>'+
      '<div class="cap-bars">'+rates.map((n,i)=>bar('参与 '+n+'%',coverage[1][i],100,i===j?'':'dim',pct(coverage[1][i]),90)).join('')+'</div>'+
      '<div class="cap-insight">竖线为 90% 门槛。即使把参与率提高到 20%，原单也仅覆盖 '+pct(coverage[1].at(-1))+'。</div></div>';
    return {choice:'limit-'+limit,heading:'竞价参与率为 '+limit+'% 时，单股日上限为全天成交量的 '+fraction,
      html:'<div class="cap-options"><span>开盘与收盘竞价参与率</span>'+controls+'</div><div class="cap-grid cap-method">'+calc+view+'</div>',
      caption:'同一只股票的交易额度由各策略共享。容量测试采用 10% 参与率，五日计划额度为参考日成交额的 5%。其他参与率只做情景比较。',
      text:'假设全天 100 万股，开、收盘各参与 '+limit+'%，合计最多 '+count(total)+' 股。起始 1 亿美元复投时，五日原单覆盖率为 '+pct(coverage[1][j])+'。',
      rows:[['竞价参与率','全天成交上限','开盘上限（股）','收盘上限（股）','1 亿美元复投覆盖率','年化净 FF6 Alpha'],
        ...rates.map((n,i)=>[n+'%',pct(n/10),200*n,800*n,pct(coverage[1][i]),pct(alpha[1][i],3)])]};
  }
  function capCoverage(raw,r){
    const large=raw!=='coverage-small',i=Number(large),choice=large?'coverage-large':'coverage-small';
    const [principal,orders,missed,volume]=r.amounts[i],filled=orders-missed,rate=100*filled/orders;
    const controls=group('复投起始本金',[['coverage-small','100 万美元'],['coverage-large','1 亿美元']],choice);
    const calc='<div><h3>五日原单覆盖率 <small>按累计名义金额计算</small></h3>'+
      '<div class="cap-ratio"><span>五日内按原方向成交的金额之和</span><span>原始订单金额之和</span><strong>= '+pct(rate)+'</strong></div>'+
      '<p>每次调仓，按股票合并多空目标，再减去账户已有持仓，得到原始订单。每笔只计同方向成交额，最多计入该笔原始需求。</p></div>';
    const view='<div><h3>130 个月的订单汇总 <small>万美元</small></h3>'+
      line('累计原始需求',dollars(orders))+line('未成交金额',dollars(missed))+
      line('已覆盖金额',dollars(filled))+
      '<div class="cap-insight">'+dollars(filled)+' ÷ '+dollars(orders)+' = <b>'+pct(rate)+'</b></div></div>';
    return {choice,heading:'复投本金从 100 万增至 1 亿美元，覆盖率从 97.67% 降至 82.45%',
      html:'<div class="cap-options"><span>复投起始本金</span>'+controls+'</div><div class="cap-grid cap-method">'+calc+view+'</div>',
      caption:'本组复投模拟的竞价参与率为 10%。未成交金额中，有 '+pct(volume)+' 源于实际成交量或预估成交量的限制。',
      text:'复投起点 '+m(principal)+'，累计原始需求 '+dollars(orders)+' 万美元，未成交 '+dollars(missed)+' 万美元，五日原单覆盖率 '+pct(rate)+'。',
      rows:[['起始本金（万美元）','累计需求（万美元）','累计未成交（万美元）','五日覆盖率','两类成交量限制占漏单比例'],
        ...r.amounts.map(([p,a,b,v])=>[p,a,b,pct(100*(a-b)/a),pct(v)])]};
  }
  handlers.five=(raw,r)=>{
    const panel=capPanel(raw);
    const result=panel==='limit'?capLimit(raw):panel==='coverage'?capCoverage(raw,r):capSummary(raw,r);
    result.controls=group('五日容量的计算与结果',capViews,panel);
    result.html='<div class="cap-body">'+result.html+'</div>';
    return result;
  };
  handlers.auction=(raw,r)=>{
    const large=!raw.startsWith('small-'),k=large?1:0, size=large?'large':'small';
    const limit=choose(Number(raw.split('-')[1]),r.rates,10),j=r.rates.indexOf(limit);
    const choice=size+'-'+limit;
    const controls=group('复投起始本金',[['small-'+limit,'100 万美元'],['large-'+limit,'1 亿美元']],choice);
    const left=title('开盘与收盘的竞价参与率')+group('竞价池参与率',r.rates.map(n=>[size+'-'+n,n+'%']),choice)+
      title('五日原单覆盖率 · 竖线为 90%')+r.rates.map((n,i)=>bar(n+'% 参与率',r.coverage[k][i],100,i===j?'':'dim',pct(r.coverage[k][i]),90)).join('');
    const text='复投起点 '+(large?'1 亿':'100 万')+'美元，竞价池参与率 '+limit+'%，原单覆盖率 '+pct(r.coverage[k][j])+'，年化净 FF6 Alpha '+pct(r.alpha[k][j])+'。';
    return {choice, controls,html:pair(left,metrics(metric('原单覆盖率',pct(r.coverage[k][j])),metric('年化净 Alpha',pct(r.alpha[k][j])))+
      line('全天成交量上限',pct(limit*.1))+
      note(large?'四档都未达到 90%':'四档覆盖率都超过 90%','假设开盘占全天成交量的 2%，收盘占 8%。两次竞价各参与 '+limit+'%，合计最多成交全日的 '+pct(limit*.1)+'。')),
      text,caption:'复投模拟 · 10% 竞价参与率与 V10 的市场资金占比是两个独立设定。只有 10% 档做过密集资金测试。',
      rows:[['复投起点（万美元）','竞价池参与率','覆盖率','年化净 FF6 Alpha'],...[0,1].flatMap(t=>r.rates.map((n,i)=>[t?10000:100,n+'%',pct(r.coverage[t][i]),pct(r.alpha[t][i],3)]))]};
  };
  handlers.loss=(raw,r)=>{
    const choice=choose(raw,['orders','other','fees'],'orders');
    const items=['未成交订单','其他影响（扣费前）','净成本增加'];
    const info={
      orders:['没能开仓或加仓的空头','未成交订单造成的损失中，空头一项就占 '+bp(r.short)+'。交易额度不足改变了持仓，进而影响后续收益。'],
      other:['其他变化抵消一部分损失','未成交订单造成的损失扣去这一项后，毛 Alpha 共减少 26.78 bp，占总损失的 97.1%。'],
      fees:['多付的费用只是小部分','交易费和冲击成本增加 4.74 bp，借券费减少 3.93 bp，净增 0.81 bp。']
    };
    const rows=items.map((name,i)=>{
      const id=['orders','other','fees'][i],v=r.components[i];
      return btn(id,'<span>'+name+'</span><span class="xl-diverge"><i style="left:'+(12+Math.min(0,v)*2.75)+'%;width:'+(Math.abs(v)*2.75)+'%" class="'+(v<0?'jade':'gold')+'"></i></span><b>'+sign(v)+'</b>',id===choice,'xl-gain');
    }).join('');
    const text='固定本金从 3,000 万美元升至 1 亿美元，年化净 FF6 Alpha 损失 '+bp(r.total)+'。'+info[choice][1];
    return {choice,controls:'',html:pair(title('年化净 FF6 Alpha 损失 · bp，点选查看原因')+rows+line('合计损失',bp(r.total)),
      metrics(metric('3,000 万美元',fmt(r.fixedAlpha[0]),'年化净 Alpha · bp'),metric('1 亿美元',fmt(r.fixedAlpha[1]),'年化净 Alpha · bp'))+
      note(...info[choice])),text,caption:'变化以未取整数计算，损失的 95% 区间为 11.48 至 43.69 bp。这里已包含合单收益。负数代表抵消损失。',
      rows:[['损失来源','年化净 FF6 Alpha 损失（bp）'],...items.map((k,i)=>[k,fmt(r.components[i])]),['合计',fmt(r.total)]]};
  };
  handlers.adjust=(raw,r)=>{
    const keys=['original','cost','penalty','balance'], labels=['原策略','成本最小化','超限惩罚','调权并匹配风险'];
    const choice=choose(raw,keys,'cost'),j=keys.indexOf(choice);
    const controls=group('一亿美元执行方案',labels.map((s,i)=>[keys[i],s]),choice);
    const ideas=[
      '按原仓位提交。五日内完成 84.82% 的原订单金额，低于 90% 的门槛。',
      '保持股票名单和多空方向，允许有限偏差来节省成本。修改后的订单更容易完成，却只覆盖了约一半原始需求。',
      '只惩罚预估五日额度以上的订单需求，重新分配四项预算。三种调整中，这种方法保留了最多的原始需求。',
      '模型平均预算从 62.45% 调到 66.71%。只调权时 Alpha 提高 3.74 bp，配平风险后提高 30.82 bp。'
    ];
    const left=title('五日成交 · 竖线为原单覆盖门槛')+bar('原单覆盖率',r.original[j],100,'',pct(r.original[j]),90)+
      bar('新单完成率',r.revised[j],100,'gold')+note(labels[j],ideas[j]);
    const right=metrics(metric('年化净 FF6 α',fmt(r.alpha[j]),'基点 / 年'),metric('夏普比率',fmt(r.sr[j])))+
      line('相对原策略的 α 增量',sign(r.gain[j])+' bp')+
      (j?line('单项 95% 区间',r.ci[j].map(v=>fmt(v)).join(' 至 ')):'')+
      '<div class="xl-status warn">原单覆盖率低于 90%</div>';
    const text='固定 1 亿美元，'+labels[j]+'的年化净 FF6 Alpha 为 '+bp(r.alpha[j])+'，新单完成 '+pct(r.revised[j])+'，原单覆盖 '+pct(r.original[j])+'。';
    return {choice,controls,html:pair(left,right),text,caption:'原单覆盖按原方向的成交金额计算，每只股票最多计入原需求。923 项比较经 Holm 校正后，三种调整的全期 Alpha 增量均不显著。',
      rows:[['方案','年净 FF6 Alpha（bp）','相对原策略增量（bp）','夏普','原单覆盖率','新单完成率'],...labels.map((s,i)=>[s,fmt(r.alpha[i]),fmt(r.gain[i]),fmt(r.sr[i]),pct(r.original[i]),pct(r.revised[i])])]};
  };
  handlers.short=(raw,r)=>{
    const labels=['原参考账户','高波动股禁开空','低价或高波动股强制回补','回补、借费翻倍、延迟一天','复合冲击后增加期货对冲'];
    const keys=['base','ban','cover','stress','hedge'],choice=choose(raw,keys,'stress'),j=keys.indexOf(choice);
    const [ret,beta,alpha]=r.cases[j];
    const bars=labels.map((s,i)=>btn(keys[i],'<span>'+s+'</span>'+track(r.cases[i][2]/.035,i===j?'':'dim')+'<b>'+pct(r.cases[i][2],3)+'</b>',j===i,'xl-gain xl-shock')).join('');
    const descriptions=['年化净超额收益扣掉六个传统因子的解释部分，剩下年化净 Alpha。','禁开新空仓与强制回补分开检验。限制新空头后，账户对大盘更敏感。','禁止持有部分空头，年化净 Alpha 降至 1% 以下。','强制回补、借券费翻倍且交易延迟一天，年化净 Alpha 降至 0.508%。','市场 β 从 0.336 降至 0.095，年化净 Alpha 仍在 0.5% 附近。期货无法替代个股空头。'];
    const text=labels[j]+'时，年化净 FF6 Alpha '+pct(alpha,3)+'，市场 β '+fmt(beta,3)+'，年化净超额收益 '+pct(ret,3)+'。';
    return {choice,controls:'',html:pair(title('不同融券情景下的年化净 FF6 Alpha')+bars,
      title(labels[j])+metrics(metric('市场 β',fmt(beta,3)),metric('年净超额收益',pct(ret,3)))+note(['六因子调整后的收益','空头受限放大市场敞口','强制回补的代价','融券和执行压力叠加','期货对冲的边界'][j],descriptions[j])),
      text,caption:'另做 3,000 万美元起始复投压力测试。成交量减半并召回最难归还的股票，389 次均能应付 10% 赎回，其中 385 次未按期还券。券源为模拟假设。',
      rows:[['参考账户情景','年化净超额收益','市场 β','年化净 FF6 Alpha'],...labels.map((s,i)=>[s,pct(r.cases[i][0],3),fmt(r.cases[i][1],3),pct(r.cases[i][2],3)])]};
  };
  function describe(key,raw=''){
    if(!Object.hasOwn(handlers,key))return null;
    const [name,titleText,chapter,scope]=sources[key];
    const r=handlers[key](raw||'',x[key]);
    let heading=titleText;
    if(key==='five')heading=r.heading;
    if(key==='auction')heading=r.choice.startsWith('large-')
      ?'1 亿美元起步，四档竞价参与率均未达标'
      :'100 万美元起步，四档原单覆盖率均超过 90%';
    const pages=key==='five'?{summary:[34,55],limit:[55,57],coverage:[55,56]}[capPanel(r.choice)]:x[key].pages;
    const ref='Alpha Lab · 第 '+pages.join('、')+' 页';
    return {...r,key,name,heading,chapter,scope,ref,period:months,
      hash:'view='+key+'&case='+r.choice};
  }
  function mount(node,key,choice,change){
    let current;
    const saved={summary:'fixed-0',limit:'limit-10',coverage:'coverage-large'};
    function render(id,clicked){
      const target=key==='five'&&Object.hasOwn(saved,id)?saved[id]:id;
      const r=describe(key,target);if(!r)return;
      if(key==='five')saved[capPanel(r.choice)]=r.choice;
      current=r;
      node.classList.add('exhibit');
      node.innerHTML=(r.controls?'<div class="xl-controls">'+r.controls+'</div>':'')+r.html+
        '<div class="xl-bottom"><span>'+r.caption+'</span><small>'+r.ref+'</small></div>'+
        '<div class="xl-live" role="status" aria-live="polite"></div>';
      if(clicked){
        const focused=[...node.querySelectorAll('button')].find(b=>b.dataset.case===id);
        if(focused)focused.focus({preventScroll:true});
        node.querySelector('.xl-live').textContent=r.text;
        if(change)change(r);
      }
    }
    node.onclick=e=>{const b=e.target.closest('[data-case]');if(b)render(b.dataset.case,true);};
    render(choice,false);return current;
  }
  window.StoneLab={describe,mount,sources};
})();
