"""Reproduce the R1 portfolio from monthly inputs, offline with Python 3.9+.

The course package checks aggregate tables. The public edition uses the monthly snapshot.
Use --snapshot-only for the portfolio layer alone. No security-level orders are inferred.
"""
from argparse import ArgumentParser
import csv
from hashlib import sha256
from io import StringIO
import json
from math import fsum, isclose, isfinite, sqrt
from pathlib import Path
from statistics import mean, stdev
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
TABLES = ROOT / "results/r1_review"
REV = "60d87edb2b89da8dd29fafb392a6cb873addf0d4"
PACKAGE = "AlphaLab_R1_Code_20261217"
DIGEST = "10195375e0a56e093c4107b3fa9f31e19412b7f2bfb0b243f30bf2eaadc34a04"
RELEASE = "results/k6_repair_20261216/release/"
COMPONENTS = "results/r1_evidence_20261217/exhibits/components.csv"
# SHA-256 after normalizing CRLF to LF, so different Git settings are harmless.
HASHES = {
    RELEASE + "risk_history.csv": "66baa1adb0b859bb262ca28fde8ab40de9e0ef7ba10da0c3452498a8dcdc1072",
    RELEASE + "current_monthly.csv": "e17e92a77e5264f972e74d7b4263e773dad46cb331bec91894ea40f42bad98e0",
    RELEASE + "stress_monthly.csv": "461d9dc2f89eaf26840ba8d112f82f83fa0a284d5f9936a17940dddaccdfea0e",
    COMPONENTS: "414c288fa75359861e0f16155a0e503785db34af2cbc156e82c5031576a40509",
}
LEGS = ("core", "ibes", "issuance", "ipca")
HISTORY = ("ih", "ibes", "neissQ", "ipca")
COLUMNS = ("core_weight", "weight_ibes", "weight_neissQ", "weight_ipca")
COSTS = {10: ("fixed", "current"), 20: ("stress", "stress")}
WARMUP, WINDOW, STEP = 60, 36, 6


def months(start, count):
    y, m = map(int, start.split("-"))
    return [f"{i // 12:04d}-{i % 12 + 1:02d}"
            for i in range(y * 12 + m - 1, y * 12 + m - 1 + count)]


DATES = months("2015-02", 130)


def require(ok, label):
    if not ok:
        raise ValueError(label)


def compare(values, reference, label):
    require(len(values) == len(reference), f"{label} 长度不符")
    for i, (x, y) in enumerate(zip(values, reference)):
        if not (isfinite(x) and isfinite(y) and isclose(x, y, rel_tol=0, abs_tol=1e-12)):
            raise ValueError(f"{label} 第 {i + 1} 项不符，计算 {x}，参照 {y}")


def inverse_volatility(rows):
    """The k-th holding month uses only observations strictly before k."""
    weights = []
    for k in range(WARMUP, len(rows)):
        if (k - WARMUP) % STEP == 0:
            samples = rows[k - WINDOW:k]
            vol = [stdev(r[j] for r in samples) for j in range(4)]
            require(all(isfinite(v) and v > 0 for v in vol), "历史风险必须为正且有限")
            inv = [1 / v for v in vol]
            budget = tuple(v / fsum(inv) for v in inv)
        weights.append(budget)
    return weights


def mix(active, market, share=0.1):
    require(len(active) == len(market), "组合与市场长度不符")
    return [(1 - share) * a + share * b for a, b in zip(active, market)]


def performance(returns, cash):
    require(len(returns) == len(cash), "组合与现金长度不符")
    nav, drawdown, peak = [1.0], [0.0], 1.0
    for r in returns:
        require(isfinite(r) and r > -1, "收益数据无效")
        nav.append(nav[-1] * (1 + r))
        peak = max(peak, nav[-1])
        drawdown.append(nav[-1] / peak - 1)
    excess = [r - rf for r, rf in zip(returns, cash)]
    return dict(nav=nav, drawdown=drawdown, cagr=nav[-1] ** (12 / len(returns)) - 1,
                vol=stdev(returns) * sqrt(12), mdd=min(drawdown),
                sharpe=mean(excess) * sqrt(12) / stdev(excess))


def check_path(returns, cash, ref, name):
    result = performance(returns, cash)
    compare(returns, ref["returns"], name + " 收益")
    for field in ("nav", "drawdown"):
        compare(result[field], ref[field], name + " " + field)
    for field in ("cagr", "vol", "mdd", "sharpe"):
        compare([result[field]], [ref[field]], name + " " + field)
    return result


