# IBKR Flex Web Service 报表生成指南

用已配置的 Flex Query 模板生成报表需要两次请求。先向 `SendRequest` 提交模板的 Query ID，取得本次报表的 `ReferenceCode`，随后凭该编号调用 `GetStatement` 读取报表。[官方文档：Generate a Report](https://www.interactivebrokers.com/docs/web-api/flex-web-service/using-flex-web-service/generate-the-report)

## 生成报表

```http
GET https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest?t={FlexToken}&q={QueryID}&v=3
```

花括号表示需要替换的值。所有参数均放在 URL 查询字符串中。

| 参数 | 必填 | 用途 |
| --- | --- | --- |
| `t` | 是 | 当前有效的 Flex Web Service 访问令牌。 |
| `q` | 是 | Client Portal 中要运行的 Flex Query 模板 ID。 |
| `v` | 是 | 接口版本，填 `3`。 |
| `p` | 否 | 按天数指定报告期，例如 `p=5`。与 `fd`、`td` 互斥。 |
| `fd` | 否 | 起始日期，格式为 `YYYYMMDD`，与 `td` 成对提交。 |
| `td` | 否 | 结束日期，格式为 `YYYYMMDD`，与 `fd` 成对提交。 |

省略日期参数时，服务使用 Client Portal 中为模板设置的报告期。例如，要指定 2026 年 8 月 1 日至 7 日，可在上述 URL 末尾追加 `&fd=20260801&td=20260807`。官方页面的日期说明有一处将按天数查询的参数写作 `q`；上表按该页请求示例记录为 `p`，其中 `q` 始终用于传入模板 ID。

**调用频率**　`SendRequest` 每秒最多 1 次，每分钟最多 10 次，两项限制同时生效。

## 处理 XML 响应

| `Status` | 后续操作 |
| --- | --- |
| `Success` | 读取 `ReferenceCode`，用于获取这一次生成的报表。忽略响应中的 `url` 字段。 |
| `Fail` | 读取 `ErrorMessage` 获取失败原因。 |

## 获取本次报表

沿用同一个 Flex Token，将 `GetStatement` 的 `q` 参数设为上一步返回的 `ReferenceCode`。较大的报表可能需要更长的生成时间。[官方文档：Retrieve the Report](https://www.interactivebrokers.com/docs/web-api/flex-web-service/using-flex-web-service/retrieve-the-report)

```http
GET https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement?t={FlexToken}&q={ReferenceCode}&v=3
```
