# Totalview

IBKR 持仓面板使用 Vue 单文件组件和 Vite，Flask 提供报表和汇率接口。

## 云端每日采集

新增独立的 [Cloudflare Worker 部署方案](cloudflare/README.md)：每天北京时间 22:00 查询上一美股交易日，D1 保存一份最新完整报表及最近 60 个交易日期的净值，同日覆盖。使用 Cloudflare Secrets 配置凭据，代码不包含真实 Token。该采集器需要单独部署，尚未与页面的本地历史展示连接。

## 本地开发

在项目根目录安装依赖：

```powershell
python -m pip install -r requirements.txt
npm ci
```

在两个终端分别运行 `python server.py` 和 `npm run dev`。打开 Vite 输出的本地地址，`/api` 请求会转发到 `127.0.0.1:8000`。

## 使用构建后的页面

运行 `npm run build`，再运行 `python server.py`。通过 [本地 Flask 服务](http://127.0.0.1:8000/) 访问构建后的页面。

浏览器缺少 Flex Token 或 Query ID 时会在模糊的主页上显示登录弹框。点击右上角“先看看 / Explore demo”可进入示例主页，点击头像可再次打开弹框。点击“保存”会将 Token、Query ID 和成本汇率写入当前站点的本地存储，不发起查询。保存 Token 后，总资产卡片右上角显示刷新按钮，点击才同步报表；再次打开页面也不会自动查询。头像弹框可查看或修改已保存的凭据及成本汇率。

未成功手动查询时（包括已保存凭据后重新打开页面），默认展示示例组合：6 只股票、USD 现金及 6 笔交易。总资产卡片会注明“示例组合 / Demo portfolio”；这些价格、日期与交易仅用于界面演示，不代表实时行情或真实账户。成功查询后替换为 IBKR 报表，查询失败保留当前内容。

顶部 `EN / 中` 按钮切换页面中英文，账户弹框内也可切换；语言偏好保存在本地，不改变价格币种或进行货币换算。眼睛按钮可隐藏或恢复各区域的数值。浅色主题及像素头像的设计规范见 [DESIGN.md](DESIGN.md)。

顶部太阳 / 月亮按钮切换深浅模式，默认浅色；选择保存在 `totalview.theme`，重新打开页面仍会保留。深色主题覆盖总资产、持仓、USD 金卡、交易记录与账户弹框。

资产卡片顶部眼睛旁的 `$ / ¥` 图标按钮（图标表示当前币种，点击来回切换）控制金额展示币种。切换币种直接使用页面已有汇率，不发起网络请求。仅通过刷新按钮成功查询报表后，请求 `/api/exchange-rate?base=USD&symbols=CNY` 更新汇率；页面不显示汇率日期；该汇率不表示逐笔实时外汇报价。净资产、未实现盈亏金额、USD 现金、交易价格、佣金和成交款统一乘以该汇率；切回 USD 显示原始金额，不修改报表数据。股数、持仓占比和收益率不变，汇兑盈亏先按人民币计算；选择 USD 时除以当前 USD/CNY 汇率，选择 CNY 时显示原值，单位同步切换。汇率获取失败时不切换到 CNY，并显示错误。示例组合使用预置演示汇率 7.2，不代表最新报价。当前功能基于持仓与交易金额均为 USD 的项目约定，不适用于未经币种归一化的多币种原始报表。

## rawStatement 格式与表头含义

`POST /api/flex-statement` 返回的 `rawStatement` 是 IBKR 报表原文字符串。以下说明对应本项目使用的竖线分隔文本配置，不代表所有 Flex Query 的固定输出格式。

- 一行是一条记录，字段以 `|` 分隔；JSON 中的 `\n` 在解析后是实际换行。
- 现金、持仓、交易三个分段各有自己的表头，后续数据行按该表头的列顺序对应，直到出现下一段表头。
- 某段只有表头、没有数据行，表示该段没有记录，例如没有交易时 `trades` 为 `[]`。
- 后端按字段名称识别分段，允许增加列、调整列顺序；未映射的新增列仍保留在 `rawStatement` 中。
- 日期、时间格式由 Flex Query 配置决定。当前日期示例采用 `yyyyMMdd`；`DateTime` 的时间分隔符应以报表原文为准。

### 现金余额 → cashBalances

```text
CurrencyPrimary|NetCashBalanceSLB|NetCashBalanceSLBSecurities|NetCashBalanceSLBCommodities
```

| 原始表头 | JSON 字段 | 含义 |
| --- | --- | --- |
| `CurrencyPrimary` | `currencyPrimary` | 币种或汇总标识，例如 `USD`、`HKD`；`BASE_SUMMARY` 表示按账户基础货币折算的汇总行。 |
| `NetCashBalanceSLB` | `netCashBalanceSLB` | 该行币种对应的净现金余额，使用 IBKR 此字段的报表口径，不等于可用购买力。 |
| `NetCashBalanceSLBSecurities` | `netCashBalanceSLBSecurities` | 上述净现金余额中，证券账户分部的金额。 |
| `NetCashBalanceSLBCommodities` | `netCashBalanceSLBCommodities` | 上述净现金余额中，商品账户分部的金额。 |

`BASE_SUMMARY` 已经汇总各币种，不应再与 USD、HKD 等明细直接相加，否则会重复计算。各币种明细也不能未经汇率换算直接相加；基础货币不一定是 USD。现金报表的账户分部说明见 [IBKR Cash & Collateral Report](https://www.ibkrguides.com/reportingreference/reportguide/cash-and-collateral-report.htm)。

### 未平仓持仓 → holdings

```text
Symbol|Quantity|MarkPrice|PositionValue|CostBasisPrice|CostBasisMoney|Weight|FifoPnlUnrealized
```

| 原始表头 | JSON 字段 | 含义 |
| --- | --- | --- |
| `Symbol` | `symbol` | 股票或其他金融产品的代码。 |
| `Quantity` | `quantity` | 当前持仓数量，可以包含小数；股票通常以股为单位，其他产品单位取决于合约。 |
| `MarkPrice` | `markPrice` | 报表用于持仓估值的标记价格，不代表实时行情。 |
| `PositionValue` | `positionValue` | 持仓市值。普通股票通常约等于数量乘以标记价格；其他产品可能涉及合约乘数。 |
| `CostBasisPrice` | `costBasisPrice` | 单位持仓的成本基础价格，使用 IBKR 报表口径。 |
| `CostBasisMoney` | `costBasisMoney` | 当前持仓的总成本基础金额。 |
| `Weight` | `weight` | 原文的权重字段。项目不直接采用该值展示占比，计算方式见下文。 |
| `FifoPnlUnrealized` | `fifoPnlUnrealized` | 按 FIFO（先进先出）成本口径计算的未实现盈亏；正数为浮盈，负数为浮亏，零是有效值。 |

卡片优先显示 `fifoPnlUnrealized`；缺失或无效时，回退到 `positionValue - costBasisMoney`。IBKR 的成本、佣金处理和报表精度可能使原始盈亏与前端简单相减略有差别。FIFO 与佣金处理说明见 [IBKR Realized & Unrealized Performance Summary](https://www.ibkrguides.com/reportingreference/reportguide/realized_unrealizedperformancesummary_default.htm)。

股票卡片左下角固定显示两行：最下方是带正负号的未实现盈亏金额，上方是未实现盈亏百分比。当前接口没有返回盈亏百分比字段，因此由前端计算：

```text
未实现盈亏金额 = fifoPnlUnrealized
  缺失时回退为 PositionValue - CostBasisMoney
未实现盈亏百分比 = 未实现盈亏金额 / abs(CostBasisMoney) × 100%
```

对成本为正的多头持仓，分母就是总成本；取绝对值可以避免负成本持仓的盈亏方向反转。例如成本 500、未实现盈亏 -125，对应 -25.0%。这是当前持仓相对成本的未实现收益率，不是日涨跌幅或年化收益率。成本缺失、无效或为零时百分比显示“—”；盈亏金额及其回退计算所需数据均不可用时，金额也显示“—”。USD 卡片只显示现金余额，不计算股票盈亏。右侧数字仍然是持仓占比，与盈亏百分比含义不同；标签跟随背景分隔线，位于线上方；右侧刻度在对应高度断开留空，百分比嵌入空位，与上下刻度的右端对齐，统一距卡片右边缘 7px，不避让左下角盈亏数字，仅在卡片顶部限制位置以避免裁切。

当前占比有两个计算层级：

- 后端 `holdings[].weight`：单项持仓市值 ÷ 全部持仓市值。
- 前端 Position 卡片：单项持仓市值（或 USD 现金）÷（全部持仓市值 + USD 现金），所以 USD 卡片也有占比。

前端计算使用小数比例，例如 `0.25` 显示为 `25.0%`，不是直接显示原始 `Weight`。当前持仓表头未包含币种和汇率字段，页面按 USD 展示持仓金额；若扩展到不同币种的资产，应补充币种和汇率信息后统一折算。

### 交易记录 → trades

```text
Buy/Sell|Symbol|DateTime|TradeDate|TradePrice|Quantity|IBCommission|Proceeds|Weight
```

| 原始表头 | JSON 字段 | 含义 |
| --- | --- | --- |
| `Buy/Sell` | `side` | 交易方向，通常为 `BUY`（买入）或 `SELL`（卖出）。 |
| `Symbol` | `symbol` | 本次交易的产品代码。 |
| `DateTime` | `dateTime` | 交易日期与时间；具体格式、时区以报表配置为准。 |
| `TradeDate` | `tradeDate` | 成交日期，不是结算日期。 |
| `TradePrice` | `tradePrice` | 本次交易的成交价格。 |
| `Quantity` | `quantity` | 本次成交数量，与持仓段的当前持仓数量不同；保留报表原始正负号。 |
| `IBCommission` | `ibCommission` | 本次交易的 IBKR 佣金金额，保留原始正负号；不能据此认定其币种一定为 USD。 |
| `Proceeds` | `proceeds` | 交易成交款，买入通常为负数、卖出为正数；不是交易利润，也不是扣除所有费用后的净现金变动。 |
| `Weight` | `weight` | 原文附带的权重值，项目仅解析保留，未用于计算交易收益或持仓占比；具体口径需核对查询配置。 |

交易字段说明参考 [IBKR Trades — Flex Statement](https://www.ibkrguides.com/reportingreference/reportguide/tradesfq.htm)。如果需要准确区分交易币种与佣金币种，可在查询中补充对应的币种字段。

### 接口外层字段

| 字段 | 含义 |
| --- | --- |
| `rawStatement` | 未解析的报表原文，包含各段表头和数据行。 |
| `cashBalances` | 从现金段解析出的结构化数组。 |
| `holdings` | 从持仓段解析出的结构化数组。 |
| `trades` | 从交易段解析出的结构化数组。 |
| `referenceCode` | SendRequest 返回的报表引用码，用于获取本次报表，不是 Query ID。 |
| `fromDate` / `toDate` | 本次请求的报表起止日期，格式为 `yyyyMMdd`。 |

## Vite 转发、前端解析模式

Token 弹框中的“前端解析 · Vite 代理”按钮切换并保存请求模式（`totalview.requestMode`），下次手动刷新生效。旧的直连选项自动迁移为此模式。关闭时仍由 Flask `/api/flex-statement` 查询并解析。

开启后运行 `npm run dev` 并通过 Vite 页面访问，修改代理配置后需要重启 Vite：

- 浏览器请求同源 `/ibkr-flex/SendRequest` 和 `/ibkr-flex/GetStatement`。
- Vite 将请求转发到固定 IBKR Flex Web Service 地址，原样返回响应文本。
- `src/flexClient.js` 在浏览器解析项目使用的 `|` 分隔报表（现金、持仓、交易）；XML/CSV 模板暂不支持。
- 报表生成中（1004/1019）有限次重试，错误不覆盖现有报表。刷新汇率走 `/fx-rates/latest`，由 Vite 转发到 Frankfurter；切换币种不请求接口。

此模式不需要启动 Flask。Vite 转发发生在服务端，浏览器无需跨域访问 IBKR。`npm run preview` 也配置了同样的代理，便于本地验证。`npm run build` 生成的静态文件不包含代理服务；正式部署需配置同样路径的服务端反向代理，或关闭此模式使用 Flask。代理目标固定，不采用 IBKR 响应中的 URL。

### Vite 连接 IBKR 超时

若 Vite 报 `ETIMEDOUT`，而浏览器通过系统代理可以访问 IBKR，需让 Node 的转发请求也使用代理。在本机 `.env.local` 中设置 `FLEX_HTTPS_PROXY=http://127.0.0.1:10808`（替换成实际 HTTP 代理地址），然后重启 Vite。此配置同时用于 IBKR 和汇率上游，不影响本地 Flask `/api` 转发；不关闭 TLS 证书验证。该变量不以 `VITE_` 开头，不注入前端，`.env.local` 已忽略提交。无需出站代理的环境可删除此配置。Vite 错误日志中的 Token 查询参数会被遮蔽。

### 报表日期范围

Token 弹框可选择“开始日期—结束日期”，两个日期随凭据保存在本地，保存不触发查询。开始日期不能晚于结束日期，结束日期仅限周一至周五且早于本地今天，默认取今天之前最近的工作日；日历中周六、周日置灰不可选，前后端查询也会校验。单次区间包含首尾日期最多 365 天。旧配置仅保存截止日期时，开始日期默认补为上个月同日（月底不足取月末）；保存后两个日期固定，不随当天自动变化。下次手动刷新时，Vite 前端解析和 Flask 后端模式都将所选区间传给 `SendRequest` 的 `fd`、`td`。报表成功后顶部显示结束日期。

### 净值历史

每次成功获取报表后，以返回的 `toDate` 记录当日净值（持仓市值之和 + 基准币现金汇总，不重复累加各币种现金）。同一日期再次查询会覆盖旧值；按日期排序，最多保留最新 60 个有记录的日期。一次查询只记录截止日净值，不会从查询区间补出每天的历史值，失败的查询不写入记录。

历史以美元口径存入当前浏览器的 `localStorage`，键为 `totalview.equityHistory.v1.<Query ID>`，不同 Query ID 分开保存，不保存 Token。清除浏览器站点数据会删除历史，不会跨设备同步。走势图使用轻量 SVG，支持触碰、悬停和左右方向键；人民币显示按当前已获取的汇率换算，并非历史汇率回溯。数字隐藏同步遮蔽图表日期与金额。示例模式展示独立的 60 天模拟走势，不写入真实历史。
