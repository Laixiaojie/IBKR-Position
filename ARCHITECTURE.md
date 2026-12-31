# 项目原理与数据流程

[返回首页](README.md) · [报表模板](IBKR-Response-Format.md) · [请求协议](IBKR-Flex-Generate-Report.md) · [代理部署](cloudflare/README.md)

## 数据从哪里来

浏览器负责组织查询、解析报表、计算和保存历史。Worker 只负责把受限的请求转发给 IBKR。汇率请求由浏览器直接发给 Frankfurter，和报表请求分开，不带账户凭据。

```mermaid
flowchart LR
    UI[Vue 页面] -->|手动查询或刷新| Sync[App.vue 的 sync]
    Sync -->|JSON POST| Worker[Cloudflare Worker]
    Worker -->|固定地址 GET| IBKR[IBKR Flex]
    IBKR -->|生成状态或报表文本| Worker
    Worker -->|原样转发成功响应| Client[flexClient.js]
    Client -->|现金、持仓、交易| Calc[浏览器计算与展示]
    Sync -->|只传币种参数| FX[Frankfurter]
    FX -->|各货币对的汇率和日期| Calc
    Calc -->|报表、报价和净值快照| Storage[(localStorage)]
    Storage -->|启动或切换模板时恢复| UI
    Calc --> UI
```

入口是 [main.js](src/main.js) 和 [App.vue](src/App.vue)。页面没有后台行情订阅或每日采集任务。**当前报表**提供持仓和交易明细；**历史快照**只保留计算走势需要的数字，不能还原某一天的完整报表。

## 从打开页面到刷新

| 操作 | 报表请求 | 页面与存储变化 |
| --- | --- | --- |
| 打开页面或切换 Query ID | 不请求 | `restoreReport()` 按模板恢复报表、报价、净值历史和现金排除项。无有效报表就显示空状态，缺凭据时打开连接弹窗。 |
| 保存连接或设置 | 不请求 | 首次连接保存凭据和报表日期，完整设置另存成本汇率、走势范围、配色、外观和语言；只有 Query ID 变化才切换缓存。 |
| 无报表时点击查询 | 按设置区间请求一次 | 同时请求三组汇率。成功后展示报表，记录一个截止日快照，本轮不补查历史。 |
| 已有报表时普通刷新 | 最新交易日重查，另外 7 天只补缺 | 更新报价；成功一天就保存一天。比当前报表早的结果只补历史，不覆盖当前持仓。 |
| 已有报表时指定新截止日再刷新 | 若该日不同于当前报表日且历史中无记录，先查指定区间 | 本轮保留指定区间的报表，再补查最近交易日，跳过刚查过的截止日。 |

只修改开始日期，或选择已有历史记录的截止日，不会触发自定义区间分支。`showReport()` 会把实际展示的报表日期写回设置。普通刷新取回的是**单日报表**，因此交易表也可能从原区间变成只显示一天。回查旧日期时，走势图仍按已保存的日期排序，末点可能晚于顶部报表日。

### 一份报表如何生成

1. [flexClient.js](src/flexClient.js) 的 `flexDateRange()` 按本地日历校验区间，转为 `YYYYMMDD`。结束日必须是今天之前的周一至周五，默认取最近的工作日。开始日可为周末，默认取上月同日，超出月末则取月末。首尾合计不超过 365 天。
2. `fetchFrontendStatement()` 通过 [worker.js](cloudflare/worker.js) 提交 `SendRequest`。收到成功状态和数字引用码后，用同一个引用码轮询 `GetStatement`，不重复提交生成请求。等待间隔和错误处理见[请求协议](IBKR-Flex-Generate-Report.md)。
3. 浏览器的 `parseStatement()` 按表头把竖线文本拆成 `cashBalances`、`holdings`、`trades`。`fromDate`、`toDate` 来自本次请求。格式不支持时报告解析失败，不把失败响应当作空账户。
4. `savePoint()` 合并并保存截止日快照；`showReport()` 只缓存选作当前展示的报表及报价。查询失败不会用失败结果覆盖原报表。写入浏览器失败会提示，当前内存里的数据仍可查看。

### 三种日期范围