def parse_tables(read):
    def table(relative):
        raw = read(relative).replace(b"\r\n", b"\n")
        require(sha256(raw).hexdigest() == HASHES[relative], relative + " 与固定版本不符")
        return list(csv.DictReader(StringIO(raw.decode("utf-8-sig"))))
    return (table(RELEASE + "risk_history.csv"),
            {bp: table(RELEASE + file + "_monthly.csv")
             for bp, (_, file) in COSTS.items()}, table(COMPONENTS))


def read_tables(path):
    # Check the whole handoff before reading four known CSV members. No extraction.
    require(path.stat().st_size == 11586881 and sha256(path.read_bytes()).hexdigest() == DIGEST,
            "交接包与固定版本不一致，请使用未经改动的原始 ZIP")
    with ZipFile(path) as archive:
        return parse_tables(lambda relative: archive.read(f"{PACKAGE}/{relative}"))


def account_return(row):
    """ls_net already includes trading costs. Interest is credited once."""
    credits = ("ls_net", "cash_interest", "proceeds_interest",
               "short_margin_interest", "futures_margin_interest")
    debits = ("financing_cost", "violation_spread_cost", "borrow_fee",
              "unborrowable_cost", "futures_basis_roll_cost")
    return fsum(float(row[k]) for k in credits) - fsum(float(row[k]) for k in debits)


def risk_contribution(samples, weights):
    """Average the monthly shares w_i Cov(X_i, P) / Var(P) using only prior observations."""
    shares = []
    for i in range(0, len(weights), STEP):
        end = WARMUP + i
        rows = samples[end - WINDOW:end]
        portfolio = [fsum(v * w for v, w in zip(row, weights[i])) for row in rows]
        center = mean(portfolio)
        residuals = [v - center for v in portfolio]
        denom = fsum(v * v for v in residuals)
        require(denom > 0, "主动组合的预测方差必须为正")
        risk = tuple(w * fsum(x * y for x, y in zip(col, residuals)) / denom
                     for col, w in zip(zip(*rows), weights[i]))
        # The last allocation may span fewer than six realised months.
        shares.extend([risk] * min(STEP, len(weights) - i))
    return [mean(col) for col in zip(*shares)]


def rebuild(tables, weights, cash, market, forecast):
    history, ledgers, parts = tables
    require([r["month"] for r in history] == months("2010-02", WARMUP + len(DATES)),
            "风险史月份不连续")
    samples = [tuple(float(r[k]) for k in HISTORY) for r in history]
    require(all(isfinite(x) and x > -1 for row in samples for x in row), "风险史损益无效")
    calculated = inverse_volatility(samples)
    require(len(calculated) == len(weights) == len(DATES), "权重数量不符")
    for date, new, ref in zip(DATES, calculated, weights):
        compare(new, ref, date + " 主动预算")
    compare(risk_contribution(samples, calculated), forecast, "预测方差贡献")
    require(len(parts) == 4 * len(DATES), "损益分项行数不符")
    active = {}
    for bp, (mode, _) in COSTS.items():
        ledger = ledgers[bp]
        require([r["month"] for r in ledger] == DATES, f"{bp} bp 月账月份不符")
        require([r["formation_date"][:7] for r in ledger] == months("2015-01", len(DATES)),
                "决策月必须早于收益实现月一个月")
        for i, r in enumerate(ledger):
            require(r["mode"] == mode and r["spec"] == "four_iv_k6_r1", "版本或费率不符")
            compare([float(r[k]) for k in COLUMNS], calculated[i], DATES[i] + " 账面预算")
            compare([float(r["rf"]), float(r["mkt"]), float(r["trade_cost"])],
                    [cash[i], market[i], 2 * float(r["turnover"]) * bp / 10000],
                    DATES[i] + " 现金、市场或交易费")
        active[bp] = [account_return(r) for r in ledger]
        for account, series in (("v0", active[bp]), ("v10", mix(active[bp], market))):
            label = f"{account} {bp} bp"
            compare(series, [float(r[account]) for r in ledger], label + " 月账")
            section = [r for r in parts if r["mode"] == mode and r["portfolio"] == account]
            require([r["month"] for r in section] == DATES, label + " 分项月份不符")
            # Alternative check using signed P&L contributions, including trading fees.
            keys = ("rf", "long_gross", "short_gross", "hedge", "market",
                    "trade", "borrow", "roll", "funding")
            flows = [fsum(float(r[k]) for k in keys) for r in section]
            compare(flows, series, label + " 分项损益")
    return active


