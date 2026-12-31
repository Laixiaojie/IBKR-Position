import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createRenderer, h, markRaw, nextTick, reactive, ref } from 'vue';
import { parseStatement } from '../src/flexClient.js';

// 递归编译持仓组件和仓位图子组件，改写导入路径，让 Node 直接加载真实的模板事件绑定。
function componentUrl(name) {
  const file = new URL(`../src/components/${name}.vue`, import.meta.url);
  const { descriptor } = parse(readFileSync(file, 'utf8'));
  const compiled = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/from (['"])(vue|@number-flow\/vue)\1/g, (_, quote, pkg) => `from '${import.meta.resolve(pkg)}'`)
    .replace(/from (['"])\.\.\/([^'"]+)\1/g, (_, quote, path) => `from '${new URL(`../src/${path}`, import.meta.url).href}'`)
    .replace(/from (['"])\.\/(\w+)\.vue\1/g, (_, quote, child) => `from '${componentUrl(child)}'`);
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
}
const previousDocument = globalThis.document;
globalThis.document = { documentElement: {} };
let Holdings;
try { ({ default: Holdings } = await import(componentUrl('HoldingsGrid'))); }
finally { globalThis.document = previousDocument; }

// 用可控的尺寸和动画时钟挂载轮播。读写计数能反映布局开销，但不代表 iOS 真机的渲染性能。
function mount({ reducedMotion = false } = {}) {
  const metrics = { layoutReads: 0, scrollReads: 0, writes: 0 };
  let cardWidth = 100, slots = 2.5;
  class Element {
    constructor(tag) {
      Object.assign(this, { tag, childNodes: [], props: {}, parent: null, scroll: 0, captures: new Set() });
      markRaw(this);
    }
    get children() { return this.childNodes.filter(node => !node.tag.startsWith('#')); }
    get textContent() { return this.tag === '#comment' ? '' : this.text ?? this.childNodes.map(node => node.textContent).join(''); }
    get firstElementChild() { return this.children[0]; }
    get clientWidth() { metrics.layoutReads++; return cardWidth * slots + 24; }
    get scrollWidth() { metrics.layoutReads++; return this.children.length * (cardWidth + 12) - 12; }
    get scrollLeft() { metrics.scrollReads++; return this.scroll; }
    set scrollLeft(value) { metrics.writes++; this.scroll = Math.max(0, Math.min(value, this.children.length * (cardWidth + 12) - 12 - (cardWidth * 2.5 + 24))); }
    getBoundingClientRect() {
      metrics.layoutReads++;
      return { left: this.parent.children.indexOf(this) * (cardWidth + 12) - this.parent.scroll, width: cardWidth };
    }
    matches() { return false; }
    setPointerCapture(id) { this.captures.add(id); }
    hasPointerCapture(id) { return this.captures.has(id); }
    // 模拟释放捕获后的事件，检查组件再次收到通知时能否正确结束拖动。
    releasePointerCapture(id) {
      this.captures.delete(id);
      this.props.onLostpointercapture?.({ type: 'lostpointercapture', pointerId: id });
    }
  }
  const win = new EventTarget();
  win.matchMedia = () => ({ matches: reducedMotion });
  const doc = new EventTarget();
  doc.hidden = false;
  doc.querySelector = () => null;
  const frames = new Map();
  let frameId = 0, time = 0, resizeObserver;
  const globals = {
    window: win, document: doc,
    requestAnimationFrame: fn => { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
    IntersectionObserver: class { constructor(fn) { this.fn = fn; } observe() { this.fn([{ isIntersecting: true }]); } unobserve() {} disconnect() {} },
    ResizeObserver: class { constructor(fn) { this.fn = fn; resizeObserver = this; } observe() {} disconnect() {} }
  };
  const saved = Object.fromEntries(Object.keys(globals).map(key => [key, globalThis[key]]));
  Object.assign(globalThis, globals);
  const renderer = createRenderer({
    createElement: tag => new Element(tag),
    createText: text => Object.assign(new Element('#text'), { text }),
    createComment: text => Object.assign(new Element('#comment'), { text }),
    setText: (node, text) => { node.text = text; },
    setElementText: (node, text) => { node.childNodes = []; node.text = text; },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.childNodes[node.parent.childNodes.indexOf(node) + 1] || null,
    patchProp: (node, key, old, value) => { node.props[key] = value; },
    insert(node, parent, anchor) {
      if (node.parent) node.parent.childNodes.splice(node.parent.childNodes.indexOf(node), 1);
      node.parent = parent;
      const index = anchor ? parent.childNodes.indexOf(anchor) : -1;
      if (index < 0) parent.childNodes.push(node); else parent.childNodes.splice(index, 0, node);
    },
    remove(node) { node.parent?.childNodes.splice(node.parent.childNodes.indexOf(node), 1); node.parent = null; }
  });
  const state = reactive({ holdings: [
    { symbol: 'AAA', positionValue: 100 }, { symbol: 'BBB', positionValue: 200 }
  ], cashBalances: [{ currencyPrimary: 'USD', netCashBalanceSLB: 0 }] });
  const app = renderer.createApp({ render: () => h(Holdings, state) });
  const numbersHidden = ref(false);
  const replaceNumbers = ref(false);
  const currency = ref('USD');
  app.provide('displayCurrency', currency);
  app.provide('displayFxRate', ref(7));
  app.provide('replaceNumbers', replaceNumbers);
  app.provide('numbersHidden', numbersHidden);
  const container = new Element('main');
  app.mount(container);
  const track = container.children.find(node => node.tag === 'section');
  const pointer = (x, extra = {}) => ({ isPrimary: true, button: 0, pointerId: 1, pointerType: 'touch', clientX: x, ...extra });
  const touch = (x, y = 0, identifier = 0) => ({ identifier, clientX: x, clientY: y });
  // 返回原事件，供用例检查组件是否只在可接管的横向拖动中阻止默认行为。
  function touchMove(x, y = 0, cancelable = true) {
    const event = new Event('touchmove', { cancelable });
    Object.assign(event, { touches: [touch(x, y)] });
    track.props.onTouchmove?.(event);
    return event;
  }
  // 从窗口或文档派发事件，覆盖手指在轮播外抬起、窗口失焦和页面隐藏等情况。
  function send(type, fields = {}, target = win) {
    const event = new Event(type);
    Object.assign(event, fields);
    target.dispatchEvent(event);
  }
  // 每次只运行帧开始前已排队的回调；回调里新申请的动画留给下一帧。
  function step() {
    time += 16;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(fn => fn(time));
  }
  step(); // 先应用初始测量结果，避免把初始化滚动计入手势开销。
  return {
    track, metrics, state, frames, step, numbersHidden, replaceNumbers, currency,
    // down 模拟同一手势同时产生指针和触摸事件，touchDown 则只派发触摸事件。
    down(x = 100) { track.props.onPointerdown(pointer(x)); track.props.onTouchstartPassive({ type: 'touchstart', touches: [touch(x)] }); },
    touchDown(x = 100) { track.props.onTouchstartPassive({ type: 'touchstart', touches: [touch(x)] }); },
    touchMove,
    move(x, y = 0) { track.props.onPointermove(pointer(x)); return touchMove(x, y); },
    up() { send('pointerup', pointer(0)); send('touchend', { touches: [] }); },
    cancel() { send('pointercancel', pointer(0)); },
    mouseDown(x = 100) { track.props.onPointerdown(pointer(x, { pointerType: 'mouse' })); },
    mouseMove(x) { track.props.onPointermove(pointer(x, { pointerType: 'mouse' })); },
    mouseUp() { send('pointerup', pointer(0, { pointerType: 'mouse' })); },
    // count 指事件发生后仍留在屏幕上的手指数，可模拟双指缩放后逐个松手。
    touches(count, type = 'touchend') {
      const fields = { touches: Array.from({ length: count }, (_, index) => touch(100, 0, index)) };
      if (type === 'touchstart') track.props.onTouchstartPassive({ type, ...fields });
      else send(type, fields);
    },
    resize(width, capacity = slots) { cardWidth = width; slots = capacity; resizeObserver.fn(); },
    blur() { send('blur'); },
    hide() { doc.hidden = true; send('visibilitychange', {}, doc); },
    cleanup() { app.unmount(); Object.assign(globalThis, saved); }
  };
}

test('allocation styles switch every card without moving the carousel or revealing masked values', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    const buttons = ui.track.parent.children[0].children.filter(el => el.tag === 'button');
    assert.equal(buttons.length, 2);
    const [button] = buttons;
    assert.equal(button.props.class, 'icon-button');
    const gauges = ui.track.children.map(card => card.children.find(el => el.props.class === 'allocation-gauge'));
    assert.deepEqual(gauges.map(g => g.props['aria-label']),
      ['持仓占比 66.7%', '持仓占比 33.3%', '持仓占比 0.0%', '持仓占比 66.7%', '持仓占比 33.3%', '持仓占比 0.0%']);
    ui.mouseDown(); ui.mouseMove(70); ui.step(); ui.mouseUp();
    ui.numbersHidden.value = true;
    for (const [i, style] of ['peak', 'ruler', 'level', 'peak'].entries()) {
      if (i) button.props.onClick();
      await nextTick(); ui.step();
      assert.ok(button.props['aria-label'].includes(['点阵尖峰', '标尺游标', '点阵水位'][i % 3]));
      assert.equal(ui.track.scroll, 30);
      for (const gauge of gauges) {
        assert.equal(gauge.firstElementChild.props.class, `allocation-${style}`);
        assert.equal(gauge.props['aria-label'], '持仓占比 ****');
        const text = node => node.tag === 'text' ? node.text : node.children.map(text).join('');
        assert.equal(text(gauge), '****');
      }
    }
  } finally { ui.cleanup(); }
});

test('切换到平铺后结束拖动并移除轮播副本，调整宽度和更新数据不重启轮播，切回后恢复', async () => {
  const ui = mount();
  try {
    const [, layout] = ui.track.parent.children[0].children.filter(el => el.tag === 'button');
    assert.equal(layout.props['aria-label'], '切换为平铺');
    ui.mouseDown(); ui.mouseMove(65); ui.step();
    assert.equal(ui.track.scroll, 35);
    layout.props.onClick();
    await nextTick();
    assert.equal(layout.props['aria-label'], '切换为横向轮播');
    assert.equal(ui.track.props.class, 'position-grid');
    assert.equal(ui.track.props.tabindex, undefined);
    assert.equal(ui.track.props['aria-roledescription'], undefined);
    assert.equal(ui.track.captures.size, 0);
    assert.equal(ui.track.scroll, 0);
    assert.equal(ui.track.children.length, 3);
    assert.equal(ui.frames.size, 0);
    ui.resize(140, 2);
    ui.state.holdings.push({ symbol: 'CCC', positionValue: 150 });
    await nextTick();
    assert.deepEqual(ui.track.children.map(card => card.firstElementChild.firstElementChild.text), ['BBB', 'CCC', 'AAA', 'USD']);
    ui.down(); assert.equal(ui.move(50).defaultPrevented, false); ui.up(); ui.step();
    assert.equal(ui.track.scroll, 0);
    assert.equal(ui.frames.size, 0);
    layout.props.onClick();
    await nextTick(); ui.step();
    assert.equal(ui.track.children.length, 8);
    assert.equal(ui.track.props.tabindex, 0);
    ui.step();
    assert.ok(ui.track.scroll > 0);
  } finally { ui.cleanup(); }
});

test('替代数字只用于已存在的字段，不修改原始持仓或补造现金卡片', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.state.cashBalances = [];
    ui.state.holdings = [{ symbol: 'AAA', positionValue: 300, quantity: 89, fifoPnlUnrealized: -55 }];
    await nextTick();
    const find = name => ui.track.firstElementChild.children.find(el => el.props.class === name);
    const profit = () => find('holding-totals').children[1].textContent;
    assert.equal(profit(), '-$55.00');
    ui.replaceNumbers.value = true;
    await nextTick();
    assert.equal(ui.track.children.length, 1);
    assert.equal(profit(), '-$123.45');
    assert.equal(find('holding-totals').children[2].text, '—');
    assert.equal(find('allocation-gauge').props['aria-label'], '持仓占比 34.5%');
    assert.equal(ui.state.holdings[0].fifoPnlUnrealized, -55);
    ui.numbersHidden.value = true;
    await nextTick();
    assert.equal(profit(), '****');
    ui.numbersHidden.value = false;
    ui.replaceNumbers.value = false;
    await nextTick();
    assert.equal(profit(), '-$55.00');
    ui.state.holdings = [];
    ui.replaceNumbers.value = true;
    await nextTick();
    assert.equal(ui.track.children.length, 0);
  } finally { ui.cleanup(); }
});

test('外币现金按原币显示，持仓占比只使用本位币金额，汇总行和零外币不出卡', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.state.cashBalances = parseStatement(`CurrencyPrimary|NetCashBalanceSLB|FXRateToBase
BASE_SUMMARY|100|
HKD|400|0.125
USD|60|1
EUR|-8|
JPY|0|
GBP||`).cashBalances;
    await nextTick();
    const cards = ui.track.children.filter(card => !card.props['aria-hidden']);
    const amount = card => card.children[1].children[1].textContent;
    const allocation = card => card.children.find(el => el.tag === 'svg')?.props['aria-label'];
    assert.deepEqual(cards.map(card => card.firstElementChild.firstElementChild.text), ['BBB', 'AAA', 'USD', 'HKD', 'EUR']);
    assert.deepEqual(cards.slice(2).map(amount), ['$60.00', '$400.00', '-€8.00']);
    assert.deepEqual(cards.map(allocation), ['持仓占比 50.0%', '持仓占比 25.0%', '持仓占比 15.0%', '持仓占比 12.5%', '持仓占比 -2.5%']);
    assert.notEqual(cards[3].props.style['--cash-hue'], cards[4].props.style['--cash-hue']);
    ui.state.cashBalances[1].fxRateToBase = null;
    ui.replaceNumbers.value = true;
    await nextTick();
    assert.equal(allocation(cards[3]), undefined);
    assert.equal(amount(cards[4]), '-€1,234.56');
    ui.numbersHidden.value = true;
    await nextTick();
    assert.equal(amount(cards[4]), '****');
  } finally { ui.cleanup(); }
});

test('港币卡用 HKD/CNY 直兑人民币，切回美元或缺少直兑报价时显示原币余额', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.state.holdings = [];
    ui.state.cashBalances = [{ currencyPrimary: 'HKD', netCashBalanceSLB: 780 }];
    ui.state.quotes = {
      'USD/CNY': { rate: 7.2, date: '2026-12-29' },
      'USD/HKD': { rate: 7.8, date: '2026-12-28' },
      'HKD/CNY': { rate: .85134, date: '2026-12-29' }
    };
    await nextTick();
    const totals = ui.track.firstElementChild.children[1];
    const price = () => totals.children.find(node => node.props.class === 'cash-rate');
    const balance = () => totals.children[1].textContent;
    assert.equal(balance(), '$780.00');
    assert.equal(price().text, 'USD/HKD 7.8');
    assert.equal(price().props.title, 'Frankfurter · 2026-12-28');
    ui.currency.value = 'CNY';
    await nextTick();
    assert.equal(price().text, 'HKD/CNY 0.85134');
    assert.equal(price().props.title, 'Frankfurter · 2026-12-29');
    assert.equal(balance(), '¥664.05');
    assert.equal(ui.state.cashBalances[0].netCashBalanceSLB, 780);
    ui.currency.value = 'USD';
    await nextTick();
    assert.equal(balance(), '$780.00');
    ui.currency.value = 'CNY';
    ui.replaceNumbers.value = true;
    await nextTick();
    assert.equal(balance(), '¥1,234.56');
    assert.equal(price().text, 'HKD/CNY 0.89123');
    ui.numbersHidden.value = true;
    await nextTick();
    assert.equal(balance(), '****');
    assert.equal(price().text, 'HKD/CNY ****');
    assert.equal(price().props.title, 'Frankfurter · ****');
    ui.numbersHidden.value = false;
    ui.replaceNumbers.value = false;
    ui.state.quotes['HKD/CNY'] = null;
    await nextTick();
    assert.equal(price(), undefined);
    assert.equal(balance(), '$780.00');
  } finally { ui.cleanup(); }
});

test('卡片金额和轮播副本同步换汇，隐私模式同时遮住盈亏、成本、收盘价和现金', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.state.holdings = [{ symbol: 'AAA', positionValue: 100, fifoPnlUnrealized: 5, costBasisPrice: 9.5, markPrice: 10 }];
    ui.state.cashBalances = [{ currencyPrimary: 'USD', netCashBalanceSLB: 40 }, { currencyPrimary: 'HKD', netCashBalanceSLB: 80 }];
    await nextTick(); ui.step();
    const amounts = () => ui.track.children.map(card => card.children[1].children[1].textContent);
    const prices = () => ui.track.firstElementChild.children[2].children.map(el => el.firstElementChild.textContent);
    assert.deepEqual(amounts().slice(0, 3), ['+$5.00', '$40.00', '$80.00']);
    assert.deepEqual(prices(), ['$9.50', '$10.00']);
    ui.currency.value = 'CNY';
    await nextTick();
    assert.deepEqual(amounts(), ['+¥35.00', '¥280.00', '$80.00', '+¥35.00', '¥280.00', '$80.00']);
    ui.state.quotes = { 'HKD/CNY': { rate: .92 } };
    await nextTick();
    assert.deepEqual(amounts(), ['+¥35.00', '¥280.00', '¥73.60', '+¥35.00', '¥280.00', '¥73.60']);
    assert.deepEqual(prices(), ['¥66.50', '¥70.00']);
    ui.replaceNumbers.value = true;
    await nextTick();
    assert.deepEqual(prices(), ['¥123.45', '¥234.56']);
    ui.numbersHidden.value = true;
    await nextTick();
    assert.deepEqual(amounts(), Array(6).fill('****'));
    assert.deepEqual(prices(), ['****', '****']);
  } finally { ui.cleanup(); }
});

