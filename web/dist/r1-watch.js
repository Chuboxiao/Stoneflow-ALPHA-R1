/* R1 month-end monitoring. Load after r1-engine.js and r1-allocation.js. */
(function (host) {
  'use strict';
  const cjs = typeof module !== 'undefined' && module.exports;
  const E = cjs ? require('./r1-engine.js') : host.StoneEngine;
  const A = cjs ? require('./r1-allocation.js') : host.SFAllocation;
  const period = 36;
  const validMonth = m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  const serial = m => Number(m.slice(0,4)) * 12 + Number(m.slice(5));

  function through(data, month) {
    const end = data.dates.indexOf(month);
    if (!validMonth(month) || end < 0) throw Error('请选择月账中的检查月。');
    if (end < period) throw Error('检查月及以前需要 36 个完整月。');
    // dates[0] is the opening NAV. Limit the dates before fromReview reads returns.
    const dates = data.dates.slice(0, end + 1);
    if (!dates.every((m,i) => validMonth(m) && serial(m) === serial(month) - end + i))
      throw Error('月账月份必须连续且递增。');
    const rows = E.fromReview({dates, plans:data.plans, benchmarks:data.benchmarks});
    for (const [m,...series] of rows) {
      if (!series.every(v => Number.isFinite(v) && v > -1)) throw Error(m + ' 月收益缺失或无效。');
    }
    return rows;
  }

  function scan(data, month) {
    const rows = through(data, month).slice(-period);
    const obs = E.inspect(rows, month);
    return {
      ...obs, counts:obs.triggers.filter(t => t.hit).length,
      months:rows.map(r => r[0]), nav:obs.ref.curve.slice(1),
      under:obs.ref.under.slice(1), market:rows.map(r => r[3])
    };
  }

  function timeline(data, month) {
    const rows = through(data, month);
    const result = [];
    let previous = [];
    for (let end = period; end <= rows.length; end++) {
      const month = rows[end - 1][0];
      const obs = E.inspect(rows.slice(end - period, end), month);
      const names = obs.triggers.filter(t => t.hit).map(t => t.name);
      result.push({month, count:names.length, names,
        opened:names.filter(n => !previous.includes(n)),
        resolved:previous.filter(n => !names.includes(n))});
      previous = names;
    }
    return result;
  }

  const labels = {core:'核心动量',ibes:'盈利预期修正',issuance:'净股权发行',ipca:'OLS + IPCA6'};
  // Only actual changes relative to V10 count. Two different suspended sleeves
  // do not match just because they share the same redistribution policy.
  function changes(p) {
    const keys = [];
    if (p.weight !== A.base.weight) keys.push('大盘比例');
    if (p.cash !== A.base.cash) keys.push('额外现金');
    if (p.drop !== A.base.drop) keys.push('暂停' + labels[p.drop]);
    return keys;
  }
  function related(records, month, params) {
    if (!validMonth(month)) throw Error('检查月须为 YYYY-MM。');
    const target = A.check(params);
    const dimensions = changes(target);
    const list = [];
    for (const record of records) {
      if (!validMonth(record?.month) || record.month >= month) continue;
      let p;
      try { p = A.check(record.params); } catch { continue; }
      const same = Object.keys(A.base).every(k => target[k] === p[k]);
      const other = changes(p);
      const shared = dimensions.filter(k => other.includes(k));
      if (!same && !shared.length) continue;
      const sameSet = shared.length === dimensions.length && shared.length === other.length;
      const match = same ? '相同参数' : '共同改动 · ' + shared.join('、');
      list.push({record, match, same, sameSet, count:shared.length});
    }
    list.sort((a,b) => b.same - a.same || b.sameSet - a.sameSet || b.count - a.count ||
      b.record.month.localeCompare(a.record.month) ||
      String(b.record.createdAt ?? '').localeCompare(String(a.record.createdAt ?? '')));
    return list.slice(0,3).map(({record,match}) => ({record,match}));
  }

  const api = {scan, timeline, related};
  if (cjs) module.exports = api;
  else host.SFWatch = api;
})(globalThis);
