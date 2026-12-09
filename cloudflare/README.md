# IBKR 每日净值采集

独立 Cloudflare Worker，每天北京时间 **22:00** 查询上一美股交易日。Cloudflare 使用 UTC，配置对应每天 14:00 UTC，不随美国夏令时改变。

使用 `SendRequest → ReferenceCode → GetStatement` 两次请求；报表尚未生成时有限次等待重试。复用项目的竖线（`|`）文本解析器，查询模板需包含现金、持仓段，即使没有持仓也需要持仓表头。请求只访问固定的 IBKR 域名，不跟随返回 URL 或重定向。

## 保存规则

- `equity_history`：以 Query ID 和报表截止日为唯一键，同日更新，按报表日期保留最新 **60 个交易日期**。数值为当前项目的美元口径：持仓市值之和 + `BASE_SUMMARY` 现金（没有该行时使用 USD 现金），不会重复累加各币种现金。Flex 模板的市值和基准币现金必须采用 USD。
- `latest_report`：每个 Query ID 仅保留一份最新完整报表，包含原始文本及解析结果。为前一轮确认的“最新报表 + 60 日净值”方案。
- 两表更新及历史裁剪通过 D1 的同一事务完成。查询、解析或写入失败不会清空历史或填入虚假零值。较旧的延迟任务不能覆盖更新的快照。
- 周末和休市日的任务仍会运行，但请求最近一个交易日并覆盖该日期，不新增周末/假期记录。不会一次性补齐过去 60 天，也不把汇率变化算作美元净值变化。
- 当前包含 NYSE 官方公布的 **2026–2028** 年休市日；半日交易仍计入。临时停市或新的年份需更新 `tradingCalendar.js`，未知年份直接报错而不猜测日期。

数据库保存在 Cloudflare，与浏览器 localStorage 独立。此 Worker 只负责采集，**尚未把云端历史接入现有网页**，也不是网页跨域代理。未提供公开读取接口，部署不创建公开 `workers.dev` 地址，可通过 D1 控制台查看记录。

## 首次部署

### 使用 Cloudflare Git 仓库自动部署

导入整个项目仓库，构建配置填写：

| 配置项 | 值 |
| --- | --- |
| 根目录 / Root directory | `cloudflare` |
| 构建命令 / Build command | `npm run build` |
| 部署命令 / Deploy command | `npm run deploy` |

`build` 使用 Wrangler 打包检查（`--dry-run`），不会发布；`deploy` 才会部署 Worker。只部署 Worker 及其引用的解析模块，不部署 Vue 网页。若日志提示 `Missing script: "build"`，请确认 GitHub 上的 `cloudflare/package.json` 已包含新的 `build` 脚本，然后重新部署。

首次部署仍需先创建 D1、将实际数据库 ID 填入 `wrangler.jsonc`，并应用下方迁移；上线后在 Worker 的 Settings → Variables and Secrets 配置 `FLEX_TOKEN` 和 `FLEX_QUERY_ID`，类型选择 Secret。不要把 IBKR 凭据放进构建命令或源码。控制台创建的 Worker 名称应与配置中的 `ibkr-position` 保持一致。

### 使用本地命令部署

在项目根目录的 PowerShell 中执行：

```powershell
Set-Location cloudflare
npm ci
npm run login
npx wrangler whoami
npx wrangler d1 create ibkr-snapshots
```

登录会打开浏览器完成 Cloudflare 授权。把创建数据库输出的 `database_id` 填入 `wrangler.jsonc`，替换 `REPLACE_WITH_D1_DATABASE_ID`。它是数据库标识，不是密码。

```powershell
npx wrangler d1 migrations apply ibkr-snapshots --remote
npm run deploy
npx wrangler secret put FLEX_TOKEN
npx wrangler secret put FLEX_QUERY_ID
```

后两条命令分别在交互提示中输入 IBKR Flex Token 和 Query ID，不要直接拼到命令行或写进仓库。两个值都作为 Cloudflare Secrets 保存，不会注入前端。首次部署后应立即配置 Secrets；未配置时任务会失败并保留原有数据。

部署完成后，控制台进入该 Worker 的 **Triggers / Cron Triggers** 确认每日触发计划；查看日志中的 `IBKR snapshot saved` 或脱敏错误原因。定时配置传播可能需要约 15 分钟，新任务在下一次计划时间执行。

如 IBKR Token 配有来源 IP 限制，需确认它允许部署环境访问；普通 Worker 不保证固定出站 IP。实际报表是否就绪以 IBKR 返回为准，失败不会自动扩大查询日期或写入其他日期的余额。

## 查看数据

Cloudflare 控制台进入 **D1 → ibkr-snapshots → Console**：

```sql
SELECT report_date, equity_usd, fetched_at
FROM equity_history
ORDER BY report_date DESC;

SELECT query_id, report_date, fetched_at
FROM latest_report;
```

不要把包含 `report_json` 的查询结果复制进公开仓库。这里的历史没有 Token，但净值和报表属于你的账户数据。

## 本地验证

在项目根目录执行：

```powershell
node --test tests/cloudflareWorker.test.js
python -m unittest discover -s tests -p test_cloudflare_storage.py
npm --prefix cloudflare run check
```

测试使用假凭据和模拟报表，不调用真实 IBKR，不写远程数据库。Worker 的 `--dry-run` 只验证打包，不部署。根目录原有 Vite 构建和 GitHub Pages 工作流不受影响。

参考：[Cloudflare Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/)、[D1 事务批处理](https://developers.cloudflare.com/d1/worker-api/d1-database/)、[Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)、[NYSE 交易日历](https://www.nyse.com/trade/hours-calendars)。
