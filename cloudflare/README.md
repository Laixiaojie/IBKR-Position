# IBKR Cloudflare 转发代理

Worker：`ibkr-position`；地址：`https://ibkr-position.rain-streetjj.workers.dev`。

## 数据流程

前端 → Worker → IBKR → Worker 原样返回 → 前端解析、展示并记录净值。

Worker 只转发请求，不使用数据库、KV 或定时任务，也无需配置 `FLEX_TOKEN` / `FLEX_QUERY_ID` Secrets。Token 和 Query ID 由用户在页面输入，仅随当前请求转发；Worker 不持久保存凭据或报表。原有 D1 采集代码和每日调度已移除。

前端以 `toDate` 为日期，在 localStorage 保存最近 60 个有记录日期的净值，同日覆盖，按 Query ID 分开保存。未查询的日期不会自动记录；清除站点数据会删除历史，不会跨设备同步。现有浏览器历史键不变。

## 接口

| 路径 | 方法 | 用途 |
| --- | --- | --- |
| `/ibkr-flex/SendRequest` | POST | JSON 正文含 `t`、`q`、`v: "3"`、`fd`、`td`，原样返回 IBKR 生成报表响应 |
| `/ibkr-flex/GetStatement` | POST | JSON 正文含 `t`、`q`（ReferenceCode）、`v: "3"`，原样返回报表或生成中响应 |
| `/fx-rates/latest` | GET | 固定转发 Frankfurter USD/CNY 汇率 |
| `/health` | GET | 返回 `ok`，不请求 IBKR |

`SendRequest → ReferenceCode → GetStatement`、生成中重试及文本解析均在浏览器执行。代理目标固定，不接受自定义上游地址，不跟随上游重定向，不接受凭据查询字符串。

上游请求携带 `User-Agent: Cloudflare-Workers/1.0`，符合 [IBKR 对程序化访问的要求](https://www.ibkrguides.com/adminportal/performanceandstatements/flex3.htm)。转发失败仅记录服务类型、HTTP 状态或超时类别，不记录原始异常或请求参数。

请求体限制为 4 KiB。响应使用 `Cache-Control: no-store`，不转发上游 Cookie 或错误正文。应用代码不记录 Token、URL 或报表；关闭调用日志与请求跟踪，避免记录 IBKR 要求的上游查询字符串，保留脱敏日志配置。来源允许列表限制浏览器访问，但不等同于身份认证；代理只使用调用方本次提交的 IBKR 凭据，不提供共享账号数据。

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

前端默认使用以上 Worker 地址，可用构建变量 `VITE_FLEX_PROXY_URL` 覆盖。它是公开 URL，不能包含 Token。GitHub Pages 仅托管前端，不依赖 Vite 服务端或 Flask。

## 本地部署与验证

```powershell
npm --prefix cloudflare ci
npm --prefix cloudflare run login
npm --prefix cloudflare run build
npm --prefix cloudflare run deploy
node --test tests/cloudflareWorker.test.js tests/flexClient.test.js tests/equityHistory.test.js
npm run build
```

测试使用模拟 IBKR 响应，验证 CORS、固定上游、参数校验、错误脱敏、两次请求、生成中重试及浏览器历史保存，不使用真实 Token。
