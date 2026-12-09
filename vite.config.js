import { createLogger, defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import { HttpsProxyAgent } from "https-proxy-agent";

export const proxy = {
  "/api": "http://127.0.0.1:8000",
  "^/ibkr-flex/(SendRequest|GetStatement)(\\?|$)": {
    target: "https://ndcdyn.interactivebrokers.com",
    changeOrigin: true,
    rewrite: path => path.replace(/^\/ibkr-flex/, "/AccountManagement/FlexWebService"),
    proxyTimeout: 30000,
    timeout: 35000
  },
  "^/fx-rates/latest(\\?|$)": {
    target: "https://api.frankfurter.dev",
    changeOrigin: true,
    rewrite: path => path.replace(/^\/fx-rates/, "/v1"),
    proxyTimeout: 30000,
    timeout: 35000
  }
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "FLEX_");
  const proxyUrl = env.FLEX_HTTPS_PROXY;
  const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;
  const configuredProxy = Object.fromEntries(Object.entries(proxy).map(([key, value]) =>
    [key, typeof value === "string" ? value : { ...value, agent }]
  ));
  // Vite includes the request URL in proxy errors; never log the Flex token.
  const logger = createLogger();
  const logError = logger.error.bind(logger);
  logger.error = (message, options) => logError(message.replace(/([?&]t=)[^&\s]+/gi, "$1[redacted]"), options);
  return {
    plugins: [vue()],
    customLogger: logger,
    server: { proxy: configuredProxy },
    preview: { proxy: configuredProxy }
  };
});
