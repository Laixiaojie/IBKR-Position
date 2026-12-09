// Public service URL only. Never put IBKR credentials in Vite environment variables.
export const proxyOrigin = (import.meta.env?.VITE_FLEX_PROXY_URL
  || 'https://ibkr-position.rain-streetjj.workers.dev').replace(/\/+$/, '');
