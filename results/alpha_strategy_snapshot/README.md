> 本目录保留五策略历史版本，仅供回顾。期末项目使用[四策略 R1 月账](../r1_review/README.md)，两套容量与绩效分开计算。

# ALPHA-STRATEGY 派生结果快照

来源：[XinghaoCui/ALPHA-STRATEGY](https://github.com/XinghaoCui/ALPHA-STRATEGY/tree/0eca2216a209fb51b7858fb8d629dfd0e2d71478/results/ibes6_baseline_20261209)。2026-12-11 取用的 9 份 CSV 已于 2026-12-14 与本地克隆的 `origin/main` 逐项比对，所有 Git 文件哈希一致。`source.json` 保留原始来源和本次核对的提交。

这里只保存上游公开的月度派生结果与汇总，不包含CRSP、Compustat或I/B/E/S原始数据。文件用于穿石组合汇报，不能据此认定已独立复现原始回测。

`tools/export_portfolio.py`按130个月窗口复算V0、V10、V20、V30以及基准净值，核对收益、超额夏普、波动和月末回撤。置信区间及容量诊断保留上游结果，不在网页重新估计。所有费用口径、数据时点和研究选择问题在汇报中披露。

更新时保留旧来源与口径，重新通过指标校验；不要用新数据覆盖旧实验后仍沿用原版本标记。

## 五个子策略的资金预算

2026-12-14 从同一主分支提交补入两份派生表。按形成日对齐 `a2_weights.csv` 的 `IV_ROLL` 和 `core_window_outer_weights.csv` 的 `iv36_prod / adaptive_outer`。只保留本次 130 个月对应的形成日。任一缺失、重复、权重为负、总和不为 1 或两表不相符均停止构建。

原五策略每半年用过去 36 个月波动率的倒数归一化配资。[H8 的替换规则](https://github.com/XinghaoCui/ALPHA-STRATEGY/blob/0eca2216a209fb51b7858fb8d629dfd0e2d71478/research_ibes_small_replacement_h8.py#L36-L65)把原 `small` 的预算完整转给 IBES6，其他四项不变。网页先据此还原 V0 的资金分配，再乘以五策略底仓占总资金的比例。逐项预算说明计划分配的资金比例，无法据此推断真实持仓、风险或各子策略的利润贡献。
