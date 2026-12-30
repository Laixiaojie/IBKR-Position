import { proxyOrigin } from "./proxyConfig.js";
import { reportDay } from "./equityHistory.js";

// 每段只提取页面需要的列：左侧是应用字段名，右侧是 Flex 表头原文。
const schemas = {
  cashBalances: { currencyPrimary: "CurrencyPrimary", fxRateToBase: "FXRateToBase", netCashBalanceSLB: "NetCashBalanceSLB", netCashBalanceSLBSecurities: "NetCashBalanceSLBSecurities", netCashBalanceSLBCommodities: "NetCashBalanceSLBCommodities" },
  holdings: { symbol: "Symbol", quantity: "Quantity", markPrice: "MarkPrice", positionValue: "PositionValue", costBasisPrice: "CostBasisPrice", costBasisMoney: "CostBasisMoney", fifoPnlUnrealized: "FifoPnlUnrealized", weight: "Weight" },
  trades: { side: "Buy/Sell", symbol: "Symbol", dateTime: "DateTime", tradeDate: "TradeDate", tradePrice: "TradePrice", quantity: "Quantity", ibCommission: "IBCommission", proceeds: "Proceeds", weight: "Weight" }
};
// 用必需列的组合识别表头，不依赖各段的先后顺序或可选列的位置。
const required = { cashBalances: ["CurrencyPrimary", "NetCashBalanceSLB"], holdings: ["Symbol", "Quantity", "PositionValue"], trades: ["Buy/Sell", "Symbol", "TradePrice"] };
const textFields = new Set(["currencyPrimary", "symbol", "side", "dateTime", "tradeDate"]);

// 页面用 code 翻译错误原因，用可选的 stage 标明查询在哪一步失败。
function failure(code, stage) {
  const error = new Error(code);
  error.code = code;
  error.stage = stage;
  return error;
}

// 将竖线分隔的报表拆成现金、持仓和交易三组记录；重复表头后的数据追加到对应分组。
export function parseStatement(text) {
  const result = { cashBalances: [], holdings: [], trades: [] };
  let section, headers;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim())) {
    const values = line.split("|").map(value => value.trim());
    const found = Object.keys(required).find(key => required[key].every(field => values.includes(field)));
    if (found) { section = found; headers = values; continue; }
    // 无表头或列数不符时无法可靠匹配字段，整份报表按格式错误处理。
    if (!section || values.length !== headers.length) throw failure("directFormat");
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    result[section].push(Object.fromEntries(Object.entries(schemas[section]).map(([key, field]) => {
      const value = row[field];
      // 空文本保留为空串；缺失或无效的数字用 null，与真实的零区分。
      return [key, textFields.has(key) ? value || "" : value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value)];
    })));
  }
  if (!section) throw failure("directFormat");
  // 此处按证券总市值重算持仓权重；卡片展示时会把现金也计入分母。
  const total = result.holdings.reduce((sum, row) => sum + (row.positionValue || 0), 0);
  if (total) for (const row of result.holdings) if (row.positionValue !== null) row.weight = row.positionValue / total;
  return result;
}

