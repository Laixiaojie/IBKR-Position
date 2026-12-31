import test from 'node:test';
import assert from 'node:assert/strict';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { componentUrl } from './componentUrl.js';

const previous = globalThis.document;
globalThis.document = { documentElement: { dataset: {} } };
let FlexSettings;
try { ({ default: FlexSettings } = await import(componentUrl('FlexSettings'))); }
finally { globalThis.document = previous; }

const render = (saved, setupOnly = false) => renderToString(createSSRApp(FlexSettings, {
  saved, setupOnly, costRate: 7.25, trendDays: 17, overviewPalette: 'redUp'
}));

test('连接弹窗只要求两项凭据，不展示报表与显示偏好', async () => {
  const html = await render({}, true);
  assert.match(html, /class="access-page"/);
  assert.match(html, /id="flex-token"[^>]*type="password"/);
  assert.match(html, /id="flex-query"/);
  assert.doesNotMatch(html, /report-start-date|cost-rate|trend-days|overview-palette|interface-language|id="appearance"/);
  assert.match(html, /<button type="submit"[^>]*disabled/);
});

test('完整设置默认折叠已有账户，保留报表、走势、外观与语言控件', async () => {
  const html = await render({ token: 'test-secret', queryId: 'test-query' });
  assert.match(html, /class="settings-drawer"/);
  assert.match(html, /class="account-toggle" aria-expanded="false"/);
  assert.doesNotMatch(html, /flex-token|flex-query|test-secret|test-query/);
  for (const id of ['report-start-date', 'report-end-date', 'cost-rate', 'trend-days', 'overview-palette', 'appearance', 'interface-language']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /17 天/);
  assert.doesNotMatch(html, /<button type="submit"[^>]*disabled/);
});

test('凭据不完整时从齿轮进入，账户展开并禁止保存', async () => {
  const html = await render({ token: '', queryId: 'test-query' });
  assert.match(html, /class="account-toggle" aria-expanded="true"/);
  assert.match(html, /id="flex-token"/);
  assert.match(html, /id="cost-rate"/);
  assert.match(html, /<button type="submit"[^>]*disabled/);
});
