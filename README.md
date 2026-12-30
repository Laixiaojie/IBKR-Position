# Totalview

IBKR 持仓面板使用 Vue 单文件组件和 Vite。前端通过 Cloudflare Worker 查询 IBKR 报表，直接向 Frankfurter 查询汇率，在浏览器中解析报表并保存历史。

## Cloudflare 转发

部署说明见 [cloudflare/README.md](cloudflare/README.md)。前端通过 `https://ibkr-position.rain-streetjj.workers.dev` 请求固定的 IBKR 接口。Worker 不保存 Token、报表或净值，不使用 D1，也没有定时任务。浏览器保存最近 60 个有记录日期的净值。

## 本地开发

```powershell
npm ci
npm run dev
```

打开 Vite 输出的本地地址。开发和正式页面都使用 Cloudflare Worker 转发 IBKR 请求。默认允许本机 `localhost` / `127.0.0.1` 的 5173 和 4173 端口。

## 使用构建后的页面

运行 `npm run build`，将 `dist` 部署到静态托管，或运行 `npm run preview` 本地预览。GitHub Pages 工作流会自动构建发布。更换 Worker 地址时，在构建环境设置公开地址 `VITE_FLEX_PROXY_URL=https://你的Worker域名`；更换前端域名时同步更新 Worker 的 `ALLOWED_ORIGINS`。不要将 Token 或 Query ID 放入 Vite 环境变量。

运行 `node --test` 执行前端和 Worker 的回归测试。

浏览器缺少 Flex Token 或 Query ID 时显示登录弹框。点击右上角关闭图标可回到主页，点击头像可再次打开弹框。点击“保存”会将 Token、Query ID 和成本汇率写入当前站点的本地存储，不发起查询。没有报表时，点击主页“查询报表”获取真实数据；有报表时使用总资产卡片右上角的刷新按钮。再次打开页面不会自动查询。头像弹框可查看或修改已保存的凭据及成本汇率。

每次成功查询后，浏览器按 Query ID 保存最新真实报表和本次获取的汇率。刷新或重新打开页面时，恢复当前 Query ID 的缓存报表、汇率和净值走势，不自动请求网络。缓存显示的是上次查询的数据，顶部日期仍为该报表的截止日；需要最新数据时点击刷新按钮。

首次“查询报表”按设置的日期范围请求。点击刷新时，从本地昨天起向前检查最近 8 个美股交易日，跳过周末和纽交所全天休市日（2026 至 2028 年，见 `src/refreshHistory.js`，后续需更新）。按 Query ID 跳过已有净值的日期，从新到旧串行补查缺失的单日报表，每成功一天立即保存净值。较早的补查结果不覆盖当前较新的持仓。失败日期可在下次刷新时重试。8 天齐全时无需重复请求报表，汇率仍更新一次。若在设置里另选了尚无记录的截止日期，则先查询并展示该区间，再补齐近期净值。

当前 Query ID 没有有效缓存时，不显示资产、持仓、交易或净值走势，仅保留“暂无报表数据”提示与查询/连接账户入口。页面不使用模拟数据或预设演示汇率。查询失败不会覆盖已有真实报表；没有历史报表时保持空状态。修改 Query ID 后只恢复该 Query ID 的缓存，没有缓存则清空展示，避免混用不同查询的数据。

报表缓存键为 `totalview.latestReport.v1.<Query ID>`，仅保存展示需要的现金、持仓、交易、日期及汇率，不重复存储 Token 和原始报表文本。旧版本只保存净值历史，无法从净值数字恢复完整持仓；升级后需成功查询一次才能建立报表缓存。清除站点数据会删除缓存。

顶部 `EN / 中` 按钮切换页面中英文，账户弹框内也可切换；语言偏好保存在本地，不改变价格币种或进行货币换算。眼睛按钮可隐藏或恢复各区域的数值。浅色主题及像素头像的设计规范见 [DESIGN.md](DESIGN.md)。

顶部太阳 / 月亮按钮切换深浅模式，默认浅色；选择保存在 `totalview.theme`，重新打开页面仍会保留。深色主题覆盖总资产、持仓、USD 金卡、交易记录与账户弹框。

### 汇率和显示币种

手动查询或刷新时，浏览器并行向 Frankfurter 请求 USD/CNY、USD/HKD、HKD/CNY，分别缓存报价和日期。调用 `src/exchangeRates.js` 的 `await fetchExchangeRate('HKD', 'CNY')` 即可查询 1 港币对应的人民币金额，返回 `{ rate, date }` 或 `null`。请求只传 `base` 和 `symbols` 两个币种参数，不带 IBKR 凭据。报价为参考汇率，不是实时成交价。