// 校验本地日期区间，返回 Flex 要求的 YYYYMMDD。起止日都计入 365 天上限。
// 从昨天起跳过周末，确定最晚截止日。起始日可以是周末，休市日由历史补查单独处理。
export function flexDateRange(now = new Date(), selectedDate = "", selectedStart = "") {
  const latest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  while ([0, 6].includes(latest.getDay())) latest.setDate(latest.getDate() - 1);
  let to = latest;
  if (selectedDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) throw failure("invalidEndDate");
    const [year, month, day] = selectedDate.split("-").map(Number);
    to = new Date(year, month - 1, day);
    if (year < 1000 || to.getFullYear() !== year || to.getMonth() !== month - 1 || to.getDate() !== day || to > latest) {
      throw failure("invalidEndDate");
    }
    if ([0, 6].includes(to.getDay())) throw failure("weekendEndDate");
  }
  // 默认从上月同日开始；上月没有这一天时取月末，避免日期自动溢出到下个月。
  let from = new Date(to.getFullYear(), to.getMonth() - 1, 1);
  from.setDate(Math.min(to.getDate(), new Date(to.getFullYear(), to.getMonth(), 0).getDate()));
  if (selectedStart) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedStart)) throw failure("invalidDateRange");
    const [year, month, day] = selectedStart.split("-").map(Number);
    from = new Date(year, month - 1, day);
    if (year < 1000 || from.getFullYear() !== year || from.getMonth() !== month - 1 || from.getDate() !== day || from > to) {
      throw failure("invalidDateRange");
    }
  }
  // 用本地年月日换算 UTC 日序号，避免夏令时让相邻两天相差 23 或 25 小时。
  const utcDay = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  if (utcDay(to) - utcDay(from) + 1 > 365) throw failure("dateRangeTooLong");
  // 按用户选择的本地日期拼接参数，避免转成 UTC 时间后日期发生变化。
  const format = date => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  return { fromDate: format(from), toDate: format(to) };
}

// 只提取协议控制字段，不跟随响应中的 URL，也不向用户展示原始 XML 或令牌。
const field = (text, name) => text.match(new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`, "i"))?.[1] || "";

// 提交一次 Flex 查询，再凭引用码轮询结果。返回实际查询区间、三组解析数据和原文。
export async function fetchFrontendStatement(credentials, { fetcher = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), now = new Date(), proxyBase = proxyOrigin, history = [], currentReport = null } = {}) {
  let dates = flexDateRange(now, credentials.toDate, credentials.fromDate);
  const requestedDay = reportDay(dates.toDate);
  const alreadyRecorded = reportDay(currentReport?.toDate) === requestedDay
    || history.some(item => reportDay(item?.date) === requestedDay && typeof item?.value === "number" && Number.isFinite(item.value));
  // 已有该日记录时改查最近一个已结束的工作日，仍需发起网络请求。
  if (alreadyRecorded) {
    const latest = flexDateRange(now).toDate;
    dates = { fromDate: latest, toDate: latest };
  }
  // 两步请求都把凭据放在发往代理的 JSON 请求体中。q 在提交时是模板 ID，轮询时是引用码。
  async function request(endpoint, query) {
    const params = new URLSearchParams({ t: credentials.token, q: query, v: "3" });
    if (endpoint === "SendRequest") {
      params.set("fd", dates.fromDate);
      params.set("td", dates.toDate);
    }
    try {
      const response = await fetcher(`${proxyBase}/ibkr-flex/${endpoint}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(params)),
        credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(30000)
      });
      if (!response.ok) throw failure(`HTTP ${response.status}`, endpoint);
      return await response.text();
    } catch (error) {
      if (error.code) throw error;
      throw failure("directNetwork", endpoint);
    }
  }
  const send = await request("SendRequest", credentials.queryId);
  const referenceCode = field(send, "ReferenceCode");
  if (field(send, "Status") !== "Success" || !/^\d+$/.test(referenceCode)) {
    throw failure(field(send, "ErrorCode") ? `IBKR ${field(send, "ErrorCode")}` : "directResponse", "SendRequest");
  }
  // 报表异步生成，用同一引用码逐步延长轮询间隔，避免重复提交生成请求。
  for (let attempt = 0; attempt < 6; attempt++) {
    await wait(2000 + attempt * 1000);
    const rawStatement = await request("GetStatement", referenceCode);
    const code = field(rawStatement, "ErrorCode");
    if (code) {
      // 仅这两个状态表示可以继续等待，其他错误立即交给调用方。
      if (["1004", "1019"].includes(code)) continue;
      throw failure(`IBKR ${code}`, "GetStatement");
    }
    try {
      return { referenceCode, ...dates, ...parseStatement(rawStatement), rawStatement };
    } catch (error) {
      error.stage = "parseReport";
      throw error;
    }
  }
  throw failure("directPending", "GetStatement");
}
