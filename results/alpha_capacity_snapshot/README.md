> 本目录保留五策略历史版本，仅供回顾。期末项目使用[四策略 R1 月账](../r1_review/README.md)，两套容量与绩效分开计算。

# 组合扩资评审的来源与复核

[离线评审页](../../public/capacity.html) · [组合历史汇报](../../public/legacy-portfolio.html) · [穿石项目说明](../../README.md)

## 三个版本，三种证据范围

| 版本 | 来源和窗口 | 允许回答的问题 |
| --- | --- | --- |
| 原五策略，含小盘隔夜反转 | [ljf 的成本研究](https://github.com/XinghaoCui/ALPHA-STRATEGY/tree/1983b6f16a4ee0f36861da4595428aab268063ec/research/ljf/capacity_fiveleg)，2015-02 至 2025-12，131 个月 | 给定金额、成本、借券费与门槛，历史情景中哪一项先越界？ |
| V0，以 IBES6 替换小盘反转 | [主分支的简化冲击模型](https://github.com/XinghaoCui/ALPHA-STRATEGY/blob/0eca2216a209fb51b7858fb8d629dfd0e2d71478/results/ibes6_baseline_20261209/orth_ibes_capacity.py)，2015-02 至 2025-11，130 个月 | 在原账本上增加假设冲击后，夏普对资金规模有多敏感？没有同口径高参与成交额占比。 |
| V10，90% V0 加 10% 市场 | [组合说明](https://github.com/XinghaoCui/ALPHA-STRATEGY/blob/0eca2216a209fb51b7858fb8d629dfd0e2d71478/results/ibes6_baseline_20261209/PRESENTATION_MAP.md)，130 个月 | 可读历史业绩，可列待补数据。没有匹配的扩资测试，不能借用前两版的结论。 |

2026-12-14 核对主分支时，9 份派生结果与 12 月 11 日[固定的本地快照](../alpha_strategy_snapshot/source.json)逐字节一致。两次查询的提交编号不同。保留原汇报的来源记录，新核对的主分支和补充分支均写入 [source.json](source.json)。

## 从哪些数据得到结论

- [capacity_grid.csv](capacity_grid.csv) 有 120 行。4 种交易成本模型 × 7 档资金 × 4 种借券口径，另有 2 种对照成本 × 4 种借券口径。对照行的零资金表示与规模无关。
- [cost_grid.csv](cost_grid.csv) 有 30 行。成交成本和高参与成交额占比按成本模型与资金规模匹配，借券费另算。月均交易成本以权益为分母，单位成交成本以成交额为分母。
- [capacity_monthly.csv](capacity_monthly.csv) 含 B0、B2 两种借券设定的 60 条历史总收益序列。[p03_ledger_monthly.csv](p03_ledger_monthly.csv) 来自[原资本账本](https://github.com/XinghaoCui/ALPHA-STRATEGY/blob/1983b6f16a4ee0f36861da4595428aab268063ec/results/fiveleg_improvement_20261201/p03_pb/p03_ledger_monthly.csv)。按形成日逐行对齐，使用实现月的无风险收益。构建时复核基准逐月净收益及 60 条曲线的年化算术超额收益、夏普、总收益波动和月末回撤。B1、B3 仅有汇总表。
- [thresholds.csv](thresholds.csv) 提供对照值。穿石复核全部 16 组情景的夏普降至 1 和降至无交易成本时一半的规模，并在浏览器中针对用户填写的两项门槛重新计算。V0 另核对三种系数下的全部 18 个发布点，页面只显示常规档位。

## 计量方法

原五策略的[订单成本程序](https://github.com/XinghaoCui/ALPHA-STRATEGY/blob/1983b6f16a4ee0f36861da4595428aab268063ec/research/ljf/capacity_fiveleg/s2_capacity.py)在相同股票、相同执行时点合并净额，开盘与收盘分开。单笔股票订单的一侧费用率为半价差加上冲击系数乘日波动率再乘参与率平方根。参与率是订单金额除以可用成交额。高参与成交额占比用参与率超过 10% 的股票成交额除以所有股票成交额。交易和借券费用均为模型值。

网页的 1.0 夏普下限和 10% 高参与成交额占比上限是可调的示例政策。相等时达标。按对数资金插值，临界点取从小到大第一次越界的位置。这种插值用来快速询价，未生成新的订单。若团队曲线不单调，临界点也不代表之后所有规模都失效。超出已测范围拒绝外推。

3,000 万美元示例中，基准冲击下月均交易成本为权益的 18.1296 bp，固定单边 10 bp 时为 6.0398 bp。按同一固定权益折算，差额约为 3,000 万 × (18.1296 − 6.0398) / 10,000 ≈ 36,270 美元/月。这是两种预算的模型差异，不能当作产品为客户赚到或节省的金额。

V0 的冲击模型采用 20 日成交额中位数及目标权重变化，在原净收益上另扣随资金平方根增长的均摊冲击。上游遍历当期持仓，可能漏掉完全退出的股票，也未用成交前漂移后的持仓计算差额。所谓约 251 亿美元是系数 20 bp 下六因子调整后 alpha 归零的模型推算，既非总收益归零点，也非真实可成交容量。

## 带入团队数据

示例表头为 `aum_usd,sharpe,trade_cost_bp,high_participation_pct`。每行依次填正整数美元资金、相对现金年化夏普、每成交 1 美元成本（bp）、高参与成交额占比（0 至 100 的百分数）。单次载入 2 至 100 行同口径数据。示例曲线是教学用合成数据。

## 本地重建和检查

在仓库根目录执行以下命令。生成离线页只用 Python 标准库，浏览器评审逻辑测试使用 Node.js 自带测试器。

```sh
python3 tools/verify_submission.py
python3 -m unittest discover -s tests -p test_capacity.py
node --test tests/capacity.test.cjs
```

穿石的核对发生在已发布结果层，无法证明原始股票池、成交或借券数据准确。WQ40 的历史排名可能受后来入池股票影响，I/B/E/S 数据的可得时间也待核验。扩大使用前，应由有原始数据权限的团队冻结版本，在同一窗口从目标订单到成交成本完整重跑，再用独立的成交与借券报价校准。
