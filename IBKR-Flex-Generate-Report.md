# IBKR Flex 报表生成与轮询

[返回首页](README.md) · [项目原理与数据流程](ARCHITECTURE.md) · [报表文本格式](IBKR-Response-Format.md) · [Worker 配置](cloudflare/README.md)

一次查询分两步：先用 **Query ID** 申请生成报表，再用 **ReferenceCode** 领取这一次的结果。前者标识可重复使用的模板，后者标识本次生成任务。等待报表时只重复第二步。

## 两层请求

| 发起方 | 请求方式 | 参数放在哪里 |
| --- | --- | --- |
| [浏览器](src/flexClient.js) → [Worker](cloudflare/worker.js) | `POST /ibkr-flex/SendRequest` 或 `POST /ibkr-flex/GetStatement` | `application/json` 请求体，不把 Token 放入浏览器请求 URL |
| Worker → IBKR | `GET`，仅允许固定上游的两个接口 | Worker 校验后拼接查询字符串，不跟随重定向，也不使用响应里的 `url` |

固定上游根地址为 `https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/`。两步都使用同一个 Token `t` 和版本 `v: "3"`。Worker 要求 `t`、`q` 分别为 1 至 128 位的数字字符串。下文参数均为虚构，排错时不要分享请求正文或上游完整 URL。

## 第一步：申请生成

浏览器向 `/ibkr-flex/SendRequest` 提交以下正文，`q` 为设置中的 Query ID：

```json
{"t":"1234567890123456","q":"123456","v":"3","fd":"20261101","td":"20261201"}
```

`fd` 和 `td` 分别是起止日期，格式为 `YYYYMMDD`。本项目始终发送这两个字段，不使用按天数指定区间的 `p` 参数。单日补查时两个日期相同。日期如何选取见[三种日期范围](ARCHITECTURE.md#三种日期范围)。

Worker 将上游成功响应的正文直接转回。浏览器只提取控制字段，成功响应示例：

```xml
<FlexStatementResponse>
  <Status>Success</Status>
  <ReferenceCode>987654321</ReferenceCode>
</FlexStatementResponse>
```

只有 `Status` 为 `Success` 且 `ReferenceCode` 为纯数字时才进入第二步。否则报告 `IBKR <ErrorCode>`；没有错误码则报告 `directResponse`。即使有引用码，失败状态也不会触发轮询。

## 第二步：领取报表

浏览器向 `/ibkr-flex/GetStatement` 提交以下正文，**`q` 换成本次引用码**，不再带日期：

```json
{"t":"1234567890123456","q":"987654321","v":"3"}
```

客户端在每次领取前依次等待 **2、3、4、5、6、7 秒**，同一引用码最多请求 6 次。全程等待合计最多 27 秒，不含网络耗时。每次浏览器到代理的请求单独设置 30 秒超时，Worker 向上游请求设置 25 秒超时。

| 收到的结果 | 浏览器行为 |
| --- | --- |
| `GetStatement` 正文含 `ErrorCode` 为 `1004` 或 `1019` | 保留引用码，等待下一次领取。第 6 次仍未就绪则返回 `directPending`。 |
| 正文含其他 `ErrorCode` | 结束本次报表请求，报告 `IBKR <错误码>`。 |
| 正文无 `ErrorCode` | 调用 [parseStatement()](IBKR-Response-Format.md#解析边界) 解析文本。格式不符时在 `parseReport` 阶段返回 `directFormat`。 |
| 任一步出现 HTTP 非成功状态或网络异常 | 本次请求失败，不按「报表生成中」重试。代理的错误响应见 [Worker 排查说明](cloudflare/README.md#本地验证)。 |

## 成功后返回什么

`fetchFrontendStatement()` 在浏览器内组装结果：`referenceCode` 来自第一步，`fromDate`、`toDate` 来自请求区间，`rawStatement` 是第二步的原文，`cashBalances`、`holdings`、`trades` 是解析出的数组。Worker 不返回这份组装后的对象。[报表缓存](src/reportCache.js) 只保存日期、三个数组和报价，不保存引用码或原文。

这里的轮询只针对**一份报表**。刷新时是否继续查询其他日期，由 [refreshHistory.js](src/refreshHistory.js) 决定。可运行 `node --test tests/flexClient.test.js tests/cloudflareWorker.test.js` 检查两层请求，无需真实 Token。

IBKR 参考文档：[Generate a Report](https://www.interactivebrokers.com/docs/web-api/flex-web-service/using-flex-web-service/generate-the-report) · [Retrieve the Report](https://www.interactivebrokers.com/docs/web-api/flex-web-service/using-flex-web-service/retrieve-the-report)。上面的等待时间和重试次数是本项目的客户端策略，不代表上游服务限额。
