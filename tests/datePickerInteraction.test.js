import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createRenderer, h, markRaw, nextTick, reactive } from 'vue';

// Exercise the real Vue component with an in-memory renderer. These tests model
// event ordering; they are not a substitute for physical iOS/WebKit testing.
const file = new URL('../src/components/DateRangePicker.vue', import.meta.url);
const { descriptor } = parse(readFileSync(file, 'utf8'));
const compiled = compileScript(descriptor, { id: 'date-picker-test', inlineTemplate: true }).content
  .replace(/from (['"])vue\1/g, `from '${import.meta.resolve('vue')}'`)
  .replace(/from (['"])\.\.\/([^'"]+)\1/g, (_, quote, path) => `from '${new URL(`../src/${path}`, import.meta.url).href}'`);
const initialDocument = globalThis.document;
globalThis.document = { documentElement: {} };
let Picker;
try { ({ default: Picker } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)); }
finally { globalThis.document = initialDocument; }

function descendants(node) { return [node, ...node.children.flatMap(descendants)]; }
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
  focus() { document.activeElement = this; document.send('focusin', this); }
}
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

test('native month selection stays open across incidental focus changes', async () => {
  const ui = mount();
  try {
    await ui.click(ui.find('#report-end-date'));
    const panel = ui.find('#report-date-calendar');
    const select = descendants(panel).find(node => node.tag === 'select');
    ui.doc.send('focusin', ui.doc.body);
    await nextTick();
    select.props.onChange({ target: { value: '2026-11' } });
    await nextTick();
    assert.ok(ui.find('#report-date-calendar'));
    await ui.click(ui.find('[data-date="2026-11-20"]'));
    assert.equal(ui.state.to, '2026-11-20');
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