test('现金开关只出现在币种卡，轮播副本同步且不重置滚动位置或持仓占比', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.state.cashBalances = parseStatement(`CurrencyPrimary|NetCashBalanceSLB|FXRateToBase
USD|50|1
HKD|400|0.125`).cashBalances;
    ui.state.onToggleCash = symbol => { ui.state.excludedCurrencies = [symbol]; };
    await nextTick(); ui.step();
    ui.mouseDown(); ui.mouseMove(70); ui.step(); ui.mouseUp();
    const switches = ui.track.children.flatMap(card => card.children.filter(node => node.props.role === 'switch'));
    assert.equal(switches.length, 4);
    const [usd, hkd, , copy] = switches;
    assert.equal(hkd.props['aria-checked'], true);
    assert.match(hkd.firstElementChild.props.class, /lucide-circle-check/);
    assert.equal(copy.props.tabindex, -1);
    let stopped = false;
    hkd.props.onPointerdown({ stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    copy.props.onClick();
    await nextTick(); ui.step();
    assert.deepEqual(ui.state.excludedCurrencies, ['HKD']);
    assert.equal(usd.props['aria-checked'], true);
    assert.equal(hkd.props['aria-checked'], false);
    assert.equal(copy.props['aria-checked'], false);
    assert.match(hkd.firstElementChild.props.class, /lucide-circle-minus/);
    assert.equal(copy.firstElementChild.props.class, hkd.firstElementChild.props.class);
    assert.equal(ui.track.scroll, 30);
    assert.equal(hkd.parent.children.find(el => el.tag === 'svg').props['aria-label'], '持仓占比 12.5%');
    ui.state.excludedCurrencies = [];
    await nextTick();
    assert.equal(hkd.props['aria-checked'], true);
    assert.match(hkd.firstElementChild.props.class, /lucide-circle-check/);
  } finally { ui.cleanup(); }
});