| 范围 | 决定什么 | 不决定什么 |
| --- | --- | --- |
| 设置里的报表起止日 | 一次区间请求覆盖的明细，以及快照截止日 | 不会生成区间内每天的净值 |
| 刷新的最近 8 个交易日 | 从本地昨天向前找，跳过周末和代码列出的全天休市日 | 不随走势范围变化，不包含今天 |
| 走势显示天数（5 至 60，默认 60） | 从最近保存的快照中截取指定条数，然后过滤不可计算的点 | 不发请求，不为缺失日期补零，不限制今日盈亏的比较范围 |

[refreshHistory.js](src/refreshHistory.js) 从新到旧串行查询，每次 `fd = td`。普通刷新即使 8 天齐全也会请求最新交易日。其余日期有有效快照即跳过，包括零净值。单日失败会记录日期并继续；客户端收到 HTTP 401、403、429 或 IBKR 1012、1015 时停止本轮补查。已保存的成功结果保留。

休市表为静态数据，覆盖 2026 至 2028 年，另含 2025-12-25；提前收市日仍算交易日。维护时同步更新[补查测试](tests/refreshHistory.test.js)。手选日期只校验工作日和范围，不使用这份休市表。

## 净值与换汇

### 先按美元算净值

[cashBalances.js](src/cashBalances.js) 区分原币余额 `value` 与美元折算额 `baseValue`。[equityHistory.js](src/equityHistory.js) 使用同一套规则计算当前净值和历史走势。

1. 证券市值取所有持仓 `PositionValue` 之和。现金总额优先取 `BASE_SUMMARY`，位置不限，**不再叠加明细**。没有汇总时，只有全部明细都能折成美元才求和。
2. USD 按 1 折算。外币优先用原币余额乘报表的 `FXRateToBase`。若有汇总且只有一笔明细缺折算额，用汇总减去已知明细反推。
3. HKD 仍缺折算额时，[withHkdFallback()](src/exchangeRates.js) 仅在 USD/HKD 报价日等于报表截止日时，用 `港币余额 ÷ USD/HKD` 补到报表副本。原始报表不变，不把最新报价套到其他历史日期。
4. 原始净值为证券市值加现金总额。现金卡左下角开关只改变展示时的计算范围，不删除余额、不改写已存净值，也不改变卡片占比。

### 排除现金时如何处理历史

| 当日记录 | 排除 HKD 后 |
| --- | --- |
| 明确记录了港币的美元折算额 | 从当日净值扣除该笔金额。负余额也按原符号相减。 |
| 只有旧净值、只有现金汇总，或明细不含 HKD | 保留当日原净值。不拿今天的港币余额倒扣。 |
| 有 HKD 明细但折算额未知，或原净值不完整 | 若证券与保留的现金可确定，用它们重算；否则金额显示 `—`，走势跳过该日。 |

可同时排除多种现金。当前报表能提供截止日明细时，走势图可在内存中补齐该日再计算，不把排除后的数字写回历史。

### 再换算显示币种

手动同步时，[exchangeRates.js](src/exchangeRates.js) 并行查询三个货币对，各自保留 `rate` 和 `date`。例如 `fetchExchangeRate('HKD', 'CNY')` 返回每 1 港币对应的人民币金额及报价日期，失败返回 `null`。单个货币对失败不影响其他报价。

| 报价 | 用途 | 缺失时 |
| --- | --- | --- |
| USD/CNY | 美元净值、走势读数、持仓金额、美元现金和交易金额换成人民币 | 保持或恢复美元显示并提示 |
| USD/HKD | 美元模式下港币卡的参考价；也可按上述同日规则补齐港币美元价值 | 不显示该参考价，不做此项补算 |
| HKD/CNY | 人民币模式下，港币卡金额为港币原额乘直兑报价 | 保留港币原额，不用其他货币对推算 |

切换币种只读取已有报价。美元模式下港币卡显示港币原额，其他非美元现金保留原币。走势图的人民币读数使用当前 USD/CNY，并非逐日历史汇率。港币卡的直兑价和净值采用的报表日折算口径不同，两者可能有差异。

### 各项盈亏和占比

| 页面指标 | 计算规则 |
| --- | --- |
| 今日盈亏 | 当前报表净值减去此前最近一条可计算净值，两期使用相同的现金排除项。不是固定减昨天，包含出入金影响，无可比记录时显示 `—`。 |
| 汇率盈亏 | 人民币估算值 = 当前美元净值 ×（USD/CNY 报价 − 设置的成本汇率）。美元模式再除以该报价。 |
| 持仓盈亏 | 优先用 `FifoPnlUnrealized`，零也有效。缺失时用 `PositionValue − CostBasisMoney`；收益率为盈亏除以总成本绝对值，成本为零或缺失时不显示比例。 |
| 卡片占比 | 单项证券市值或现金美元折算额 ÷（全部证券市值 + 全部现金美元总额）。分母非正或金额未知时不绘制。与仅按证券计算的 `holdings[].weight` 不同。 |