资产卡片的 `$ / ¥` 按钮切换显示币种，不请求网络。切到 CNY 时，净资产、未实现盈亏、USD 现金、交易价格、佣金和成交款统一乘以 USD/CNY；切回 USD 显示原始金额，不修改报表数据。股数、持仓占比和收益率不变。汇率盈亏先按人民币计算，选择 USD 时除以 USD/CNY。USD/CNY 获取失败时保留美元显示并提示。持仓与交易金额仍约定为美元。

HKD 现金卡保留港币原额，在美元模式显示 USD/HKD，在人民币模式直接显示 HKD/CNY。对应报价不可用时不显示该参考价。折算美元时优先使用报表的 `FXRateToBase`，其次使用可由 `BASE_SUMMARY` 唯一反推的金额；仍缺少折算值时，仅在 USD/HKD 报价日期与报表截止日相同时使用 `港币余额 ÷ USD/HKD`，不套用到其他日期。

## rawStatement 格式与表头含义

前端 `fetchFrontendStatement()` 返回的 `rawStatement` 是 Worker 原样转发的 IBKR 报表文本。旧版 `POST /api/flex-statement` 的同名字段含义相同。以下说明对应本项目使用的竖线分隔文本配置，不代表所有 Flex Query 的固定输出格式。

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
| `FXRateToBase` | `fxRateToBase` | 可选，报表当日从该币种换算到基础货币的乘数。 |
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

## Cloudflare 转发、前端解析

- 浏览器以 JSON POST 请求 Worker 的 `/ibkr-flex/SendRequest` 和 `/ibkr-flex/GetStatement`，Token 只在正文中传递，不拼入浏览器请求 URL。
- Worker 校验来源、接口和参数后，将参数转换为 IBKR 要求的 GET 查询，原样返回文本，不解析或保存。
- `src/flexClient.js` 在浏览器读取 `ReferenceCode`，继续调用 `GetStatement`，生成中（1004/1019）有限次重试，再解析项目使用的 `|` 分隔文本；XML/CSV 报表模板暂不支持。
- 仅手动刷新会查询报表并更新汇率。保存账户信息、切换币种和再次打开页面均不自动查询。
- 请求模式开关已移除，旧 `totalview.requestMode` 设置不再生效。已有凭据和本地净值历史保留。

### 报表日期范围

开始、结束日期使用同一个 `DateRangePicker.vue`，两侧输入外观一致，点击后在下方展开共用日历。支持切换月份、输入年份、方向键选日和 Escape 收起；切换年月不会因临时失焦关闭。触摸打开和选日不强制移动焦点，日历不监听焦点离开来关闭，避免 iOS 原生控件和弹框焦点切换中断点击；外部点击、选日、收起按钮及 Escape 仍可关闭日历。开始日期可选周末，结束日期周末禁选。超出新边界的旧日期打开时会定位到可选月份，窄屏下日期栏纵向排列，日历保持完整宽度。

Token 弹框可选择“开始日期—结束日期”，两个日期随凭据保存在本地，保存不触发查询。开始日期不能晚于结束日期，结束日期仅限周一至周五且早于本地今天，默认取今天之前最近的工作日；日历中周六、周日置灰不可选，前后端查询也会校验。单次区间包含首尾日期最多 365 天。旧配置仅保存截止日期时，开始日期默认补为上个月同日（月底不足取月末）；保存后两个日期固定，不随当天自动变化。下次手动刷新时，前端通过 Worker 将所选区间传给 `SendRequest` 的 `fd`、`td`。报表成功后顶部显示结束日期。

### 净值历史

现金卡左下角的开关控制该币种是否计入净资产、净值走势和相关盈亏，不改变卡片余额或持仓占比。可同时排除多个币种，再次点击对应现金卡的开关即可恢复该币种。选择按 Query ID 保存在本机，切换时不请求网络。

历史记录保留原始净值、证券市值和各币种当日的美元折算额。排除币种时，只扣除当日明确记录的该币种余额。只有净值总额或没有该币种记录的日期保留原净值，不因缺少明细额外补查。当前报表可提供截止日的币种明细。若已记录该币种但缺少必要汇率，无法准确计算的日期不绘制。

每次成功获取报表后，以返回的 `toDate` 记录当日净值（持仓市值之和 + 基准币现金汇总，不重复累加各币种现金）。同一日期再次查询会覆盖旧值；按日期排序，最多保留最新 60 个有记录的日期。一次查询只记录截止日净值，不会从查询区间补出每天的历史值，失败的查询不写入记录。

历史以美元口径存入当前浏览器的 `localStorage`，键为 `totalview.equityHistory.v1.<Query ID>`，不同 Query ID 分开保存，不保存 Token。清除浏览器站点数据会删除历史，不会跨设备同步。走势图使用轻量 SVG，支持触碰、悬停和左右方向键；人民币显示按当前已获取的汇率换算，并非历史汇率回溯。刷新时汇率获取失败会恢复美元显示。数字隐藏同步遮蔽图表日期与金额。
