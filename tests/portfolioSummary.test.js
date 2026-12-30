import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createSSRApp, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';

// 渲染真实摘要和两个子组件，覆盖不支持动画时的文本、金额单位和隐私状态。
function componentUrl(name) {
  const file = new URL(`../src/components/${name}.vue`, import.meta.url);
  const { descriptor } = parse(readFileSync(file, 'utf8'));
  const code = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/from (['"])([^'"]+)\1/g, (_, quote, path) => {
      if (path.endsWith('.vue')) return `from '${componentUrl(path.slice(2, -4))}'`;
      return `from '${path.startsWith('.') ? new URL(path, file).href : import.meta.resolve(path)}'`;
    });
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
const previous = globalThis.document;
globalThis.document = { documentElement: {} };
let Summary;
try { ({ default: Summary } = await import(componentUrl('PortfolioSummary'))); }
finally { globalThis.document = previous; }

function render(cashBalances, settings = {}) {
  const app = createSSRApp(Summary, {
    report: { toDate: '20261229', holdings: [], cashBalances },
    excludedCurrencies: ['HKD'], trendDays: 5, fxRate: 7, costFxRate: 6.5,
    history: settings.history ?? []
  });
  app.provide('displayCurrency', ref('CNY'));
  app.provide('displayFxRate', ref(7));
  app.provide('numbersHidden', ref(!!settings.hidden));
  app.provide('replaceNumbers', ref(!!settings.replace));
  return renderToString(app);
}

test('排除港币后净值和当日盈亏只换算一次，汇兑盈亏不重复乘汇率', async () => {
  const html = await render([{ currencyPrimary: 'USD', netCashBalanceSLB: 100 },
    { currencyPrimary: 'HKD', netCashBalanceSLB: 780, fxRateToBase: 0.125 }],
  { history: [{ date: '2026-12-28', value: 80 }] });
  assert.match(html, /¥\s700\.00/);
  assert.match(html, /\+¥140\.00/);
  assert.match(html, /\+50</);
  assert.match(html, /trend-line/);
});

test('保留排除设置时，空报表不补零点，明确的零余额保留零点', async () => {
  const empty = await render([]);
  assert.match(empty, /trend-empty/);
  assert.doesNotMatch(empty, /trend-dot/);
  const zero = await render([{ currencyPrimary: 'USD', netCashBalanceSLB: 0 }]);
  assert.match(zero, /¥\s0\.00/);
  assert.match(zero, /trend-dot/);
});

test('隐私和替代数字模式均不在金额组件中保留真实数值', async () => {
  const cash = [{ currencyPrimary: 'USD', netCashBalanceSLB: 100 }];
  const hidden = await render(cash, { hidden: true });
  assert.match(hidden, /\*{4}/);
  assert.doesNotMatch(hidden, /700\.00|\+50<|number-flow-vue/);
  const demo = await render(cash, { replace: true });
  assert.match(demo, /¥\s12,345\.67/);
  assert.doesNotMatch(demo, /700\.00|\+50<|number-flow-vue/);
});
