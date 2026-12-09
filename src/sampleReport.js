import { portfolioEquity } from "./equityHistory.js";

// Illustrative data only. Replaced after a successful manual Flex query.
export const sampleReport = {
  toDate: "20261203",
  fromDate: "20261103",
  holdings: [
    { symbol: "AAPL", quantity: 120, markPrice: 351.5, positionValue: 42180, costBasisMoney: 39000, fifoPnlUnrealized: 3180 },
    { symbol: "NVDA", quantity: 38, markPrice: 959.47, positionValue: 36459.86, costBasisMoney: 28000, fifoPnlUnrealized: 8459.86 },
    { symbol: "MSFT", quantity: 55, markPrice: 461.82, positionValue: 25400.10, costBasisMoney: 23000, fifoPnlUnrealized: 2400.10 },
    { symbol: "TSLA", quantity: 64, markPrice: 389.06, positionValue: 24899.84, costBasisMoney: 27000, fifoPnlUnrealized: -2100.16 },
    { symbol: "GLD", quantity: 24, markPrice: 342.82, positionValue: 8227.68, costBasisMoney: 8900, fifoPnlUnrealized: -672.32 },
    { symbol: "QQQ", quantity: 10, markPrice: 672.16, positionValue: 6721.60, costBasisMoney: 6400, fifoPnlUnrealized: 321.60 },
  ],
  cashBalances: [
    { currencyPrimary: "BASE_SUMMARY", netCashBalanceSLB: 8642.50, netCashBalanceSLBSecurities: 8642.50, netCashBalanceSLBCommodities: 0 },
    { currencyPrimary: "USD", netCashBalanceSLB: 8642.50, netCashBalanceSLBSecurities: 8642.50, netCashBalanceSLBCommodities: 0 }
  ],
  trades: [
    { side: "BUY", symbol: "AAPL", tradeDate: "2026-12-03", dateTime: "20261203;143205", tradePrice: 351.50, quantity: 10, ibCommission: -1, proceeds: -3515, weight: 0.024 },
    { side: "SELL", symbol: "TSLA", tradeDate: "2026-12-02", dateTime: "20261202;101518", tradePrice: 389.06, quantity: -4, ibCommission: -1, proceeds: 1556.24, weight: 0.011 },
    { side: "BUY", symbol: "QQQ", tradeDate: "2026-12-01", dateTime: "20261201;112040", tradePrice: 672.16, quantity: 2, ibCommission: -1, proceeds: -1344.32, weight: 0.009 },
    { side: "BUY", symbol: "NVDA", tradeDate: "2026-11-28", dateTime: "20261128;153008", tradePrice: 959.47, quantity: 3, ibCommission: -1, proceeds: -2878.41, weight: 0.020 },
    { side: "SELL", symbol: "GLD", tradeDate: "2026-11-26", dateTime: "20261126;094501", tradePrice: 342.82, quantity: -2, ibCommission: -1, proceeds: 685.64, weight: 0.005 },
    { side: "BUY", symbol: "MSFT", tradeDate: "2026-11-24", dateTime: "20261124;135210", tradePrice: 461.82, quantity: 5, ibCommission: -1, proceeds: -2309.10, weight: 0.016 }
  ]
};

// Deterministic example, never persisted alongside real query history.
const sampleEnd = Date.UTC(2026, 11, 3);
const sampleEquity = portfolioEquity(sampleReport);
const wave = day => Math.sin(day * .55) * 950 + Math.cos(day * .21) * 1450 + Math.sin(day * 1.7) * 330;
export const sampleEquityHistory = Array.from({ length: 60 }, (_, day) => ({
  date: new Date(sampleEnd - (59 - day) * 86400000).toISOString().slice(0, 10),
  value: Math.round((sampleEquity - (59 - day) * 185 + wave(day) - wave(59)) * 100) / 100
}));
