# IBKR Cloudflare 转发代理

[返回项目首页](../README.md) · [项目原理与数据流程](../ARCHITECTURE.md) · [请求与轮询示例](../IBKR-Flex-Generate-Report.md)

Worker：`ibkr-position`；前端默认地址：`https://ibkr-position.rain-streetjj.workers.dev`。入口为 [worker.js](worker.js)，部署配置见 [wrangler.jsonc](wrangler.jsonc)。

## 数据流程

浏览器发送 JSON POST → Worker 校验参数并向固定 IBKR 地址发送 GET → Worker 转发成功响应正文 → 浏览器解析、展示并记录净值。

Worker 不使用 D1、KV 或定时任务，无需配置 `FLEX_TOKEN` 或 `FLEX_QUERY_ID`。凭据由用户在页面输入，Worker 不持久保存凭据或报表。浏览器负责轮询、补查、汇率查询和[本地存储](../ARCHITECTURE.md#本地存储)。当前前端直接向 Frankfurter 请求汇率，不经过本代理。

## 接口

| 路径 | 方法 | 用途 |
| --- | --- | --- |
| `/ibkr-flex/SendRequest` | POST | JSON 正文含 `t`、`q`、`v: "3"`、`fd`、`td`，原样返回 IBKR 生成报表响应 |
| `/ibkr-flex/GetStatement` | POST | JSON 正文含 `t`、`q`（ReferenceCode）、`v: "3"`，原样返回报表或生成中响应 |
| `/fx-rates/latest` | GET | 兼容旧版前端的固定 USD/CNY 接口；当前前端直接请求 Frankfurter |
| `/health` | GET | 返回 `ok`，不请求 IBKR |

`SendRequest → ReferenceCode → GetStatement`、生成中重试及文本解析均在浏览器执行。代理目标固定，不接受自定义上游地址，不跟随上游重定向，不接受凭据查询字符串。

上游请求携带 `User-Agent: Cloudflare-Workers/1.0`，符合 [IBKR 对程序化访问的要求](https://www.ibkrguides.com/adminportal/performanceandstatements/flex3.htm)。转发失败仅记录服务类型、HTTP 状态或超时类别，不记录原始异常或请求参数。

## 请求与日志边界

- JSON 请求体最多 4 KiB（4,096 字节）。Worker 向上游请求的超时为 25 秒，浏览器到 Worker 每次请求的超时为 30 秒。
- 响应设置 `Cache-Control: no-store`，不转发上游 Cookie。上游 HTTP 非成功状态或连接异常统一返回 `502 Upstream unavailable`；HTTP 成功但正文含 IBKR 错误码时，仍由浏览器判断是否继续轮询。
- 应用日志不记录 Token、URL 或报表。配置关闭调用日志和请求跟踪，启用查询字符串脱敏。排错时不要输出上游完整 URL，也不要上传含凭据的网络记录。
- `ALLOWED_ORIGINS` 限制浏览器来源，不等同于身份认证。除 `GET /health` 外，代理要求请求包含允许的 `Origin`，不提供共享账户数据。

## GitHub 自动部署

导入整个仓库，在现有 Worker 的 Settings → Builds 连接仓库：

| 配置项 | 值 |
| --- | --- |
| Worker 名称 | `ibkr-position` |
| 生产分支 | `main` |
| 根目录 | `cloudflare` |
| 构建命令 | `npm run build` |
| 部署命令 | `npm run deploy` |

`wrangler.jsonc` 开启 `workers_dev`，`triggers.crons` 为空，未声明 D1。`ALLOWED_ORIGINS` 包含 GitHub Pages 的源 `https://laixiaojie.github.io` 及本机 5173/4173 端口。源不包含 `/IBKR-Position/` 路径；使用自定义域名时修改列表并重新部署。

前端默认使用以上 Worker 地址，可用构建变量 `VITE_FLEX_PROXY_URL` 覆盖。它是公开 URL，不能包含 Token。GitHub Pages 仅托管前端静态文件。

## 本地验证

在**仓库根目录**运行。以下命令使用模拟响应和 Wrangler 的 `--dry-run`，不会发布 Worker，也不需要真实 IBKR 凭据。

```powershell
npm --prefix cloudflare ci
npm --prefix cloudflare run build
node --test tests/cloudflareWorker.test.js tests/flexClient.test.js
```

排查已部署的代理时，先访问所配置 Worker 的 `/health`。返回 `ok` 仅说明该路由可用，不能证明 CORS、凭据或 IBKR 上游正常。

| 现象 | 检查项 |
| --- | --- |
| 预检失败、403 或浏览器报告跨域错误 | 核对协议、域名和端口，确保页面的实际来源在 `ALLOWED_ORIGINS` 中。 |
| 400 | 不要在 URL 附加参数；检查 JSON 类型、正文大小、字段名、数字字符串及日期顺序。 |
| 502 | 检查脱敏日志中的 `service`、上游状态或 `timeout` / `network`；不要根据 502 直接判断 Token 失效。 |
| HTTP 200 但页面提示 IBKR 错误 | 按[生成与轮询流程](../IBKR-Flex-Generate-Report.md)区分申请失败、生成中和文本解析失败。 |

## 手动发布

确认目标 Cloudflare 账号、Worker 名称和允许的来源后再执行。以下 `deploy` 会更新线上 Worker，与 GitHub Pages 前端发布相互独立。

```powershell
npm --prefix cloudflare run login
npm --prefix cloudflare run deploy
```
