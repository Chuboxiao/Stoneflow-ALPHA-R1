// Pure calculation rules used by the local workspace and the offline report.
const CapacityReview = (() => {
  'use strict';
  const header = 'aum_usd,sharpe,trade_cost_bp,high_participation_pct';
  function parseCurve(text) {
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    if (lines.shift()?.trim() !== header) throw Error('表头不匹配，请按示例 CSV 保留四列和单位。');
    if (lines.length < 2 || lines.length > 100) throw Error('需要 2 至 100 行规模数据。');
    const curve = lines.map((line, index) => {
      const fields = line.split(',').map(x => x.trim());
      const fail = () => { throw Error('第 ' + (index + 2) + ' 行数据无效。请检查四列数值和单位。'); };
      if (fields.length !== 4 || fields.some(s => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))) fail();
      const [aum, sharpe, cost, high] = fields.map(Number);
      if (![aum, sharpe, cost, high].every(Number.isFinite) || !(aum >= 1 && aum <= Number.MAX_SAFE_INTEGER)
          || !Number.isInteger(aum) || cost < 0 || high < 0 || high > 100) fail();
      return {aum, sharpe, cost, high};
    }).sort((a, b) => a.aum - b.aum);
    if (curve.some((p, i) => i && p.aum === curve[i-1].aum)) throw Error('同一资金规模出现两次，请只导入一条曲线。');
    return curve;
  }
  function estimate(points, aum, v0) {
    if (!Number.isFinite(aum) || aum < points[0].aum || aum > points.at(-1).aum)
      throw Error('资金超出已测试范围，不能外推。');
    const exact = points.find(p => p.aum === aum);
    if (v0) return {aum, sharpe:v0.base - v0.slope * Math.sqrt(aum), drag:v0.impact * Math.sqrt(aum) * 1e4, exact:!!exact};
    if (exact) return {...exact, exact:true};
    const right = points.findIndex(p => p.aum > aum);
    const a = points[right - 1], b = points[right];
    const frac = Math.log(aum / a.aum) / Math.log(b.aum / a.aum);
    const out = {aum, exact:false, bracket:[a.aum, b.aum]};
    for (const k of ['sharpe', 'high', 'cost', 'monthlyCost', 'borrow', 'mdd']) {
      if (a[k] !== undefined) out[k] = a[k] + frac * (b[k] - a[k]);
    }
    return out;
  }
  function firstLimit(points, key, level, lower) {
    const violates = p => lower ? p[key] < level : p[key] > level;
    if (violates(points[0])) return {kind:'below', aum:points[0].aum};
    const i = points.findIndex(violates);
    if (i < 0) return {kind:'above', aum:points.at(-1).aum};
    const a = points[i-1], b = points[i];
    const f = (level - a[key]) / (b[key] - a[key]);
    return {kind:'cross', aum:a.aum * (b.aum / a.aum) ** f};
  }
  function assess(points, aum, floor, limit, v0) {
    if (!Number.isFinite(floor) || floor < 0 || floor > 10 ||
        (!v0 && (!Number.isFinite(limit) || limit < 0 || limit > 100))) throw Error('请检查初筛门槛。');
    const p = estimate(points, aum, v0);
    const failed = [];
    if (p.sharpe < floor) failed.push('夏普低于门槛');
    if (!v0 && p.high > limit) failed.push('高参与成交额占比超限');
    const bounds = [];
    if (!v0) {
      bounds.push({...firstLimit(points, 'sharpe', floor, true), label:'夏普'});
      bounds.push({...firstLimit(points, 'high', limit, false), label:'高参与成交额占比'});
    }
    return {p, failed, bounds, verdict:v0 ? '证据不全' : failed.length ? '未通过初筛' : '通过初筛'};
  }
  return {header, parseCurve, estimate, firstLimit, assess};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = CapacityReview;
