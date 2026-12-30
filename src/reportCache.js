import { reportDay } from "./equityHistory.js";
import { normalizeQuotes } from "./exchangeRates.js";

const prefix = "totalview.latestReport.v1.";
const sections = { holdings: "symbol", cashBalances: "currencyPrimary", trades: "side" };

// 读写时都校验截止日和三组明细。分组可以是空数组，但不能缺失或包含结构异常的行。
function snapshot(report, quotes) {
  if (!reportDay(report?.toDate) || !Object.entries(sections).every(([section, label]) =>
    Array.isArray(report[section]) && report[section].every(row => row && typeof row === "object"
      && typeof row[label] === "string" && Object.values(row).every(value => value === null
        || typeof value === "string" || (typeof value === "number" && Number.isFinite(value)))))) return null;
  // 报表缓存只保留页面展示所需的数据，不复制账户凭据和原始报表文本。
  return {
    report: {
      fromDate: reportDay(report.fromDate)?.replaceAll("-", "") ?? "",
      toDate: reportDay(report.toDate).replaceAll("-", ""),
      holdings: report.holdings, cashBalances: report.cashBalances, trades: report.trades
    },
    quotes: normalizeQuotes(quotes)
  };
}

// 只恢复当前查询模板的快照；没有缓存、格式损坏或浏览器阻止读取时返回 null。
export function readReportCache(queryId, storage) {
  if (!queryId) return null;
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(prefix + encodeURIComponent(queryId)));
    // 兼容旧版分开保存的汇率字段，不推算旧缓存中没有的货币对。
    return value && snapshot(value.report, value.quotes ?? {
      "USD/CNY": { rate: value.fxRate, date: value.fxDate },
      "USD/HKD": { rate: value.hkdRate, date: value.fxDate }
    });
  } catch { return null; }
}

// 保存最近一次成功查询的结果，即使用户回查的是较早日期。校验失败时保留原缓存。
export function saveReportCache(queryId, report, quotes = {}, storage = localStorage) {
  const value = snapshot(report, quotes);
  if (!queryId || !value) throw new Error("Invalid report cache");
  storage.setItem(prefix + encodeURIComponent(queryId), JSON.stringify(value));
}