### 用示例报表核算

[示例报表](IBKR-Response-Format.md#示例报表)中，证券市值为 2,000 + 3,000，现金为 100 美元和 800 港币。报表的港币折算乘数为 0.125，现金汇总为 200 美元。

- 原净值：`5,000 + 200 = 5,200 USD`。排除港币：`5,200 − 800 × 0.125 = 5,100 USD`。港币卡仍显示余额，占比仍为 `100 ÷ 5,200 ≈ 1.9%`。
- 假设上一条净值是 5,150 美元，其中港币折合 80 美元。排除港币后，今日盈亏为 `5,100 − (5,150 − 80) = 30 USD`。若上条只有净值没有明细，则为 `5,100 − 5,150 = −50 USD`。
- 假设 USD/CNY 为 7.2、HKD/CNY 为 0.89，排除港币后的净值显示 `¥36,720.00`，港币卡仍显示 `¥712.00`。这些是演算用的假设报价。

## 本地存储

以下是当前站点的 `localStorage` 键。`<id>` 为 `encodeURIComponent(queryId)`，隔离依据是 Query ID，不是 Token。切换模板不会删除原模板的数据。

| 键 | 内容 |
| --- | --- |
| `totalview.flexCredentials` | 当前 Token、Query ID、开始和结束日期。Token 以明文保存在浏览器中。 |
| `totalview.latestReport.v1.<id>` | 当前选中报表的日期、现金、持仓、交易和报价。不含 Token、引用码和原始报表文本。 |
| `totalview.equityHistory.v1.<id>` | 按截止日排序的最近 60 条快照。同日最后一条有效记录覆盖旧记录。 |
| `totalview.excludedCash.v1.<id>` | 已排除的现金币种代码列表。 |
| `costFxRate`、`totalview.trendDays` | 成本汇率（默认 7.25）和显示天数，全站共用。 |
| `totalview.overviewPalette` | 净值面板的固定配色或涨跌规则，跨查询模板共用；缺失或无效时默认红涨绿跌。 |
| `totalview.theme`、`totalview.language` | 主题模式（`light`、`dark` 或默认的 `system`）和语言。 |
| `totalview.holdingsLayout`、`totalview.allocationStyle` | 卡片布局和占比图样式。 |

单日快照示例，金额均为美元：

```json
{"date":"2026-12-01","value":5200,"securities":5000,"cashByCurrency":{"USD":100,"HKD":100}}
```

`cashByCurrency` 缺失或为 `null` 表示没有可用明细；其中某个币种的值为 `null` 则表示已知有该币种但折算额未知。[reportCache.js](src/reportCache.js) 校验报表结构并兼容旧报价字段。切换显示币种、隐藏和替换数字均不写入上述报表或快照。

## 维护时从哪里查

| 修改内容 | 主要入口 | 对应测试 |
| --- | --- | --- |
| 查询与解析 | [flexClient.js](src/flexClient.js)、[Worker](cloudflare/worker.js) | [客户端](tests/flexClient.test.js)、[代理](tests/cloudflareWorker.test.js) |
| 报表恢复、补查与缓存 | [App.vue](src/App.vue)、[refreshHistory.js](src/refreshHistory.js) | [首屏](tests/appReportState.test.js)、[补查](tests/refreshHistory.test.js)、[缓存](tests/reportCache.test.js) |
| 净值、换汇与走势 | [PortfolioSummary.vue](src/components/PortfolioSummary.vue)、[EquityTrend.vue](src/components/EquityTrend.vue)、[useCurrency.js](src/useCurrency.js) | [净值](tests/equityHistory.test.js)、[汇率](tests/exchangeRates.test.js)、[摘要](tests/portfolioSummary.test.js) |
| 持仓展示与现金开关 | [HoldingsGrid.vue](src/components/HoldingsGrid.vue)、[RollingAmount.vue](src/components/RollingAmount.vue) | [交互](tests/holdingsInteraction.test.js) |
