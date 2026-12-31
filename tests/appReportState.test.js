import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { saveReportCache } from '../src/reportCache.js';

// 编译真实的 App，只把子组件替换为名称标记。这样能检查首屏显示了哪些区域，无需运行弹窗、图表和轮播。
const { descriptor } = parse(readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8'));
const compiled = compileScript(descriptor, { id: 'app-report-test', inlineTemplate: true }).content
  .replace(/import (\w+) from "\.\/components\/[^"\n]+\.vue";/g,
    (_, name) => `const ${name} = '${name}';`)
  .replace(/from (['"])vue\1/g, `from '${import.meta.resolve('vue')}'`)
  .replace(/from (['"])\.\/([^'"]+)\1/g, (_, quote, path) => `from '${new URL(`../src/${path}`, import.meta.url).href}'`);
const previousDocument = globalThis.document;
globalThis.document = { documentElement: { dataset: {} } };
let App;
try { ({ default: App } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)); }
finally { globalThis.document = previousDocument; }

// 每个用例独立模拟本地存储，分别控制凭据和报表缓存是否存在。
function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

// 注入指定缓存后渲染首屏，记录所有请求，确保即使应用捕获了网络异常也能发现自动查询。
async function render(cache) {
  const previous = { localStorage: globalThis.localStorage, fetch: globalThis.fetch };
  let requests = 0;
  globalThis.localStorage = cache;
  globalThis.fetch = () => { requests++; throw new Error('Initial rendering must not fetch'); };
  try {
    const html = await renderToString(createSSRApp(App));
    assert.equal(requests, 0);
    return html;
  } finally { Object.assign(globalThis, previous); }
}

// 未查询时不渲染任何资产区域；这与查到一份零持仓的真实报表不同。
function noReport(html) {
  for (const component of ['PortfolioSummary', 'HoldingsGrid', 'TradeRecords']) assert.ok(!html.includes(component));
  assert.ok(html.includes('暂无报表数据'));
}
const realReport = { toDate: '20261209', fromDate: '20261208', holdings: [], cashBalances: [], trades: [] };
const credentials = JSON.stringify({ token: 'test-token', queryId: 'test-query' });

test('first visit shows account setup and no fabricated portfolio', async () => {
  const html = await render(storage());
  noReport(html);
  assert.match(html, /<FlexSettings[^>]*setup-only="true"/);
  assert.ok(html.includes('连接你的账户'));
});

test('设置入口在标题栏右侧，品牌不再作为按钮', async () => {
  const html = await render(storage());
  const header = html.match(/<header[\s\S]*?<\/header>/)[0];
  const [brand, actions] = header.split('class="header-actions"');
  assert.doesNotMatch(brand, /<button/);
  assert.match(actions, /<button[^>]*aria-haspopup="dialog"[^>]*aria-label="设置"/);
});

test('saved credentials without a report retain a manual query entry point', async () => {
  const cache = storage();
  cache.setItem('totalview.flexCredentials', credentials);
  const html = await render(cache);
  noReport(html);
  assert.ok(html.includes('查询报表'));
  assert.ok(!html.includes('FlexSettings'));
});

test('valid real cache restores the portfolio, including a zero-position report', async () => {
  const cache = storage();
  cache.setItem('totalview.flexCredentials', credentials);
  saveReportCache('test-query', realReport, {}, cache);
  const html = await render(cache);
  for (const component of ['PortfolioSummary', 'HoldingsGrid', 'TradeRecords']) assert.ok(html.includes(component));
  assert.ok(!html.includes('暂无报表数据'));
});

test('another query cache and corrupt cache cannot populate the current portfolio', async () => {
  const cache = storage();
  cache.setItem('totalview.flexCredentials', credentials);
  saveReportCache('other-query', realReport, { 'USD/CNY': { rate: 7.1 } }, cache);
  noReport(await render(cache));
  cache.setItem('totalview.latestReport.v1.test-query', '{');
  noReport(await render(cache));
});
