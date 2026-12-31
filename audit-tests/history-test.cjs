const assert = require('node:assert/strict');
const { background } = require('./helpers.cjs');
(async () => {
  let started = false;
  const { ctx, route, data } = background({ fetch: async (_url, { signal }) => {
    started = true;
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
  } });
  const messages = [], history = [];
  for (let i = 0; i < 12; i++) {
    messages.push({ id: 'u' + i, role: 'user' }, { id: 'a' + i, role: 'assistant' });
    history.push({ role: 'user', _messageId: 'u' + i, parts: [{ text: 'q' + i }] }, { role: 'model', _messageId: 'a' + i, parts: [{ text: 'a' + i }] });
  }
  const conv = { messages, geminiHistory: ctx.sanitizeHistoryForStorage(history) };
  ctx.truncateConversationAtMessage(conv, 'u10');
  assert.equal(conv.geminiHistory.at(-1).parts[0].text, 'a9');
  const initial = await route({ type: 'GET_ACTIVE_CONVERSATION' });
  const id = initial.conversation.id;
  const run = ctx.handleSendChatMessage({ convId: id, tabId: 1, text: 'hello' });
  for (let i = 0; i < 100 && !started; i++) await new Promise(r => setTimeout(r, 1));
  assert.ok(started);
  await route({ type: 'CLEAR_CONVERSATION', convId: id });
  await run;
  assert.equal(data.nova_conversations.find(c => c.id === id).messages.length, 0);
  assert.equal(data.nova_conversations.find(c => c.id === id).geminiHistory.length, 0);
  console.log('PASS compacted history editing and clear during generation');
})().catch(e => { console.error(e); process.exitCode = 1; });