test('high-frequency touch moves cause one scroll write per frame and no layout reads', () => {
  const ui = mount();
  try {
    ui.down();
    const before = { ...ui.metrics };
    for (let x = 99; x >= 70; x--) ui.move(x);
    assert.deepEqual(ui.metrics, before, 'pointermove must only update the pending position');
    ui.step();
    assert.equal(ui.track.scroll, 30);
    assert.equal(ui.metrics.writes - before.writes, 1);
    assert.equal(ui.metrics.layoutReads, before.layoutReads);
    assert.equal(ui.metrics.scrollReads, before.scrollReads);
    ui.step();
    assert.equal(ui.track.scroll, 30, 'held finger pauses autoplay');
    ui.move(60);
    ui.up();
    ui.step();
    assert.equal(ui.track.scroll, 40, 'release preserves the last unpainted move');
    ui.step();
    assert.ok(ui.track.scroll > 40, 'autoplay resumes from the final drag position');
  } finally { ui.cleanup(); }
});

test('dragging wraps repeatedly in either direction without hitting a clamped boundary', () => {
  const ui = mount();
  try {
    ui.down(100);
    ui.move(130); ui.step();
    assert.equal(ui.track.scroll, 306);
    ui.move(802); ui.step();
    assert.equal(ui.track.scroll, 306);
    ui.move(-602); ui.step();
    assert.equal(ui.track.scroll, 30);
  } finally { ui.cleanup(); }
});

