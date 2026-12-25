import { proxyOrigin } from "./proxyConfig.js";
import { reportDay } from "./equityHistory.js";

const schemas = {
  cashBalances: { currencyPrimary: "CurrencyPrimary", fxRateToBase: "FXRateToBase", netCashBalanceSLB: "NetCashBalanceSLB", netCashBalanceSLBSecurities: "NetCashBalanceSLBSecurities", netCashBalanceSLBCommodities: "NetCashBalanceSLBCommodities" },
  holdings: { symbol: "Symbol", quantity: "Quantity", markPrice: "MarkPrice", positionValue: "PositionValue", costBasisPrice: "CostBasisPrice", costBasisMoney: "CostBasisMoney", fifoPnlUnrealized: "FifoPnlUnrealized", weight: "Weight" },
  trades: { side: "Buy/Sell", symbol: "Symbol", dateTime: "DateTime", tradeDate: "TradeDate", tradePrice: "TradePrice", quantity: "Quantity", ibCommission: "IBCommission", proceeds: "Proceeds", weight: "Weight" }
};
const required = { cashBalances: ["CurrencyPrimary", "NetCashBalanceSLB"], holdings: ["Symbol", "Quantity", "PositionValue"], trades: ["Buy/Sell", "Symbol", "TradePrice"] };
const textFields = new Set(["currencyPrimary", "symbol", "side", "dateTime", "tradeDate"]);

function failure(code, stage) {
  const error = new Error(code);
  error.code = code;
  error.stage = stage;
  return error;
}

// Flex 报表用竖线分隔字段。每遇到一组必需列名，就切换数据段并重新记录列顺序。
export function parseStatement(text) {
  const result = { cashBalances: [], holdings: [], trades: [] };
  let section, headers;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim())) {
    const values = line.split("|").map(value => value.trim());
    const found = Object.keys(required).find(key => required[key].every(field => values.includes(field)));
    if (found) { section = found; headers = values; continue; }
    if (!section || values.length !== headers.length) throw failure("directFormat");
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    result[section].push(Object.fromEntries(Object.entries(schemas[section]).map(([key, field]) => {
      const value = row[field];
      return [key, textFields.has(key) ? value || "" : value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value)];
    })));
  }
  if (!section) throw failure("directFormat");
  const total = result.holdings.reduce((sum, row) => sum + (row.positionValue || 0), 0);
  if (total) for (const row of result.holdings) if (row.positionValue !== null) row.weight = row.positionValue / total;
  return result;
}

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
  const format = date => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  return { fromDate: format(from), toDate: format(to) };
}

// 只提取协议控制字段，不跟随响应中的 URL，也不向用户展示原始 XML 或令牌。
const field = (text, name) => text.match(new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`, "i"))?.[1] || "";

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