def run(data, exhibit, tables=None):
    require(data["meta"]["commit"] == REV and data["meta"]["baseline"] == "four_iv_k6_r1",
            "R1 月账版本不符")
    require(data["dates"] == ["2015-01"] + DATES, "月账日期不符")
    require([r["month"] for r in data["weights"]] == DATES, "权重日期不符")
    weights = [tuple(r[k] for k in LEGS) for r in data["weights"]]
    require(all(min(row) > 0 for row in weights), "权重应为正")
    compare([fsum(row) for row in weights], [1.0] * len(DATES), "预算合计")
    for i, row in enumerate(weights):
        if i % STEP:
            compare(row, weights[i - 1], DATES[i] + " 非重配月")
    compare([mean(col) for col in zip(*weights)], exhibit["budget"]["active"], "平均预算")
    require(len(weights[::STEP]) == exhibit["budget"]["rebalances"], "配置次数不符")

    benchmarks = data["benchmarks"]
    market, cash = (benchmarks[key]["returns"] for key in ("market", "cash"))
    require(len(cash) == len(market) == len(DATES), "基准长度不符")
    check_path(mix(cash, market), cash, benchmarks["passive"], "被动对照")
    rebuilt = rebuild(tables, weights, cash, market, exhibit["budget"]["forecast"]) if tables is not None else {}
    lookup = {(p["account"], p["bp"], p["drop"], p["policy"]): p for p in data["plans"]}
    require(len(lookup) == len(data["plans"]) == 36, "月账路径重复或缺失")
    cases = [(None, "full")] + [(k, rule) for k in LEGS for rule in ("cash", "iv")]
    summary = {}
    for bp in COSTS:
        for missing, policy in cases:
            v0 = lookup["V0", bp, missing, policy]
            active = rebuilt[bp] if rebuilt and missing is None else v0["returns"]
            for account, series in (("V0", active), ("V10", mix(active, market))):
                key = (account, bp, missing, policy)
                stats = check_path(series, cash, lookup[key], str(key))
                if missing is None:
                    summary[account, bp] = stats
                    if account == "V10" and bp == 10:
                        direct = [0.1 * (m - rf) for m, rf in zip(market, cash)]
                        excess = [v - rf for v, rf in zip(series, cash)]
                        # cov(direct, excess) / var(excess), same sample for both.
                        mx, my = mean(direct), mean(excess)
                        cov = fsum((x - mx) * (y - my) for x, y in zip(direct, excess))
                        ratio = cov / fsum((y - my) ** 2 for y in excess)
                        compare([ratio], [data["risk"]["V10"]["market"]], "大盘风险贡献")
    return summary


def main(argv=None):
    parser = ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--source-dir", type=Path, help="固定版本的 R1 源码根目录")
    inputs.add_argument("--source-zip", type=Path, help="原始 R1 交接包，放在仓库外")
    inputs.add_argument("--snapshot-only", action="store_true", help="仅从已扣费 V0 快照复算组合")
    args = parser.parse_args(argv)
    try:
        data = json.loads((TABLES / "review.json").read_bytes())
        scope = data["meta"]["inputs"]
        require(scope in ("snapshot", "tables"), "缺少有效的复算范围标记")
        tables = None
        if args.source_zip is not None:
            tables = read_tables(args.source_zip)
        elif args.source_dir is not None or (scope == "tables" and not args.snapshot_only):
            source = args.source_dir or ROOT / "strategy/r1_source"
            tables = parse_tables(lambda relative: (source / relative).read_bytes())
        exhibits = json.loads((TABLES / "exhibits.json").read_bytes())
        summary = run(data, exhibits, tables)
    except (OSError, ValueError, KeyError, TypeError, BadZipFile, ArithmeticError) as err:
        parser.exit(1, f"复算未通过 · {err}\n")
    if tables is None:
        print("已保存月账 · 以已扣费 V0 和已有预算为输入，未重新估计四策略权重。")
    else:
        print("策略汇总表 · 520 个主动权重、520 个主组合月收益及损益分项对账通过。")
        print("V0 预测方差贡献（核心动量、预期修正、净发行、模型）",
              " / ".join(f"{v:.2%}" for v in exhibits["budget"]["forecast"]))
    print("2015-02 至 2025-11 · 两档成本，36 条路径和被动对照校验通过。")
    print("账户  费率    期末净值    复合年化    年化波动    最大回撤    超额夏普")
    for (account, bp), s in summary.items():
        print(f"{account:<4} {bp} bp   {s['nav'][-1]:.6f}    {s['cagr']:.4%}    "
              f"{s['vol']:.4%}   {s['mdd']:.4%}     {s['sharpe']:.4f}")
    print("范围为月度组合计算。未重训选股模型、重放逐股成交或复算容量。")


if __name__ == "__main__":
    main()