test('vertical gestures stay native and keep autoplay paused until the finger leaves', () => {
  const ui = mount();
  try {
    ui.down();
    assert.equal(ui.move(98, 20).defaultPrevented, false);
    ui.cancel();
    assert.equal(ui.move(60, 40).defaultPrevented, false, 'direction remains vertical');
    ui.step(); ui.step();
    assert.equal(ui.track.scroll, 0, 'vertical page scrolling must not move the carousel');
    ui.touches(0);
    ui.step(); ui.step();
    assert.ok(ui.track.scroll > 0);
  } finally { ui.cleanup(); }
});

test('touch-only input pauses, drags both ways and resumes without pointer events', () => {
  const ui = mount();
  try {
    ui.touchDown(); ui.step(); ui.step();
    assert.equal(ui.track.scroll, 0);
    assert.equal(ui.touchMove(70).defaultPrevented, true);
    ui.step();
    assert.equal(ui.track.scroll, 30);
    ui.touchMove(130); ui.step();
    assert.equal(ui.track.scroll, 306);
    ui.touches(0); ui.step(); ui.step();
    assert.ok(ui.track.scroll > 306);
  } finally { ui.cleanup(); }
});

test('touch dragging survives cancelled pointer delivery without duplicate movement', () => {
  const ui = mount();
  try {
    ui.down(); ui.cancel();
    ui.touchMove(70); ui.step();
    assert.equal(ui.track.scroll, 30);
    ui.move(60); ui.step();
    assert.equal(ui.track.scroll, 40);
    assert.equal(ui.track.captures.size, 0, 'touch does not depend on pointer capture');
  } finally { ui.cleanup(); }
});

