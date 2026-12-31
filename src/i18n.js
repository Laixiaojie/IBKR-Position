import { ref } from "vue";
import { HISTORY_LIMIT } from "./equityHistory.js";

let initialLanguage = "zh";
try { initialLanguage = localStorage.getItem("totalview.language") === "en" ? "en" : "zh"; } catch {}
export const language = ref(initialLanguage);
// 每项按 [中文, 英文] 排列，查询阶段名和错误码也可直接作为翻译键。
const messages = {
  equityTrend: ["净值走势", "Equity trend"],
  trendChange: ["较期初", "Since start"],
  trendDays: ["净值走势显示天数", "Equity chart range"], days: ["天", "days"],
  overviewPalette: ["净值配色", "Equity colors"],
  'palette.auto': ["跟随涨跌", "Automatic"], 'palette.fixed': ["固定配色", "Fixed"],
  'palette.redUp': ["红涨绿跌", "Red up, green down"], 'palette.greenUp': ["绿涨红跌", "Green up, red down"],
  'palette.red': ["朱红墨黑", "Vermilion & ink"], 'palette.green': ["松绿墨黑", "Pine & ink"],
  'palette.mono': ["黑白", "Black & white"], 'palette.coral': ["曜黑珊瑚", "Onyx & coral"],
  'palette.cobalt': ["钴蓝橘橙", "Cobalt & orange"], 'palette.lemon': ["曜黑柠黄", "Onyx & lemon"],
  'palette.flame': ["深海焰橙", "Navy & flame"], 'palette.berry': ["桑葚冰蓝", "Mulberry & ice"],
  'palette.cherry': ["冰蓝樱桃", "Ice & cherry"], 'palette.butter': ["奶黄群青", "Butter & ultramarine"],
  'palette.peach': ["蜜桃紫罗兰", "Peach & violet"],
  trendFirstPoint: ["首条记录", "First record"],
  trendEmpty: ["查询后开始记录净值", "Refresh to start recording equity"],
  trendNavigation: ["净值走势，按左右方向键查看历史记录", "Equity trend. Use left and right arrow keys to explore records."],
  historySaveFailed: ["净值历史未能保存到浏览器，本次数据仍可查看。", "Could not save equity history in this browser. Current data remains available."],
  reportSaveFailed: ["最新报表未能保存到浏览器，重新打开后可能无法恢复。本次数据仍可查看。", "Could not save the latest report in this browser. It may not be restored next time; current data remains available."],
  reportStartDate: ["开始日期", "Start date"],
  reportEndDate: ["结束日期", "End date"],
  reportDateNote: ["最多查询 365 天，结束日期须为今天之前的周一至周五。若报表尚未生成，可选更早的日期。", "Select up to 365 days, ending on a weekday before today. Choose an earlier date if the report isn’t ready."],
  weekendEndDate: ["结束日期不能选择周六或周日，请选择周一至周五。", "End date cannot be Saturday or Sunday. Choose Monday–Friday."],
  previousMonth: ["上个月", "Previous month"], nextMonth: ["下个月", "Next month"], calendarMonth: ["选择月份", "Choose month"],
  calendarYear: ["选择年份", "Choose year"], closeCalendar: ["收起日历", "Close calendar"],
  close: ["关闭", "Close"],
  invalidDateRange: ["请选择有效日期，开始日期不能晚于结束日期。", "Choose valid dates with the start on or before the end."],
  dateRangeTooLong: ["单次查询最多 365 天，请缩短日期范围。", "Query up to 365 days at a time. Shorten the date range."],
  invalidEndDate: ["请选择有效的报表截止日期，最晚为昨天。", "Choose a valid report end date no later than yesterday."],
  SendRequest: ["生成报表失败（SendRequest）", "Report generation failed (SendRequest)"],
  GetStatement: ["获取报表失败（GetStatement）", "Report retrieval failed (GetStatement)"],
  parseReport: ["解析报表失败", "Report parsing failed"],
  "IBKR 1003": ["IBKR 1003：报表不可用，请检查该 Query ID 的报表及查询日期是否可用。", "IBKR 1003: Statement unavailable. Check the report and date range for this query ID."],
  localHistoryNote: [`本机仅保留最近 ${HISTORY_LIMIT} 条净值，清除网站数据后无法恢复。`, `This browser keeps ${HISTORY_LIMIT} equity records. Clearing site data removes them.`],
  directNetwork: ["转发请求失败或超时，请检查网络和 Cloudflare 代理。", "Request failed or timed out. Check your network and Cloudflare proxy."],
  directFormat: ["不支持的报表格式，请使用项目配置的竖线（|）分隔文本模板。", "Unsupported report format. Use the project's pipe-delimited (|) text template."],
  directResponse: ["IBKR 未返回有效报表编号，请检查 Token 和 Query ID。", "IBKR did not return a valid reference code. Check your token and query ID."],
  directPending: ["报表仍在生成，请稍后点击刷新重试。", "The report is still being generated. Refresh again shortly."],
  toCny: ["按当前汇率显示人民币", "Convert to CNY using the current rate"], toUsd: ["显示美元", "Show USD"],
  loadingRate: ["获取汇率中…", "Loading exchange rate…"],
  rateFailed: ["汇率不可用，暂时无法换算人民币，请点击刷新按钮重试。", "Exchange rate unavailable. Use the refresh button to retry before converting to CNY."],
  darkMode: ["切换深色模式", "Switch to dark mode"], lightMode: ["切换浅色模式", "Switch to light mode"],
  title: ["慈善日记", "Charity Diary"], subtitle: ["慈善事业，一目了然", "Your Charity, clear as day"],
  settings: ["设置", "Settings"], account: ["账户配置", "Account"], overview: ["资产总览", "Portfolio overview"],
  reportSettings: ["报表设置", "Report settings"], displayPreferences: ["显示偏好", "Display preferences"],
  appearance: ["外观模式", "Appearance"], interfaceLanguage: ["界面语言", "Language"],
  system: ["跟随系统", "System"], light: ["浅色", "Light"], dark: ["深色", "Dark"],
  goBack: ["返回", "Back"], saveSettings: ["保存设置", "Save settings"],
  asOf: ["截至", "As of"], equity: ["净资产", "Net equity"],
  noReport: ["暂无报表数据", "No report data yet"], loadReport: ["查询报表", "Load report"],
  show: ["显示数字", "Show numbers"], hide: ["隐藏数字", "Hide numbers"],
  replaceNumbers: ["替换数字", "Replace numbers"],
  refresh: ["刷新持仓", "Refresh portfolio"], syncing: ["正在同步…", "Syncing…"],
  dailyProfit: ["今日盈亏", "Daily P/L"], costFx: ["成本汇率", "Cost FX"],
  comparedWith: ["较", "vs"], noPreviousEquity: ["暂无对比净值", "No prior equity"],
  dailyProfitNote: ["报表日净值减去此前最近一条已保存净值，包含入金、出金影响。", "Report-date equity minus the latest earlier saved equity, including deposits and withdrawals."],
  cost: ["成本", "Cost"], fxProfit: ["汇率盈亏", "FX P/L"], fxNote: ["按成本汇率估算", "At your cost FX rate"],
  holdings: ["持仓", "Positions"], carousel: ["持仓轮播", "Positions carousel"], slide: ["持仓卡片", "Position card"],
  showGrid: ["切换为平铺", "Show grid"], showCarousel: ["切换为横向轮播", "Show horizontal carousel"],
  cash: ["现金余额", "Cash balance"], allocation: ["持仓占比", "Allocation"],
  includeCash: ["计入净资产和走势", "Include in equity and trend"],
  excludeCash: ["从净资产和走势中排除", "Exclude from equity and trend"],
  missingCashDays: ["部分日期缺少币种明细或汇率", "Some dates lack cash details or FX rates"],
  missingCashDetails: ["缺少币种明细或汇率", "Missing cash details or FX rates"],
  allocationStyle: ["持仓占比样式", "Allocation style"], allocationPeak: ["点阵尖峰", "Dot peak"],
  allocationRuler: ["标尺游标", "Scale marker"], allocationLevel: ["点阵水位", "Dot level"],
  costPrice: ["成本", "Cost"], closePrice: ["收盘", "Close"],
  positionPnl: ["持仓盈亏", "Position P/L"],
  pnl: ["未实现盈亏金额", "Unrealized P/L"], pnlPercent: ["未实现盈亏百分比", "Unrealized return"],
  emptyHoldings: ["暂无持仓", "No positions"], trades: ["交易记录", "Trade history"],
  side: ["方向", "Side"], symbol: ["代码", "Symbol"], date: ["日期", "Date"], price: ["价格", "Price"],
  quantity: ["数量", "Qty"], commission: ["佣金", "Commission"], proceeds: ["成交款", "Proceeds"],
  weight: ["权重", "Weight"], time: ["时间", "Time"], buy: ["买入", "Buy"], sell: ["卖出", "Sell"],
  emptyTrades: ["暂无交易记录", "No trades yet"], back: ["返回持仓", "Back"],
  loginTitle: ["连接你的账户", "Connect your account"],
  accountNote: ["保存 IBKR 凭据后，手动查询报表。", "Save your IBKR credentials, then load your report manually."],
  credentialNote: ["凭据在本浏览器中以明文保存，请仅在可信设备上使用。", "Credentials are stored unencrypted in this browser. Use a trusted device."],
  missingCredentials: ["请填写 Flex Token 和 Query ID。", "Enter your Flex Token and Query ID."],
  tokenPlaceholder: ["输入访问令牌", "Enter access token"], queryPlaceholder: ["输入查询模板 ID", "Enter query ID"],
  reveal: ["显示令牌", "Show token"], conceal: ["隐藏令牌", "Hide token"],
  save: ["保存", "Save"], saveFailed: ["保存失败，请允许浏览器使用本地存储。", "Could not save. Please allow local storage in your browser."],
  syncFailed: ["同步失败", "Sync failed"]
};
// 缺少译文时返回原键，让未收录的服务端错误码仍可见。
export function t(key) { return messages[key]?.[language.value === "en" ? 1 : 0] ?? key; }

// 先切换当前页面的语言，即使浏览器禁止保存偏好也能立即生效。
export function toggleLanguage() {
  setLanguage(language.value === "zh" ? "en" : "zh");
}

export function setLanguage(value) {
  if (value === language.value) return;
  language.value = value;
  updateDocument();
  try { localStorage.setItem("totalview.language", language.value); } catch {}
}

// 首次加载和切换语言时，同步更新页面语言标记与浏览器标签标题。
function updateDocument() {
  document.documentElement.lang = language.value === "zh" ? "zh-CN" : "en";
  document.title = `${t("title")} · IBKR`;
}
updateDocument();
