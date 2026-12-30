// 此处只配置公开的服务地址。前端可读取的 Vite 环境变量中不得存放 IBKR 凭据。
// 去掉末尾斜杠，调用方可直接拼接以 /ibkr-flex/ 开头的路径。
export const proxyOrigin = (import.meta.env?.VITE_FLEX_PROXY_URL
  || 'https://ibkr-position.rain-streetjj.workers.dev').replace(/\/+$/, '');
