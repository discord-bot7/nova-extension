const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const event = () => ({ listeners: [], addListener(f) { this.listeners.push(f); }, removeListener(f) { this.listeners = this.listeners.filter(x => x !== f); } });
function background(overrides = {}) {
  let data = { nova_settings: { apiKey: 'FAKE_KEY' } };
  const calls = [];
  const chrome = {
    runtime: { id: 'test', getURL: p => 'chrome-extension://test/' + p, onInstalled: event(), onStartup: event(), onConnect: event(), onMessage: event() },
    sidePanel: { setPanelBehavior: async () => {} },
    permissions: { onAdded: event(), onRemoved: event(), getAll: async () => ({ origins: [] }), contains: async () => true },
    scripting: { getRegisteredContentScripts: async () => [], registerContentScripts: async () => {}, executeScript: async () => {} },
    storage: { local: { setAccessLevel: async () => {}, get: async keys => Object.fromEntries(keys.filter(k => k in data).map(k => [k, structuredClone(data[k])])), set: async obj => Object.assign(data, structuredClone(obj)) } },
    tabs: { onRemoved: event(), onUpdated: event(), get: async id => { if (id !== 1) throw Error('closed'); return { id, url: 'https://example.test/', title: 'Example', active: true, windowId: 1 }; },
      query: async () => [{ id: 1, url: 'https://example.test/' }],
      sendMessage: async (id, msg) => { calls.push(msg); if (msg.type === 'PING') return { ok: true }; if (msg.type === 'PREPARE_AGENT_ACTION') return { ok: true, token: 'token', label: 'Submit', kind: msg.kind, origin: 'https://example.test' }; return { ok: true }; } }
  };
  const ctx = vm.createContext({ chrome, importScripts() {}, novaStorage: chrome.storage.local, console, URL, TextEncoder, TextDecoder, AbortController, AbortSignal, DOMException, crypto: webcrypto, setTimeout, clearTimeout, fetch: async () => { throw Error('unexpected network'); }, ...overrides });
  vm.runInContext(fs.readFileSync('background.js', 'utf8'), ctx);
  const route = (msg, sender = { id: 'test', url: 'chrome-extension://test/sidepanel.html' }) => new Promise(resolve => chrome.runtime.onMessage.listeners[0](msg, sender, resolve));
  return { ctx, chrome, route, calls, data };
}
module.exports = { background, event, webcrypto };
