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
    history: settings.history ?? [], overviewPalette: settings.palette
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
  assert.match(empty, /data-palette="neutral"/);
  assert.match(empty, /trend-empty/);
  assert.doesNotMatch(empty, /trend-dot/);
  const zero = await render([{ currencyPrimary: 'USD', netCashBalanceSLB: 0 }]);
  assert.match(zero, /data-palette="neutral"/);
  assert.match(zero, /¥\s0\.00/);
  assert.match(zero, /trend-dot/);
});

test('概览按窗口内折线首尾定色，不受窗口外记录或当日反向涨跌影响', async () => {
  const cash = [{ currencyPrimary: 'USD', netCashBalanceSLB: 100 }];
  const series = values => values.map((value, i) => ({ date: `2026-12-${24 + i}`, value }));
  // 渲染时会补入 29 日的净值 100，最近五条从 25 日开始。
  const down = await render(cash, { history: series([50, 120, 105, 95, 90]) });
  assert.match(down, /data-palette="green"/);
  assert.match(down, /较期初\s*<b>-¥140\.00/);
  assert.match(down, /\+¥70\.00/);
  const up = await render(cash, { history: series([150, 80, 95, 105, 110]) });
  assert.match(up, /data-palette="red"/);
  assert.match(up, /较期初\s*<b>\+¥140\.00/);
  assert.match(up, /-¥70\.00/);
  const flat = await render(cash, { history: series([100, 120]) });
  assert.match(flat, /data-palette="neutral"/);
  assert.match(flat, /较期初\s*<b>\+¥0\.00/);
});

test('反向配色只交换涨跌色，固定配色不随走势变化', async () => {
  const cash = [{ currencyPrimary: 'USD', netCashBalanceSLB: 100 }];
  for (const [value, color] of [[80, 'green'], [100, 'neutral'], [120, 'red']]) {
    const history = [{ date: '2026-12-28', value }];
    const reversed = await render(cash, { history, palette: 'greenUp' });
    assert.ok(reversed.includes(`data-palette="${color}"`));
    const fixed = await render(cash, { history, palette: 'mono' });
    assert.match(fixed, /data-palette="mono"/);
  }
  assert.match(await render([], { palette: 'red' }), /data-palette="red"/);
});

test('走势变化按区间首尾换汇，和今日盈亏分开，缺失或隐藏时不泄露金额', async () => {
  const cash = [{ currencyPrimary: 'USD', netCashBalanceSLB: 100 }];
  const history = [{ date: '2026-12-25', value: 75 }, { date: '2026-12-28', value: 80 }];
  const html = await render(cash, { history });
  assert.match(html, /较期初\s*<b>\+¥175\.00/);
  assert.match(html, /\+¥140\.00/);
  assert.match(html, /trend-dots/);
  const hidden = await render(cash, { history, hidden: true });
  assert.doesNotMatch(hidden, /175\.00|12\.25|12\.28|12\.29/);
  assert.match(hidden, /<text[^>]*>\*{4}<\/text>/);
  const partial = await render(cash, { history: [...history, { date: '2026-12-27', value: null, securities: 15, cashByCurrency: { EUR: null } }] });
  assert.match(partial, /部分日期缺少币种明细或汇率/);
  assert.doesNotMatch(partial, /较期初/);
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
