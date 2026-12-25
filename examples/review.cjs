// Run the same portfolio engine as the website, without a network or an API key.
'use strict';
const engine = require('../web/dist/r1-engine.js');
const data = require('../results/r1_review/review.json');
const rows = engine.fromReview(data);
const [month = '2020-03', weight = '5'] = process.argv.slice(2);
const pct = n => (n * 100).toFixed(2) + '%';
const score = n => n == null ? '—' : n.toFixed(2);
try {
  const x = engine.trial(rows, month, Number(weight));
  const result = (name, a, cost) => ({
    组合: name, 累计净收益: pct(a.ret), 年化波动: pct(a.vol), 月末最大回撤: pct(a.dd),
    超额夏普: score(a.sharpe), 双倍费用累计净收益: pct(cost.ret)
  });
  console.log(x.from + ' 至 ' + x.to + ' · ' + x.n + ' 个月 · 单边 10 bp 和 20 bp');
  console.table([result('V10',x.base,x.baseCost), result(x.w+'%',x.candidate,x.cost)]);
  const failed = x.checks.filter(pair => !pair[1]).map(pair => pair[0]);
  console.log(x.passed ? '通过初筛，仍需冻结复核。' : '保留 V10。未通过「' + failed.join('」「') + '」。');
} catch (error) {
  console.error(error.message);
  console.error('示例  node examples/review.cjs 2025-11 15');
  process.exitCode = 1;
}
