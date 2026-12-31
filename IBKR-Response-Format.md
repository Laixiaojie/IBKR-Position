# Flex 报表模板与字段映射

[返回首页](README.md) · [生成报表与轮询](IBKR-Flex-Generate-Report.md) · [净值与换汇](ARCHITECTURE.md#净值与换汇)

将 Flex Query 配置成**输出表头、以竖线 `|` 分隔的文本**。Worker 转发 `GetStatement` 的响应正文，由浏览器的 [parseStatement()](src/flexClient.js) 识别每一段并生成三个数组。以下是本项目的解析约定，示例数据均为虚构。

## 模板要选哪些列

| 数据段 | 识别该段必须同时出现的列 | 建议补充 |
| --- | --- | --- |
| 现金 `cashBalances` | `CurrencyPrimary`、`NetCashBalanceSLB` | `FXRateToBase` 以及各币种明细，便于折算和排除外币 |
| 持仓 `holdings` | `Symbol`、`Quantity`、`PositionValue` | 估值价、单位成本、总成本、FIFO 未实现盈亏 |
| 交易 `trades` | `Buy/Sell`、`Symbol`、`TradePrice` | 交易日期、时间、数量、佣金、款项和权重 |

必需列用来**识别表头**，不代表每行数据都完整。至少需要一个可识别的表头，缺少的段会得到空数组。若只导出交易，解析仍可成功，但看板无法据此还原资产。核算净值时，请同时导出现金和持仓，并确认本位币为美元、证券金额已按美元表示。

## 示例报表

```text
CurrencyPrimary|NetCashBalanceSLB|FXRateToBase
BASE_SUMMARY|200|
USD|100|1
HKD|800|0.125

Symbol|Quantity|MarkPrice|PositionValue|CostBasisPrice|CostBasisMoney|Weight|FifoPnlUnrealized
AAPL|10|200|2000|180|1800|0.4|200
MSFT|10|300|3000|280|2800|0.6|200

Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity|IBCommission|Proceeds|Weight
BUY|AAPL|2026-12-01;093015|2026-12-01|200|10|-1|-2000|0.4
SELL|MSFT|2026-12-01;140530|2026-12-01|300|-2|-1|600|0.12
```

应解析出 3 行现金、2 行持仓、2 笔交易。现金汇总 200 美元已经包含 100 美元和折合 100 美元的港币，不能重复相加。证券市值合计 5,000 美元，净值为 **5,200 美元**，排除 HKD 后为 **5,100 美元**。交易款项和佣金不会再加减一次。[查看盈亏与历史对照示例](ARCHITECTURE.md#用示例报表核算)。

## 字段映射

### 现金余额

| Flex 列名 | 浏览器字段 | 用途 |
| --- | --- | --- |
| `CurrencyPrimary` | `currencyPrimary` | 三位币种代码或本位币汇总标识 `BASE_SUMMARY` |
| `NetCashBalanceSLB` | `netCashBalanceSLB` | 明细为原币余额，汇总为本位币余额 |
| `FXRateToBase` | `fxRateToBase` | 原币换算为本位币的乘数，例如示例中的 `800 × 0.125` |
| `NetCashBalanceSLBSecurities` | `netCashBalanceSLBSecurities` | 证券部分的净现金，保留但不单独累加 |
| `NetCashBalanceSLBCommodities` | `netCashBalanceSLBCommodities` | 商品部分的净现金，保留但不单独累加 |

[cashBreakdown()](src/cashBalances.js) 按标识查找汇总行，位置不限。汇总行不生成卡片；USD 零余额仍显示，其他币种零余额不显示。相同币种只保留最后一条符合条件的明细，不会按账户求和。建议每个币种只输出一条合计，避免混用多账户或重复小计。

### 持仓

| Flex 列名 | 浏览器字段 | 用途 |
| --- | --- | --- |
| `Symbol` | `symbol` | 证券代码 |
| `Quantity` | `quantity` | 持仓数量 |
| `MarkPrice` | `markPrice` | 估值价，对应卡片的收盘价 |
| `PositionValue` | `positionValue` | 证券市值，参与净值、排序和占比计算 |
| `CostBasisPrice` | `costBasisPrice` | 单位成本 |
| `CostBasisMoney` | `costBasisMoney` | 总成本，用于计算收益率和估算盈亏 |
| `FifoPnlUnrealized` | `fifoPnlUnrealized` | FIFO 未实现盈亏，优先使用，零也有效 |
| `Weight` | `weight` | 证券市值合计非零时，按单项市值除以证券总市值重算有效行 |

卡片的占比分母还包含现金。例如 AAPL 的解析权重为 `2000 / 5000 = 40%`，卡片占比为 `2000 / 5200 ≈ 38.5%`。排除港币不改变卡片占比。

### 交易

| Flex 列名 | 浏览器字段 | 用途 |
| --- | --- | --- |
| `Buy/Sell` | `side` | 买卖方向，例如 `BUY`、`SELL` |
| `Symbol` | `symbol` | 证券代码 |
| `DateTime` | `dateTime` | 日期和时间，建议使用 `YYYY-MM-DD;HHmmss` |
| `TradeDate` | `tradeDate` | 交易日期，建议使用 `YYYY-MM-DD` 或 `YYYYMMDD` |
| `TradePrice` | `tradePrice` | 成交价格 |
| `Quantity` | `quantity` | 成交数量，保留正负号 |
| `IBCommission` | `ibCommission` | 佣金，保留正负号 |
| `Proceeds` | `proceeds` | 成交款项，保留正负号 |
| `Weight` | `weight` | 使用报表比例，不重算；`0.12` 显示为 `12.0%` |

[交易表](src/components/TradeRecords.vue) 按 `TradeDate` 和 `DateTime` 组成的字符串降序排列。时间取分号后的部分，例如 `2026-12-01;093015` 显示为 `09:30:15`。建议全表使用同一种日期格式。

## 解析边界

- 支持文件开头的 BOM、LF 或 CRLF 换行、空行和字段两端的空白。**列名区分大小写**，列和段都可以换序。额外列会被忽略，重复表头后的行追加到对应数组。
- 每行按 `|` 直接拆分，不处理引号包裹或转义。空字段也要保留分隔符，例如示例中 `BASE_SUMMARY` 行末尾的竖线。
- 缺失文本为空字符串。数字用 JavaScript `Number()` 转换，空值、非数字和非有限值为 `null`，零不会变成空值。不要给数字加千分位、货币符号或百分号。
- 未识别到任何表头、首个表头前有非空内容、数据行列数和当前表头不一致，都会抛出 `directFormat`。新表头被识别前，列数相同的未知行可能被当作上一段的数据，因此不要输出额外标题、页脚或无关段落。
- 解析器不核对账户、单位或各列之间的财务关系。缺失的 `PositionValue` 在求和时按零处理；导入后请对照报表检查现金汇总、持仓市值与截止日。

IBKR 字段参考：[现金与抵押品](https://www.ibkrguides.com/reportingreference/reportguide/cash-and-collateral-report.htm) · [已实现与未实现盈亏](https://www.ibkrguides.com/reportingreference/reportguide/realized_unrealizedperformancesummary_default.htm) · [交易](https://www.ibkrguides.com/reportingreference/reportguide/tradesfq.htm)。
