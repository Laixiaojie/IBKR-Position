import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createRenderer, h, markRaw, nextTick, reactive } from 'vue';

// 用内存渲染器运行真实日历组件，验证焦点和指针事件的先后顺序，不能替代 iOS 真机测试。
const file = new URL('../src/components/DateRangePicker.vue', import.meta.url);
const { descriptor } = parse(readFileSync(file, 'utf8'));
const compiled = compileScript(descriptor, { id: 'date-picker-test', inlineTemplate: true }).content
  // 内存渲染器没有浏览器布局，保留下拉框的 props 和事件边界，验证日历自身的行为。
  .replace(/import SettingsSelect from ['"]\.\/SettingsSelect\.vue['"];/, `const SettingsSelect = 'settings-select';`)
  .replace(/from (['"])vue\1/g, `from '${import.meta.resolve('vue')}'`)
  .replace(/from (['"])\.\.\/([^'"]+)\1/g, (_, quote, path) => `from '${new URL(`../src/${path}`, import.meta.url).href}'`);
const initialDocument = globalThis.document;
globalThis.document = { documentElement: {} };
let Picker;
try { ({ default: Picker } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)); }
finally { globalThis.document = initialDocument; }

// 按文档顺序展开包含根节点的子树，供包含关系判断和焦点查找共用。
function descendants(node) { return [node, ...node.children.flatMap(descendants)]; }

// 只模拟日历及测试使用的选择器，例如已选且可用的日期按钮。
function matches(node, selector) {
  if (selector.startsWith('#')) return node.props.id === selector.slice(1);
  if (selector.includes('.day') && !String(node.props.class || '').split(' ').includes('day')) return false;
  if (selector.includes(':enabled') && node.props.disabled) return false;
  if (selector.includes('[aria-pressed="true"]') && !node.props['aria-pressed']) return false;
  const date = selector.match(/\[data-date="([^"]+)"\]/)?.[1];
  if (date && node.props['data-date'] !== date) return false;
  return true;
}
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.props = {}; this.parent = null; markRaw(this); }
  contains(node) { return descendants(this).includes(node); }
  querySelector(selector) { return descendants(this).find(node => matches(node, selector)); }
  // 先更新活动元素再派发事件，监听器读取到的就是新的焦点。
  focus() { document.activeElement = this; document.send('focusin', this); }
}

// 用响应式状态接收起止日期更新。卸载时恢复全局对象，隔离各用例的事件监听器。
function mount() {
  const previousDocument = globalThis.document, previousNode = globalThis.Node;
  const doc = new EventTarget();
  doc.body = new Element('body');
  doc.activeElement = doc.body;
  doc.send = (type, target) => {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: target });
    doc.dispatchEvent(event);
  };
  globalThis.document = doc;
  globalThis.Node = Element;
  const renderer = createRenderer({
    createElement: tag => new Element(tag), createText: text => Object.assign(new Element('#text'), { text }),
    createComment: text => Object.assign(new Element('#comment'), { text }),
    setText: (node, text) => { node.text = text; },
    setElementText: (node, text) => { node.children = []; node.text = text; },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] || null,
    patchProp: (node, key, old, value) => { node.props[key] = value; },
    insert(node, parent, anchor) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1);
      node.parent = parent;
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      if (index < 0) parent.children.push(node); else parent.children.splice(index, 0, node);
    },
    remove(node) { node.parent?.children.splice(node.parent.children.indexOf(node), 1); node.parent = null; }
  });
  const state = reactive({ from: '2026-11-09', to: '2026-12-09' });
  const app = renderer.createApp({ render: () => h(Picker, { ...state, max: '2026-12-09',
    'onUpdate:from': value => { state.from = value; }, 'onUpdate:to': value => { state.to = value; }
  }) });
  const container = new Element('main');
  app.mount(container);
  return { state, doc, find: selector => container.querySelector(selector),
    // detail 为 0 表示键盘触发；等待 Vue 完成更新后再断言焦点和面板状态。
    async click(node, detail = 1) { assert.ok(node); node.props.onClick({ detail, target: node }); await nextTick(); },
    cleanup() { app.unmount(); globalThis.document = previousDocument; globalThis.Node = previousNode; }
  };
}

