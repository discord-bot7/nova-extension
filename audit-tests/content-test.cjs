const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const { webcrypto } = require('./helpers.cjs');
const source = fs.readFileSync('content.js', 'utf8');
const code = source.slice(source.indexOf('  function isAccessibleDocument'), source.indexOf('  function handleScrollPage'));
let elements = [], clicks = 0;
class Element {
  constructor(tag, type = '') { this.tagName = tag.toUpperCase(); this.type = type; this.nodeType = 1; this.attrs = { type }; this.value = ''; this.textContent = ''; this.innerText = ''; this.name = ''; this.id = ''; this.isConnected = true; this.ownerDocument = doc; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  closest() { return null; }
  matches() { return false; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { width: 100, height: 20 }; }
  scrollIntoView() {}
  focus() { if (this.onFocus) this.onFocus(); }
  dispatchEvent() {}
  click() { clicks++; }
}
class Input extends Element {}
class TextArea extends Element {}
const doc = { querySelectorAll() { return elements; }, querySelector() { return null; }, getElementById() { return null; } };
const ctx = vm.createContext({ document: doc, location: { href: 'https://example.test/', origin: 'https://example.test' },
  window: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }), HTMLInputElement: Input, HTMLTextAreaElement: TextArea },
  crypto: webcrypto, Event: class {}, InputEvent: class {}, detectSecurityObstacles: () => ({}), tagLiveVisualFractions: () => [], serializeMathNode: () => '' });
vm.runInContext(code, ctx);
const field = new Input('input', 'text'), pass = new Input('input', 'password'), button = new Element('button', 'submit');
field.value = 'PRIVATE'; pass.value = 'SECRET'; button.innerText = 'Submit';
elements = [field, pass, button];
let scan = ctx.scanInteractiveElements(0);
assert.equal(scan.elements[0].value, '');
assert.equal(scan.elements[1].value, '');
assert.equal(ctx.prepareAgentAction({ id: '3', kind: 'check' }).ok, false);
let prepared = ctx.prepareAgentAction({ id: '3', kind: 'click' });
button.innerText = 'Changed';
assert.equal(ctx.executePreparedAction({ token: prepared.token }).ok, false);
assert.equal(clicks, 0);
prepared = ctx.prepareAgentAction({ id: '2', kind: 'secure' });
assert.equal(ctx.executePreparedAction({ token: prepared.token, value: 'NEW_SECRET', visualHighlight: false }).ok, true);
assert.equal(pass.value, 'NEW_SECRET');
assert.equal(ctx.executePreparedAction({ token: prepared.token, value: 'again' }).ok, false);
prepared = ctx.prepareAgentAction({ id: '1', kind: 'fill' });
field.onFocus = () => { field.type = 'password'; };
assert.throws(() => ctx.executePreparedAction({ token: prepared.token, value: 'test', visualHighlight: false }), /تغير/);
assert.equal(field.value, 'PRIVATE');
console.log('PASS field masking, target type, one-use tokens and mutation checks');
