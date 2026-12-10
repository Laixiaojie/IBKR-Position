import { reportDay } from "./equityHistory.js";

const prefix = "totalview.latestReport.v1.";
const sections = { holdings: "symbol", cashBalances: "currencyPrimary", trades: "side" };

function snapshot(report, fxRate, fxDate) {
  if (!reportDay(report?.toDate) || !Object.entries(sections).every(([section, label]) =>
    Array.isArray(report[section]) && report[section].every(row => row && typeof row === "object"
      && typeof row[label] === "string" && Object.values(row).every(value => value === null
        || typeof value === "string" || (typeof value === "number" && Number.isFinite(value)))))) return null;
  // Persist display data only, without credentials or the duplicated raw statement.
  return {
    report: {
      fromDate: reportDay(report.fromDate)?.replaceAll("-", "") ?? "",
      toDate: reportDay(report.toDate).replaceAll("-", ""),
      holdings: report.holdings, cashBalances: report.cashBalances, trades: report.trades
    },
    fxRate: typeof fxRate === "number" && Number.isFinite(fxRate) && fxRate > 0 ? fxRate : null,
    fxDate: typeof fxDate === "string" ? fxDate : ""
  };
}

export function readReportCache(queryId, storage) {
  if (!queryId) return null;
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(prefix + encodeURIComponent(queryId)));
    return snapshot(value?.report, value?.fxRate, value?.fxDate);
  } catch { return null; }
}

export function saveReportCache(queryId, report, fxRate = null, fxDate = "", storage = localStorage) {
  const value = snapshot(report, fxRate, fxDate);
  if (!queryId || !value) throw new Error("Invalid report cache");
  storage.setItem(prefix + encodeURIComponent(queryId), JSON.stringify(value));
}