test('touch selection survives focus returning to dialog/body and updates both dates', async () => {
  const ui = mount();
  try {
    await ui.click(ui.find('#report-start-date'));
    assert.equal(ui.doc.activeElement, ui.doc.body, 'touch opening must not force focus');
    ui.doc.send('focusin', ui.doc.body);
    await nextTick();
    assert.ok(ui.find('#report-date-calendar'), 'incidental focus must not dismiss the calendar');
    const start = ui.find('[data-date="2026-11-07"]');
    ui.doc.send('pointerdown', start);
    ui.doc.send('focusin', ui.doc.body);
    await nextTick();
    await ui.click(start);
    assert.equal(ui.state.from, '2026-11-07');
    assert.equal(ui.find('#report-date-calendar'), undefined);
    await ui.click(ui.find('#report-end-date'));
    assert.equal(ui.find('[data-date="2026-12-06"]').props.disabled, true);
    ui.doc.send('focusin', ui.doc.body);
    await nextTick();
    await ui.click(ui.find('[data-date="2026-12-08"]'));
    assert.equal(ui.state.to, '2026-12-08');
    assert.equal(ui.doc.activeElement, ui.doc.body);
  } finally { ui.cleanup(); }
});

test('month selection respects bounds and keeps the calendar open across incidental focus changes', async () => {
  const ui = mount();
  try {
    await ui.click(ui.find('#report-end-date'));
    const panel = ui.find('#report-date-calendar');
    const select = descendants(panel).find(node => node.tag === 'settings-select');
    assert.equal(select.props['model-value'], '2026-12');
    assert.deepEqual(select.props.options.filter(item => !item.disabled).map(item => item.value), ['2026-11', '2026-12']);
    ui.doc.send('pointerdown', select);
    ui.doc.send('focusin', ui.doc.body);
    await nextTick();
    select.props['onUpdate:modelValue']('2026-11');
    await nextTick();
    assert.ok(ui.find('#report-date-calendar'));
    assert.equal(ui.state.to, '2026-12-09', 'browsing a month should not commit a date');
    assert.equal(select.props['model-value'], '2026-11');
    await ui.click(ui.find('[data-date="2026-11-20"]'));
    assert.equal(ui.state.to, '2026-11-20');
  } finally { ui.cleanup(); }
});

test('range markers follow the current dates, including disabled weekends and a single-day range', async () => {
  const ui = mount();
  try {
    ui.state.to = '2026-11-16';
    await nextTick();
    await ui.click(ui.find('#report-end-date'));
    const day = date => ui.find(`[data-date="2026-11-${date}"]`).props;
    assert.match(day('09').class, /range-start/);
    assert.match(day('14').class, /in-range/);
    assert.equal(day('14').disabled, true);
    assert.match(day('16').class, /range-end/);
    assert.doesNotMatch(day('17').class, /in-range/);
    await ui.click(ui.find('[data-date="2026-11-09"]'));
    await ui.click(ui.find('#report-start-date'));
    assert.match(day('09').class, /range-start/);
    assert.match(day('09').class, /range-end/);
    assert.doesNotMatch(day('10').class, /in-range/);
  } finally { ui.cleanup(); }
});

test('keyboard opens with day focus; real outside pointer and explicit toggle still close', async () => {
  const ui = mount();
  try {
    await ui.click(ui.find('#report-end-date'), 0);
    assert.equal(ui.doc.activeElement.props['data-date'], '2026-12-09');
    await ui.click(ui.find('[data-date="2026-12-08"]'), 0);
    assert.equal(ui.doc.activeElement.props.id, 'report-end-date');
    await ui.click(ui.find('#report-start-date'));
    ui.doc.send('pointerdown', ui.doc.body);
    await nextTick();
    assert.equal(ui.find('#report-date-calendar'), undefined);
    await ui.click(ui.find('#report-end-date'));
    await ui.click(ui.find('#report-end-date'));
    assert.equal(ui.find('#report-date-calendar'), undefined);
  } finally { ui.cleanup(); }
});