test('cancelled or browser-owned touch movement leaves the next drag usable', () => {
  const ui = mount();
  try {
    ui.touchDown(); ui.touchMove(70);
    ui.touches(0, 'touchcancel'); ui.step();
    assert.equal(ui.track.scroll, 0, 'cancelled touch must discard the queued move');
    ui.touchDown();
    ui.touchMove(60, 0, false); ui.step();
    assert.equal(ui.track.scroll, 0, 'do not compete with a non-cancelable browser gesture');
    ui.touches(0);
    ui.touchDown(); ui.touchMove(70); ui.step();
    assert.equal(ui.track.scroll, 30);
  } finally { ui.cleanup(); }
});

test('mouse input still uses captured pointer dragging and releases cleanly', () => {
  const ui = mount();
  try {
    ui.mouseDown();
    assert.equal(ui.track.captures.size, 1);
    ui.mouseMove(70); ui.step();
    assert.equal(ui.track.scroll, 30);
    ui.mouseUp(); ui.step(); ui.step();
    assert.equal(ui.track.captures.size, 0);
    assert.ok(ui.track.scroll > 30);
  } finally { ui.cleanup(); }
});

test('pinch/multi-touch stays paused until the last touch ends; blur clears a stuck drag', () => {
  const ui = mount();
  try {
    ui.down();
    ui.touches(2, 'touchstart');
    ui.move(20); ui.step();
    ui.touches(1); ui.step();
    assert.equal(ui.track.scroll, 0);
    ui.touches(0, 'touchcancel'); ui.step(); ui.step();
    assert.ok(ui.track.scroll > 0);
    ui.down(); ui.move(-100); ui.blur();
    const before = ui.track.scroll;
    ui.step(); ui.step();
    assert.ok(ui.track.scroll > before && ui.track.scroll < before + 1);
    ui.hide();
    const hidden = ui.track.scroll;
    ui.step(); ui.step();
    assert.equal(ui.track.scroll, hidden);
  } finally { ui.cleanup(); }
  assert.equal(ui.frames.size, 0, 'unmount cancels the animation loop');
});

