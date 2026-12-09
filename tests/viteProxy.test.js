import test from "node:test";
import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "vite";
import { proxy } from "../vite.config.js";
import { fetchFrontendStatement } from "../src/flexClient.js";

test("Vite forwards raw responses and query parameters for frontend parsing", async () => {
  const received = [];
  const raw = "CurrencyPrimary|NetCashBalanceSLB\nBASE_SUMMARY|50\nSymbol|Quantity|PositionValue\nAAA|2|100\n";
  const upstream = createHttpServer((req, res) => {
    received.push(new URL(req.url, "http://upstream.test"));
    res.setHeader("Content-Type", "text/plain");
    res.end(req.url.startsWith("/v1/latest") ? '{"rates":{"CNY":7.2}}' :
      req.url.includes("SendRequest") ? "<Status>Success</Status><ReferenceCode>987</ReferenceCode>" : raw);
  });
  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
  let vite;
  try {
    const target = `http://127.0.0.1:${upstream.address().port}`;
    // Replace only upstream hosts; exercise the actual configured matchers/rewrites.
    const localProxy = Object.fromEntries(Object.entries(proxy).filter(([, value]) => typeof value === "object")
      .map(([key, value]) => [key, { ...value, target }]));
    vite = await createServer({ configFile: false, logLevel: "silent", server: {
      host: "127.0.0.1", port: 0, proxy: localProxy, watch: null
    } });
    await vite.listen();
    const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
    const report = await fetchFrontendStatement({ token: "test&token", queryId: "123" }, {
      fetcher: (url, options) => fetch(origin + url, options), wait: async () => {}
    });
    assert.equal(report.rawStatement, raw);
    assert.equal(report.holdings[0].positionValue, 100);
    assert.equal(received[0].pathname, "/AccountManagement/FlexWebService/SendRequest");
    assert.equal(received[1].pathname, "/AccountManagement/FlexWebService/GetStatement");
    assert.equal(received[0].searchParams.get("t"), "test&token");
    assert.equal(received[1].searchParams.get("q"), "987");
    const rates = await fetch(origin + "/fx-rates/latest?base=USD&symbols=CNY").then(response => response.json());
    assert.equal(rates.rates.CNY, 7.2);
    assert.equal(received[2].pathname, "/v1/latest");
    assert.equal(received[2].searchParams.get("symbols"), "CNY");
  } finally {
    if (vite) await vite.close();
    upstream.closeAllConnections();
    await new Promise(resolve => upstream.close(resolve));
  }
});
