const IBKR_BASE = 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/';
const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY';
const BODY_LIMIT = 4096;

async function readParameters(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return null;
  if (!request.body || Number(request.headers.get('content-length')) > BODY_LIMIT) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

function validDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{8}$/.test(value)) return false;
  const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso;
}

// The Worker only forwards bytes. Parsing, polling and history live in the browser.
export async function forwardRequest(request, env = {}, fetcher = fetch) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  const headers = new Headers({
    'Cache-Control': 'no-store', 'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8'
  });
  const reply = (text, status) => new Response(text, { status, headers });
  if (origin && allowed.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
  if (url.pathname === '/health' && request.method === 'GET' && !url.search) return reply('ok', 200);
  if (!origin || !allowed.includes(origin)) return reply('Origin not allowed', 403);

  const endpoint = url.pathname.match(/^\/ibkr-flex\/(SendRequest|GetStatement)$/)?.[1];
  const isFx = url.pathname === '/fx-rates/latest';
  if (!endpoint && !isFx) return reply('Not found', 404);
  // No caller-supplied hosts, query strings or redirects can reach another service.
  if (url.search) return reply('Query parameters not allowed', 400);
  const method = isFx ? 'GET' : 'POST';
  if (request.method === 'OPTIONS') {
    const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') || '')
      .toLowerCase().split(',').map(value => value.trim()).filter(Boolean);
    if (request.headers.get('Access-Control-Request-Method') !== method
      || requestedHeaders.some(value => value !== 'content-type')) return reply('Preflight rejected', 403);
    headers.set('Access-Control-Allow-Methods', method);
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    return reply(null, 204);
  }
  if (request.method !== method) { headers.set('Allow', method); return reply('Method not allowed', 405); }

  let upstream = FX_URL;
  if (endpoint) {
    let params;
    try { params = await readParameters(request); } catch { return reply('Invalid request', 400); }
    const keys = endpoint === 'SendRequest' ? ['t', 'q', 'v', 'fd', 'td'] : ['t', 'q', 'v'];
    if (!params || typeof params !== 'object' || Array.isArray(params)
      || Object.keys(params).some(key => !keys.includes(key))
      || !['t', 'q'].every(key => typeof params[key] === 'string' && /^[0-9]{1,128}$/.test(params[key]))
      || params.v !== '3'
      || (endpoint === 'SendRequest' && (!validDate(params.fd) || !validDate(params.td) || params.fd > params.td))) {
      return reply('Invalid request', 400);
    }
    upstream = `${IBKR_BASE}${endpoint}?${new URLSearchParams(params)}`;
  }
  try {
    const response = await fetcher(upstream, {
      method: 'GET', redirect: 'manual', cache: 'no-store',
      // IBKR requires a technology/version User-Agent for programmatic access.
      headers: { Accept: isFx ? 'application/json' : 'text/plain, application/xml', 'User-Agent': 'Cloudflare-Workers/1.0' },
      signal: AbortSignal.timeout(25000)
    });
    if (!response.ok) {
      console.warn(JSON.stringify({ event: 'proxy_upstream_error', service: isFx ? 'fx' : 'ibkr', status: response.status }));
      await response.body?.cancel();
      return reply('Upstream unavailable', 502);
    }
    headers.set('Content-Type', isFx ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8');
    return new Response(response.body, { status: 200, headers });
  } catch (error) {
    // Fetch errors may include the upstream URL and token. Never return or log them.
    console.warn(JSON.stringify({ event: 'proxy_upstream_error', service: isFx ? 'fx' : 'ibkr',
      reason: ['TimeoutError', 'AbortError'].includes(error?.name) ? 'timeout' : 'network' }));
    return reply('Upstream unavailable', 502);
  }
}

export default { fetch(request, env) { return forwardRequest(request, env); } };
