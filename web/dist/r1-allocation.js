/* R1 allocation experiments. Load after r1-engine.js.
   Each V0 history already contains its own execution assumptions and fees.
   A cash policy within V0 and the external cash allocation are distinct. */
(function(host) {
  'use strict';
  const commonJS = typeof module !== 'undefined' && module.exports;
  const E = commonJS ? require('./r1-engine.js') : host.StoneEngine;
  const base = Object.freeze({weight:10, cash:0, drop:'none', policy:'full'});
  const sleeves = ['core','ibes','issuance','ipca'];
  const grid = [0,5,10,15,20];

  function check(params) {
    const {weight, cash, drop, policy} = params || {};
    if (!grid.includes(weight) || !grid.includes(cash)) {
      throw Error('大盘和额外现金比例均须选 0%、5%、10%、15% 或 20%。');
    }
    if (drop === 'none' ? policy !== 'full' :
        !sleeves.includes(drop) || !['cash','iv'].includes(policy)) {
      throw Error('保留全部策略时使用原预算。移除一项时，请选择留作现金或按逆波动率重配。');
    }
    return {weight, cash, drop, policy};
  }

  function validate(raw) {
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); }
      catch { throw Error('请提供有效的 JSON 提案。'); }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        Object.keys(raw).sort().join(',') !== 'action,cash,challenge,drop,policy,reason,weight') {
      throw Error('提案须包含操作、大盘比例、额外现金、移除策略、预算处理、理由和反证条件七项。');
    }
    const p = check(raw);
    const same = Object.keys(base).every(k => p[k] === base[k]);
    if (raw.action !== (same ? 'hold' : 'test')) {
      throw Error('维持原方案需使用 V10 参数。测试方案至少要改动一项配置。');
    }
    if (![raw.reason, raw.challenge].every(s => typeof s === 'string' &&
        s.trim() && Array.from(s.trim()).length <= 450)) {
      throw Error('理由和反证条件各需 1 至 450 字。');
    }
    return {action:raw.action, ...p, reason:raw.reason.trim(), challenge:raw.challenge.trim()};
  }

  const serial = s => Number(s.slice(0,4)) * 12 + Number(s.slice(5));
  // dates[0] identifies the initial NAV. returns[0] is earned in dates[1].
  function span(data, month, phase) {
    if (!['history','future'].includes(phase)) throw Error('未知复核阶段。');
    const end = data.dates.indexOf(month);
    if (end < 0) throw Error('无法在月账中找到检查月。');
    const count = phase === 'history' ? 36 : 6;
    const start = phase === 'history' ? end - count : end;
    if (start < 0 || start + count >= data.dates.length) return null;
    const dates = data.dates.slice(start + 1, start + count + 1);
    if (!dates.every((s,i) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s) &&
        serial(s) === serial(month) + (start + 1 + i - end))) {
      throw Error('复核窗口的月份必须连续、严格递增。');
    }
    return {start, dates};
  }

  function rowsOf(data, window, p) {
    const pick = bp => {
      const paths = data.plans.filter(t => t.account === 'V0' && t.bp === bp &&
        t.drop === (p.drop === 'none' ? null : p.drop) && t.policy === p.policy);
      if (paths.length !== 1) throw Error('无法唯一确定所选配置的 ' + bp + ' bp 月账。');
      return paths[0].returns;
    };
    const series = [pick(10),pick(20),data.benchmarks.market.returns,data.benchmarks.cash.returns];
    return window.dates.map((date,i) => {
      const values = series.map(s => s?.[window.start+i]);
      if (!values.every(x => Number.isFinite(x) && x > -1)) throw Error(date + ' 收益数据缺失或无效。');
      return [date,...values];
    });
  }

  function run(data, month, params, phase = 'history') {
    const p = check(params);
    const window = span(data, month, phase);
    if (!window) return null;
    const ref = rowsOf(data, window, base);
    const rows = p.drop === 'none' ? ref : rowsOf(data, window, p);
    const active = 1 - p.weight / 100 - p.cash / 100;
    // The blend is reset monthly. Fees are already embedded in both V0 series.
    const blend = (v,m,rf) => active * v + p.weight / 100 * m + p.cash / 100 * rf;
    const adjusted = rows.map(([d,v10,v20,m,rf]) =>
      [d,blend(v10,m,rf),blend(v20,m,rf),m,rf]);
    const baseline = E.metrics(ref,10), baseCost = E.metrics(ref,10,20);
    const candidate = E.metrics(adjusted,0), cost = E.metrics(adjusted,0,20);
    const checks = [
      ['最大回撤不加深',candidate.dd >= baseline.dd - 1e-10],
      ['年化波动不增加',candidate.vol <= baseline.vol + 1e-10],
      ['累计收益落后不超 1 个百分点',candidate.ret - baseline.ret >= -.01 - 1e-10],
      ['20 bp 下累计收益落后不超 1 个百分点',cost.ret - baseCost.ret >= -.01 - 1e-10]
    ];
    const {dates} = window;
    return {base:baseline, candidate, cost, baseCost, checks, passed:checks.every(t=>t[1]),
      dates, from:dates[0], to:dates.at(-1), n:dates.length};
  }

  function packet(data, month) {
    const window = span(data, month, 'history');
    if (!window) throw Error('复核需要截至检查月的连续 36 个月。');
    const observation = E.inspect(rowsOf(data, window, base), month);
    const variants = sleeves.map(drop => {
      const trial = run(data, month, {...base, drop, policy:'iv'});
      const {weight, ...gaps} = E.packet(observation, [trial]).prior[0];
      return {drop, ...gaps};
    });
    return {...E.packet(observation, []), mode:'allocation-v2', variants};
  }

  const api = {base, check, validate, run, packet};
  if (commonJS) module.exports = api;
  else host.SFAllocation = api;
})(globalThis);
