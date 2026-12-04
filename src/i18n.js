import { ref } from "vue";

let initialLanguage = "zh";
try { initialLanguage = localStorage.getItem("totalview.language") === "en" ? "en" : "zh"; } catch {}
export const language = ref(initialLanguage);
const messages = {
  toCny: ["按当前汇率显示人民币", "Convert to CNY using the current rate"], toUsd: ["显示美元", "Show USD"],
  loadingRate: ["获取汇率中…", "Loading exchange rate…"],
  rateFailed: ["汇率不可用，暂时无法换算人民币，请点击刷新按钮重试。", "Exchange rate unavailable. Use the refresh button to retry before converting to CNY."],
  rateDate: ["汇率日期", "Rate date"],
  darkMode: ["切换深色模式", "Switch to dark mode"], lightMode: ["切换浅色模式", "Switch to light mode"],
  title: ["慈善日记", "Charity Diary"], subtitle: ["慈善事业，一目了然", "Your Charity, clear as day"],
  account: ["账户设置", "Account settings"], overview: ["资产总览", "Portfolio overview"],
  asOf: ["截至", "As of"], demo: ["示例组合", "Demo portfolio"], equity: ["净资产", "Net equity"],
  show: ["显示数字", "Show numbers"], hide: ["隐藏数字", "Hide numbers"],
  refresh: ["刷新持仓", "Refresh portfolio"], syncing: ["正在同步…", "Syncing…"],
  cost: ["成本", "Cost"], fxProfit: ["汇兑盈亏", "FX P/L"], fxNote: ["按成本汇率估算", "At your cost FX rate"],
  holdings: ["持仓", "Positions"], carousel: ["持仓轮播", "Positions carousel"], slide: ["持仓卡片", "Position card"],
  cash: ["现金余额", "Cash balance"], shares: ["股", "shares"], allocation: ["持仓占比", "Allocation"],
  pnl: ["未实现盈亏金额", "Unrealized P/L"], pnlPercent: ["未实现盈亏百分比", "Unrealized return"],
  emptyHoldings: ["暂无持仓", "No positions"], trades: ["交易记录", "Trade history"],
  side: ["方向", "Side"], symbol: ["代码", "Symbol"], date: ["日期", "Date"], price: ["价格", "Price"],
  quantity: ["数量", "Qty"], commission: ["佣金", "Commission"], proceeds: ["成交款", "Proceeds"],
  weight: ["权重", "Weight"], time: ["时间", "Time"], buy: ["买入", "Buy"], sell: ["卖出", "Sell"],
  emptyTrades: ["暂无交易记录", "No trades yet"], back: ["返回持仓", "Back"], skip: ["先看看", "Explore demo"],
  loginTitle: ["连接你的账户", "Connect your account"],
  accountNote: ["保存凭据和成本汇率，回到资产卡片后手动刷新。", "Save your credentials and cost FX rate, then refresh your portfolio manually."],
  tokenPlaceholder: ["输入访问令牌", "Enter access token"], queryPlaceholder: ["输入查询模板 ID", "Enter query ID"],
  reveal: ["显示", "Show"], conceal: ["隐藏", "Hide"], costRate: ["成本汇率 · USD/CNY", "Cost FX · USD/CNY"],
  save: ["保存", "Save"], saveFailed: ["保存失败，请允许浏览器使用本地存储。", "Could not save. Please allow local storage in your browser."],
  syncFailed: ["同步失败", "Sync failed"]
};
export function t(key) { return messages[key]?.[language.value === "en" ? 1 : 0] ?? key; }
export function toggleLanguage() {
  language.value = language.value === "zh" ? "en" : "zh";
  document.documentElement.lang = language.value === "zh" ? "zh-CN" : "en";
  try { localStorage.setItem("totalview.language", language.value); } catch {}
}
document.documentElement.lang = initialLanguage === "zh" ? "zh-CN" : "en";
