export const sampleReport = {
  holdings: [
    { symbol: "AAPL", quantity: 120, markPrice: 351.5, positionValue: 42180, costBasisMoney: 39000, weight: 0.327 },
    { symbol: "NVDA", quantity: 38, markPrice: 959.47, positionValue: 36460, costBasisMoney: 28000, weight: 0.283 },
    { symbol: "TSLA", quantity: 64, markPrice: 389.06, positionValue: 24900, costBasisMoney: 27000, weight: 0.193 },
    { symbol: "MSFT", quantity: 55, markPrice: 461.82, positionValue: 25400, costBasisMoney: 23000, weight: 0.197 },
  ],
  cashBalances: [
    {"currencyPrimary": "BASE_SUMMARY", "netCashBalanceSLB": 123, "netCashBalanceSLBCommodities": 0, "netCashBalanceSLBSecurities": 123},
    {"currencyPrimary": "USD","netCashBalanceSLB": 123,"netCashBalanceSLBCommodities": 0,"netCashBalanceSLBSecurities": 123}],
  trades: [ {"dateTime": "2026-04-17;091111","quantity": -1,"side": "SELL","symbol": "GLD","tradeDate": "2026-04-17","tradePrice": 448.05}],
};
