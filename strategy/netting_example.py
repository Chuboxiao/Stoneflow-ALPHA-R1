"""合成数据教学示例。只演示一个调仓日，不生成 R1 的历史收益或容量估计。

四个子策略已把各自预算换算成目标股数，正数为多头，负数为空头。
假设按调仓价成交，每只股票有独立的成交股数上限，未成交部分当日取消。
损益从成交后算到下一期，忽略借券、融资、利息、滑点和公司行为。
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Stock:
    name: str
    targets: tuple[int, int, int, int]
    held: int
    limit: int
    price: int
    next_price: int


BOOK = (
    Stock("甲", (1200, -400,    0, 200),  200, 600, 100, 103),
    Stock("乙", (-700,  100, -300, 100), -300, 600,  50,  48),
    Stock("丙", ( 200, -200, -100, 100),  100, 100,  50,  60),
)


@dataclass(frozen=True)
class Trade:
    target: int
    order: int
    filled: int
    unfilled: int
    position: int
    turnover: int
    gross_pnl: int


def execute(stock: Stock) -> Trade:
    """先合并同一只股票的目标，再对账户的净订单施加成交上限。"""
    if stock.limit < 0:
        raise ValueError("成交上限不能为负")
    target = sum(stock.targets)
    order = target - stock.held
    filled = max(-stock.limit, min(order, stock.limit))
    position = stock.held + filled
    return Trade(target, order, filled, order - filled, position,
                 abs(filled) * stock.price, position * (stock.next_price - stock.price))


def settle(trades: list[Trade], bp: int) -> tuple[int, float, float]:
    """买入和卖出均按实际成交金额单边收费。返回毛损益、费用和净损益。"""
    gross = sum(t.gross_pnl for t in trades)
    fee = sum(t.turnover for t in trades) * bp / 10_000
    return gross, fee, gross - fee


def main():
    print("合成数据教学示例 · 单次调仓，不代表 R1 历史回测或容量估计")
    print("目标已按预算折算为股数。正数表示多头或买入，负数表示空头或卖出。")
    trades = [execute(stock) for stock in BOOK]
    for stock, trade in zip(BOOK, trades):
        print(f"{stock.name}  四个目标 {stock.targets} → 合计 {trade.target} 股，"
              f"原持仓 {stock.held} 股，订单 {trade.order} 股")
        print(f"    上限 {stock.limit} 股，成交 {trade.filled} 股，"
              f"未成交 {trade.unfilled} 股，调仓后 {trade.position} 股")
        print(f"    价格 {stock.price} → {stock.next_price} 美元，"
              f"成交额 {trade.turnover:,} 美元，持仓毛损益 {trade.gross_pnl:,} 美元")
    requested = sum(abs(t.order) * s.price for s, t in zip(BOOK, trades))
    traded = sum(t.turnover for t in trades)
    print(f"净订单金额 {requested:,} 美元，实际成交 {traded:,} 美元，"
          f"未成交 {requested - traded:,} 美元")
    for bp in (10, 20):
        gross, fee, net = settle(trades, bp)
        print(f"单边 {bp} bp  毛损益 {gross:,} 美元，交易费 {fee:,.2f} 美元，"
              f"净损益 {net:,.2f} 美元")
    print("假设未成交部分取消，成交后持有一期，仅扣交易费。")


if __name__ == "__main__":
    main()
