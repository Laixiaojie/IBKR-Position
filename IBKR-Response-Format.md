# IBKR 返回文本格式说明

本文依据本项目 `server.py` 中的解析逻辑整理，描述当前支持的 Flex 报表结构。示例中的账户数据均为虚构。字段集合、分隔符和日期格式需要与实际 Flex Query 模板配置对应。

## 1. 生成报表的响应

`SendRequest` 返回 XML。成功时，`Status` 为 `Success`，`ReferenceCode` 标识本次生成的报表。失败时，`Status` 为 `Fail`，`ErrorMessage` 提供失败原因。响应中的 `url` 按官方要求忽略。成功响应的关键字段示例如下。

```xml
<FlexStatementResponse>
  <Status>Success</Status>
  <ReferenceCode>123456789</ReferenceCode>
</FlexStatementResponse>
```

本项目通过正则表达式提取纯数字的 `ReferenceCode`，再将其作为 `GetStatement` 的 `q` 参数。当前代码通过是否取得该编号判断是否继续请求。[官方生成报表说明](https://www.interactivebrokers.com/docs/web-api/flex-web-service/using-flex-web-service/generate-the-report)

## 2. 本项目支持的报表文本

`GetStatement` 的响应体通过 `response.text` 读取。当前解析器支持以 `|` 分隔字段的多段文本，每段由一行表头及随后若干数据行组成。

- 一行表示一条记录，字段顺序对应当前段的表头。
- 表头用于识别现金余额、持仓和交易三个数据段。
- 空行会被忽略，行及字段两端的空白会被去除。
- 文本可使用 LF 或 CRLF 换行。
- 金额、价格和数量按 Python `float()` 转换，建议使用 `1234.56`、`-2` 等数字文本。

### 完整结构示例

```text
CurrencyPrimary|NetCashBalanceSLB|NetCashBalanceSLBSecurities|NetCashBalanceSLBCommodities
BASE_SUMMARY|1500|1500|0
USD|1500|1500|0

Symbol|Quantity|MarkPrice|PositionValue|CostBasisPrice|CostBasisMoney|Weight
AAPL|10|200|2000|180|1800|0.4
MSFT|10|300|3000|280|2800|0.6

Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity|IBCommission|Proceeds|Weight
BUY|AAPL|2026-12-01;093015|2026-12-01|200|10|-1|-2000|0.4
SELL|MSFT|2026-12-02;140530|2026-12-02|300|-2|-1|600|0.12
```

## 3. 现金余额字段

| 原始字段 | 后端 JSON 字段 | 内容 |
| --- | --- | --- |
| `CurrencyPrimary` | `currencyPrimary` | 币种或汇总标识，例如 `USD`、`BASE_SUMMARY` |
| `NetCashBalanceSLB` | `netCashBalanceSLB` | 净现金余额 |
| `NetCashBalanceSLBSecurities` | `netCashBalanceSLBSecurities` | 证券部分的净现金余额 |
| `NetCashBalanceSLBCommodities` | `netCashBalanceSLBCommodities` | 商品部分的净现金余额 |

前端现金卡片会过滤 `BASE_SUMMARY`，并仅展示余额绝对值至少为 `0.01` 的记录。目前资产总览将现金数组第一条记录的余额加到持仓总额中，所以本项目示例把汇总行放在首行。

## 4. 持仓字段

| 原始字段 | 后端 JSON 字段 | 内容 |
| --- | --- | --- |
| `Symbol` | `symbol` | 标的代码 |
| `Quantity` | `quantity` | 持仓数量 |
| `MarkPrice` | `markPrice` | 报表中的估值价格 |
| `PositionValue` | `positionValue` | 持仓价值 |
| `CostBasisPrice` | `costBasisPrice` | 单位成本 |
| `CostBasisMoney` | `costBasisMoney` | 持仓总成本 |
| `Weight` | `weight` | 持仓权重 |

只要数值型 `PositionValue` 的合计不为零，后端就会用每条持仓价值除以合计，重新计算数值型持仓的 `weight`。例如 `0.4` 在前端显示为 `40.0%`。

## 5. 交易字段

当前兼容以下两种表头。

```text
Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity
Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity|IBCommission|Proceeds|Weight
```

| 原始字段 | 后端 JSON 字段 | 内容 |
| --- | --- | --- |
| `Buy/Sell` | `side` | 买卖方向，例如 `BUY`、`SELL` |
| `Symbol` | `symbol` | 标的代码 |
| `DateTime` | `dateTime` | 交易日期时间字符串 |
| `TradeDate` | `tradeDate` | 交易日期字符串 |
| `TradePrice` | `tradePrice` | 成交价格 |
| `Quantity` | `quantity` | 成交数量，保留报表中的符号 |
| `IBCommission` | `ibCommission` | 佣金，保留报表中的符号 |
| `Proceeds` | `proceeds` | 成交款项，保留报表中的符号 |
| `Weight` | `weight` | 报表提供的权重，交易段保持原值 |

后端原样保留日期时间字符串。当前前端通过分号取出 `DateTime` 的时间部分，把六位 `HHmmss` 显示成 `HH:mm:ss`。例如 `2026-12-01;093015` 显示为 `09:30:15`。六字段表头缺少的佣金、款项和权重会在 JSON 中成为 `null`。

## 6. 前端收到的 JSON

本项目 `/api/flex-statement` 会将文本解析后返回如下结构，其中 `rawStatement` 是完整原始报表字符串。

```json
{
  "referenceCode": "123456789",
  "fromDate": "20261101",
  "toDate": "20261201",
  "cashBalances": [],
  "holdings": [],
  "trades": [],
  "rawStatement": "完整的原始报表文本"
}
```

三个数组的元素字段见上表。`fromDate` 和 `toDate` 来自后端请求所使用的日期范围，`referenceCode` 来自生成报表的响应。

## 7. 当前解析器的边界

- 段落表头按完整字符串匹配，字段名大小写、顺序和分隔符需要与上述表头一致。表头内额外空格也会影响段落识别。
- 解析器直接按 `|` 拆分，未实现引号包裹或分隔符转义。
- 多余列会被忽略，缺少列不会触发校验错误。缺失数值通常变为 `null`，空字符串和无法转换的文本会保持原值。
- 新表头出现前的行都归入当前段。未知段落、重复表头或多个账户的数据段可能被错误归类。
- 当前仅解析上述管道分隔文本。XML 报表、逗号分隔文本或 IBKR 的错误响应需要额外处理。当前实现可能将未识别的内容解析为空数组。

这些边界描述的是项目当前实现。接入实际报表时，应以收到的文本和 Flex Query 配置核对字段结构。
