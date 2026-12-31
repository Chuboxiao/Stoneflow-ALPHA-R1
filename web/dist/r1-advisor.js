/* The presenter owns all networking and credentials. This view only requests
   a single, operator-approved review after an explicit click. */
(function () {
  'use strict';
  const icons = {
    close:'M6 6l12 12M18 6L6 18',
    arrow:'M4 12h16m-6-6 6 6-6 6',
    link:'M8 16H5a2 2 0 0 1-2-2V5h18v9a2 2 0 0 1-2 2h-3M12 16v4m-5 0h10',
    copy:'M8 8h12v13H8zM15 5V3H4v13h1',
    file:'M6 3h8l4 4v14H6zM9 11h6m-6 4h6',
    tune:'M3 8h6m4 0h8M3 16h10m4 0h4M9 6h4v4H9zM13 14h4v4h-4z'
  };
  const icon = key => '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>';
  const names = {core:'核心动量',ibes:'盈利预期修正',issuance:'净股权发行',ipca:'OLS + IPCA6'};
  const ids = ['qwen','openai','deepseek'];
  const percent = x => (100*x).toFixed(2)+'%';
  function summary(p) {
    const sleeves = p.drop === 'none' ? '保留四项策略' :
      '移除'+names[p.drop]+'，预算'+(p.policy === 'iv' ? '按逆波动率重配' : '另留现金');
    return '大盘 '+p.weight+'% · 额外现金 '+p.cash+'% · '+sleeves;
  }
  function rule(p) {
    const triggers = [];
    if (p.marketReturn <= -.08) triggers.push('大盘当月下跌 '+percent(-p.marketReturn));
    if (p.vol24 > 0 && p.vol6/p.vol24 >= 1.5) triggers.push('近半年波动达到此前两年的 '+(p.vol6/p.vol24).toFixed(2)+' 倍');
    const cash=triggers.length?10:5;
    return {action:'test', weight:10,cash,drop:'none',policy:'full',
      reason:(triggers.length?triggers.join('，'):'大盘跌幅和波动均未触发预警')+'。维持大盘 10%，额外留出 '+cash+'% 现金，检验回撤能否减轻。',
      challenge:'若最大回撤加深或累计净收益落后超过 1 个百分点，保留原方案。'};
  }

  // A diagnostic, intentionally based on magnitude, not on the best historical return.
  function sensitivity(p) {
    const v=p.variants.reduce((a,b)=>Math.abs(a.riskGap)>=Math.abs(b.riskGap)?a:b);
    return {action:'test',weight:10,cash:0,drop:v.drop,policy:'cash',
      reason:'逐项暂停并重配时，'+names[v.drop]+' 对年化波动影响最大，变化了 '+(Math.abs(v.riskGap)*100).toFixed(2)+' 个百分点。改把释放的预算留作现金，单独复算。',
      challenge:'若留现后风险仍恶化或累计收益损失超过限制，保留四项策略。'};
  }

  function open({packet,esc,onApply,onSeries,answers={},guide}) {
    const A = window.SFAllocation;
    let link = null, busy = '', notice = '';
    const {options,bridge,vendors,mounted,hosted,liveLabel} = window.SFMonitor.presenter(()=>link);
    const input = JSON.parse(JSON.stringify(packet));
    const prompt = guide+'\n\n'+JSON.stringify(input,null,2);
    const sample = A.validate(rule(input)), alternate=A.validate(sensitivity(input));
    const dialog = document.createElement('dialog');
    dialog.className = 'sfa';
    dialog.setAttribute('aria-label','AI 参数复核');
    const $ = sel => dialog.querySelector(sel);
    const errors = Object.create(null);
    const btn = (act,label,kind='',disabled=false) =>
      '<button type="button" class="'+kind+'" data-sfa="'+act+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
    dialog.innerHTML = `
      <div class="sfa-head"><div><small>ALPHA R1　/　${esc(input.month)} 月末</small><h2>AI 参数复核</h2></div>
        <button type="button" data-sfa="close" aria-label="关闭" autofocus>${icon('close')}</button></div>
      <div class="sfa-body">
        <p>给每个模型相同的历史摘要，独立听取意见。填入提案后，由你决定是否运行回测。</p>
        <details class="sfa-input"><summary>${icon('file')} 查看输入 · 5 项指标与 4 组对照</summary>
          <p>大盘月收益 ${percent(input.marketReturn)}，近半年与此前两年年化波动分别为 ${percent(input.vol6)}、${percent(input.vol24)}。当前回撤 ${percent(input.currentDrawdown)}，近一年相对现金收益差 ${(input.excess12*100).toFixed(2)} 个百分点。</p>
          <p>逐项移除子策略，按逆波动率重配。下表为过去 36 个月相对 V10 的差值，单位为百分点。回撤差为正表示改善。</p>
          <table><thead><tr><th>移除项</th><th>净收益</th><th>波动</th><th>回撤</th><th>20 bp<br>净收益</th></tr></thead>
            <tbody>${input.variants.map(v=>'<tr><th>'+esc(names[v.drop])+'</th>'+[v.returnGap,v.riskGap,v.drawdownGap,v.costGap].map(x=>'<td>'+(x*100).toFixed(2)+'</td>').join('')+'</tr>').join('')}</tbody></table>
          <details><summary>完整请求正文</summary><pre></pre></details>
        </details>
        <section class="sfa-connect" aria-live="polite"></section>
        <details class="sfa-help"><summary>在 Mac 上开启模型服务</summary>
          <ol><li>在项目文件夹双击「启动穿石AI汇报.command」。</li>
          <li>仅在终端按提示输入各平台的专用密钥，不用的平台按回车跳过。保持终端打开。</li>
          <li>在自动打开的网页回到本页，点「连接本机」。逐个请求复核，在 Mac 弹窗确认一次。公开页可能需要允许访问本地网络。</li></ol></details>
        <div class="sfa-answers" aria-live="polite"></div>
        <section class="sfa-rule"><h3>${icon('tune')} 规则演练 <small>离线 · 不调用 AI</small></h3>
          <p>${esc(sample.reason)}</p>
          ${btn('rule','填入额外现金 '+sample.cash+'% '+icon('arrow'))}
          <details class="sfa-extra"><summary>另一个例子 · 暂停一条子策略</summary>
          <p>${esc(alternate.reason)}</p>
          ${btn('sensitivity','填入方案 · 暂停'+esc(names[alternate.drop])+'并留现 '+icon('arrow'))}</details></section>
        <details class="sfa-manual"><summary>手动导入 AI 提案</summary>
          <p>复制同一份请求给你使用的模型，粘贴它返回的 JSON 对象。不要粘贴密钥。来源记为手动导入。</p>
          ${btn('copy',icon('copy')+' 复制复核请求')}
          <p role="status" class="sfa-copy"></p>
          <textarea aria-label="模型返回的 JSON" rows="5" spellcheck="false" autocomplete="off" placeholder="粘贴模型返回的 JSON"></textarea>
          <p role="alert" class="sfa-invalid"></p>
          ${btn('import','校验并查看提案','sfa-primary')}</details>
      </div>`;
    $('.sfa-input pre').textContent = prompt;
    function proposals(){
      return [...ids,'manual'].filter(id=>answers[id]?.proposal.action==='test').map(id=>answers[id]);
    }
    function render() {
      const online = mounted || hosted, providers = link?.providers || [];
      const usage = link?.usage, spent = usage && usage.used >= usage.max;
      const state = link ? '已连接本机 · 本月已用 '+usage.used+' / '+usage.max+' 次' :
        online ? '尚未连接本机' : '当前页支持离线演练';
      const line = busy === 'connect' ? '正在读取已启用的模型…' :
        busy ? '请在 Mac 确认 '+vendors[busy][0]+' 请求，等待模型返回。可在 Mac 弹窗拒绝此次请求。' :
        spent ? '本月次数已用完，可手动导入。' :
        link && !providers.length ? '终端未启用模型。重启服务并选择平台。' :
        link ? '每次仅请求一家，需单独授权，可能计费。' :
        online ? '连接只读取可用模型与次数，不发起付费复核。' : '要请求模型，请使用本机启动文件打开的页面。';
      $('.sfa-connect').innerHTML = '<div class="sfa-row"><strong>'+state+'</strong>'+
        (online ? btn('connect',icon('link')+(link?'重新连接':'连接本机'),link?'':'sfa-primary',busy) : '')+
        '</div><p>'+esc(line)+'</p>'+(notice?'<p role="alert">'+esc(notice)+'</p>':'')+
        (providers.length ? '<div class="sfa-list">'+ ids.filter(k=>providers.some(v=>v.id===k)).map(k=>
          '<div class="sfa-row"><div><strong>'+esc(vendors[k][0])+'</strong><small>'+esc(liveLabel(k))+'</small></div>'+
            btn('ask:'+k,busy===k?'等待返回…':Object.hasOwn(answers,k)?'重新复核':'请求复核','sfa-primary',busy||spent)+'</div>'+
            (errors[k]?'<p role="alert">'+esc(errors[k])+'</p>':'')).join('')+'</div>' : '');
      const cards = [];
      for (const id of [...ids,'manual']) {
        if (!Object.hasOwn(answers,id)) continue;
        const {source,proposal:p} = answers[id];
        cards.push('<article data-answer="'+id+'"><h3>'+esc(source)+'</h3><strong>'+
          (p.action==='hold'?'维持 V10':'建议测试')+'</strong> · '+esc(summary(p))+
          '<p>'+esc(p.reason)+'</p><p><b>反证条件</b>　'+esc(p.challenge)+'</p>'+
          btn('use:'+id,(p.action==='hold'?'填入原方案':'填入此方案')+' '+icon('arrow'),'sfa-primary',busy)+'</article>');
      }
      const list = proposals();
      const together = list.length>1 && onSeries ? '<div class="sfa-together">'+
        btn('series','一起回测这 '+list.length+' 份建议 '+icon('arrow'),'sfa-primary',busy)+
        '<small>相同配置只计算一次。维持 V10 的意见保留在记录中。</small><p role="alert"></p></div>' : '';
      $('.sfa-answers').innerHTML = together+cards.join('');
      for (const act of ['close','rule','sensitivity','import']) $('[data-sfa="'+act+'"]').disabled = !!busy;
    }

    async function request(id) {
      if (busy) return;
      busy = id || 'connect';
      notice = '';
      if (id) delete errors[id];
      render();
      try {
        const current = await options();
        if (!dialog.open) return;
        link = {providers:current.providers, usage:current.usage};
        if (!id) return;
        if (!current.providers.some(v=>v.id===id)) throw Error('当前平台未启用，请重新连接。');
        if (link.usage.used >= link.usage.max) throw Error('本月复核次数已用完。');
        const response = await bridge({provider:id,ticket:current.ticket,packet:input});
        if (response.model !== vendors[id][1]) throw Error('返回型号不一致，已忽略本次提案。');
        if (Number.isInteger(response.usage?.used) && response.usage.max===link.usage.max) link.usage = response.usage;
        answers[id] = {source:vendors[id].join(' · '), proposal:A.validate(response.proposal)};
      } catch (e) {
        const msg = String(e.message || '操作未完成，请重新连接。').slice(0,240);
        if (!id) link = null;
        if (id && link?.providers.some(p=>p.id===id)) errors[id] = msg+(Object.hasOwn(answers,id)?' 下方保留上次提案。':'');
        else notice = msg;
      } finally {
        busy = '';
        if (dialog.open) {
          render();
          if (id && !errors[id] && !notice) $('[data-answer="'+id+'"]')?.scrollIntoView({block:'nearest'});
        }
      }
    }
    dialog.addEventListener('click',async event=>{
      const button = event.target.closest('button[data-sfa]');
      if (!button || button.disabled) return;
      const [act,id] = button.dataset.sfa.split(':');
      if (busy) return;
      if (act==='close') return dialog.close();
      if (act==='series' && onSeries) {
        const warning=onSeries(proposals());
        if (warning) $('.sfa-together p').textContent=warning;
        else dialog.close();
        return;
      }
      if (act==='connect') return request();
      if (act==='ask' && ids.includes(id)) return request(id);
      if (act==='copy') {
        try {
          await navigator.clipboard.writeText(prompt);
          $('.sfa-copy').textContent='已复制。将请求粘贴到模型对话中。';
        } catch {
          $('.sfa-input').open=true;
          $('.sfa-input details').open=true;
          const pre = $('.sfa-input pre');
          window.getSelection()?.selectAllChildren(pre);
          pre.scrollIntoView({block:'center'});
          $('.sfa-copy').textContent='已展开请求正文，请手动复制。';
        }
      }
      if (act==='import') {
        try {
          const proposal = A.validate($('textarea').value.trim());
          answers.manual = {source:'手动导入',proposal};
          $('.sfa-invalid').textContent='';
          $('textarea').value='';
          render();
          $('[data-answer="manual"]').scrollIntoView({block:'nearest'});
        } catch (e) { $('.sfa-invalid').textContent=e.message; }
      }
      if (act==='rule' || act==='sensitivity' || (act==='use' && [...ids,'manual'].includes(id) && Object.hasOwn(answers,id))) {
        const answer = act==='use'?answers[id]:{proposal:act==='rule'?sample:alternate,source:'规则演练'};
        onApply(A.validate(answer.proposal),answer.source);
        dialog.close();
      }
    });
    dialog.addEventListener('cancel',e=>{if (busy) e.preventDefault();});
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    render();
    document.body.append(dialog);
    dialog.showModal();
  }
  window.SFAdvisor = {open};
})();