test('resize rebases an active drag; replacing data resets to the new first card', async () => {
  const ui = mount();
  try {
    ui.down(); ui.move(80); ui.step();
    ui.resize(120); ui.step();
    ui.move(70); ui.step();
    assert.equal(ui.track.scroll, 30);
    ui.state.holdings = [{ symbol: 'NEW', positionValue: 400 }];
    await nextTick(); ui.step();
    assert.equal(ui.track.scroll, 0);
    ui.up(); ui.step(); ui.step();
    assert.equal(ui.track.scroll, 0, 'a short list should not autoplay');
  } finally { ui.cleanup(); }
});

test('reduced motion disables autoplay but still permits manual dragging', () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.step(); ui.step(); assert.equal(ui.track.scroll, 0);
    ui.down(); ui.move(75); ui.step(); ui.up(); ui.step(); ui.step();
    assert.equal(ui.track.scroll, 25);
  } finally { ui.cleanup(); }
});

test('a wider layout shows each position once, then resumes looping on narrow screens', async () => {
  const ui = mount();
  try {
    ui.resize(150, 5);
    await nextTick(); ui.step();
    assert.equal(ui.track.children.length, 3);
    assert.equal(ui.track.scroll, 0);
    assert.equal(ui.frames.size, 0, 'a static portfolio should not schedule animation frames');
    ui.resize(100, 2.5);
    await nextTick(); ui.step();
    assert.equal(ui.track.children.length, 6);
    ui.step();
    assert.ok(ui.track.scroll > 0);
  } finally { ui.cleanup(); }
});

test('zero FIFO profit wins over cost fallback and missing cost is not treated as zero', async () => {
  const ui = mount({ reducedMotion: true });
  try {
    ui.state.holdings = [
      { symbol: 'LOSS', positionValue: 350, costBasisMoney: '400', fifoPnlUnrealized: '' },
      { symbol: 'FLAT', positionValue: 500, costBasisMoney: 450, fifoPnlUnrealized: 0 },
      { symbol: 'MISSING', positionValue: 100, costBasisMoney: null }
    ];
    await nextTick();
    const values = card => card.children.find(node => node.props.class === 'holding-totals').children.map(node => node.textContent);
    const [flat, loss, missing] = ui.track.children;
    assert.deepEqual(values(flat), ['持仓盈亏', '+$0.00', '+0.0%']);
    assert.deepEqual(values(loss), ['持仓盈亏', '-$50.00', '-12.5%']);
    assert.deepEqual(values(missing), ['持仓盈亏', '—', '—']);
  } finally { ui.cleanup(); }
});
