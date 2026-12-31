const assert = require('node:assert/strict');
const { background } = require('./helpers.cjs');
(async () => {
  const { ctx, chrome, route, calls } = background();
  assert.equal((await route({ type: 'CLEAR_CONVERSATION' }, { id: 'test', tab: { id: 1 }, url: 'https://example.test/' })).ok, false);
  assert.equal((await route({ type: 'GET_CONTENT_PREF' }, { id: 'test', tab: { id: 1 }, url: 'https://example.test/' })).ok, true);
  await assert.rejects(ctx.resolveTargetTabId(99), /أُغلق/);
  const run = { abortController: new AbortController(), targetTabId: 1, targetOrigin: 'https://example.test', readOrigins: new Set(), steps: [] };
  const pending = ctx.executeAgentTool('c', 1, 'click_element', { id: '1' }, {}, run);
  for (let i = 0; i < 100 && !run.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
  assert.ok(run.resolveGate);
  assert.equal(calls.some(c => c.type === 'EXECUTE_PREPARED_ACTION'), false);
  run.resolveGate(false);
  assert.equal((await pending).cancelled_by_user, true);
  assert.equal(calls.some(c => c.type === 'EXECUTE_PREPARED_ACTION'), false);
  const approved = ctx.executeAgentTool('c', 1, 'click_element', { id: '1' }, {}, run);
  for (let i = 0; i < 100 && !run.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
  run.resolveGate(true);
  assert.equal((await approved).ok, true);
  assert.equal(calls.filter(c => c.type === 'EXECUTE_PREPARED_ACTION').length, 1);
  const hover = ctx.executeAgentTool('c', 1, 'pointer_hover', { id: '1' }, {}, run);
  for (let i = 0; i < 100 && !run.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
  assert.ok(run.resolveGate);
  assert.ok(calls.some(c => c.type === 'PREPARE_AGENT_ACTION' && c.kind === 'hover'));
  run.resolveGate(true);
  assert.equal((await hover).ok, true);
  assert.equal(ctx.isPrivateHost('127.0.0.1'), true);
  assert.equal(ctx.isPrivateHost('[::1]'), true);
  let captures = 0, visionCalls = 0;
  chrome.tabs.captureVisibleTab = async () => { captures++; return 'data:image/png;base64,QUJD'; };
  ctx.callGeminiApi = async request => {
    visionCalls++;
    assert.equal(request.contents[0].parts[1].inlineData.data, 'QUJD');
    return { candidates: [{ content: { parts: [{ text: 'Triangle' }] } }] };
  };
  const waitForGate = async () => {
    for (let i = 0; i < 100 && !run.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
    assert.ok(run.resolveGate);
  };
  let vision = ctx.executeAgentTool('c', 1, 'inspect_visible_page', { question: 'Read the figure' }, { apiKey: 'fake' }, run);
  await waitForGate();
  assert.equal(captures, 0);
  run.resolveGate(false);
  assert.equal((await vision).cancelled_by_user, true);
  assert.equal(visionCalls, 0);
  vision = ctx.executeAgentTool('c', 1, 'inspect_visible_page', { question: 'Read the figure' }, { apiKey: 'fake' }, run);
  await waitForGate();
  run.resolveGate(true);
  assert.equal((await vision).description, 'Triangle');
  assert.equal(captures, 1);
  assert.equal(visionCalls, 1);
  {
    const test = background();
    const state = { abortController: new AbortController(), targetTabId: 1, targetOrigin: 'https://example.test',
      readOrigins: new Set(['https://example.test']), steps: [], mode: 'chat', wantsQuestionAnalysis: true,
      questionImageResults: new Map([['card-a', { ok: true, description: 'The graph rises.' }]]) };
    const send = test.chrome.tabs.sendMessage;
    test.chrome.tabs.sendMessage = async (id, msg) => {
      if (msg.type === 'GET_PAGE_CONTENT') return { title: 'Quiz', text: 'Read the graph' };
      if (msg.type === 'SCAN_QUESTION_VISUALS') return { ok: true, total: 1, nextOffset: null,
        groups: [{ id: 'visual_anchor_a', key: 'card-a', questionText: 'Read the graph' }] };
      return send(id, msg);
    };
    const result = await test.ctx.executeAgentTool('c', 1, 'get_page_content', {}, {}, state);
    assert.equal(result.questionVisuals.questions[0].visual.description, 'The graph rises.');
  }
  {
    const test = background();
    const state = { abortController: new AbortController(), targetTabId: 1, targetOrigin: 'https://example.test', readOrigins: new Set(), steps: [] };
    let granted = false, removed = 0, captures = 0;
    test.chrome.permissions.contains = async () => granted;
    test.chrome.permissions.remove = async () => { granted = false; removed++; return true; };
    test.chrome.storage.local.remove = async () => {};
    test.chrome.tabs.captureVisibleTab = async () => {
      if (!granted) throw Error("Either the '<all_urls>' or 'activeTab' permission is required.");
      captures++; return 'data:image/png;base64,QUJD';
    };
    const pending = test.ctx.captureAuthorizedTab('c', 1, 1, 'https://example.test', state);
    for (let i = 0; i < 100 && !state.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
    assert.equal(state.pendingGate.requestCapturePermission, true);
    assert.equal(captures, 0);
    granted = true; state.resolveGate(true);
    assert.equal(await pending, 'data:image/png;base64,QUJD');
    await test.ctx.releaseCapturePermission(state);
    assert.equal(removed, 1);
  }
  {
    const test = background();
    const state = { abortController: new AbortController(), targetTabId: 1, targetOrigin: 'https://example.test', readOrigins: new Set(['https://example.test']), steps: [] };
    const send = test.chrome.tabs.sendMessage;
    let captures = 0, requests = 0, crops = 0, restored = false;
    test.chrome.tabs.sendMessage = async (id, msg) => {
      if (msg.type === 'SCAN_INTERACTIVE_ELEMENTS') return { elements: [
        { id: '1', type: 'radio', visualContext: { key: 'card-a', figureCount: 1 } },
        { id: '2', type: 'radio', visualContext: { key: 'card-a', figureCount: 1 } },
        { id: '3', type: 'text' }
      ] };
      if (msg.type === 'POSITION_VISUAL_CONTEXT') {
        assert.equal(msg.scopedOnly, true);
        return { ok: true, figureCount: 1, totalFigures: 1, questionText: 'Read graph',
          crop: { x: 1, y: 2, width: 50, height: 40, viewportWidth: 100, viewportHeight: 100 }, scrollPosition: { x: 0, y: 10 } };
      }
      if (msg.type === 'RESTORE_VISUAL_SCROLL') { restored = true; return { ok: true }; }
      return send(id, msg);
    };
    test.chrome.tabs.captureVisibleTab = async () => { captures++; return 'data:image/png;base64,QUJD'; };
    test.ctx.cropQuestionImage = async (data, rect) => { crops++; assert.equal(rect.width, 50); return { data: 'REVG', clipped: false }; };
    test.ctx.callGeminiApi = async request => {
      requests++;
      assert.equal(request.contents[0].parts[1].inlineData.data, 'REVG');
      return { candidates: [{ content: { parts: [{ text: 'Option B' }] } }] };
    };
    const pending = test.ctx.executeAgentTool('c', 1, 'scan_interactive_elements', {}, { apiKey: 'fake' }, state);
    for (let i = 0; i < 100 && !state.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
    assert.ok(state.resolveGate);
    assert.equal(captures, 0);
    state.resolveGate(true);
    assert.equal((await pending).visualAnalyses['card-a'].description, 'Option B');
    assert.equal(captures, 1); assert.equal(crops, 1); assert.equal(requests, 1); assert.equal(restored, true);
    const repeat = await test.ctx.executeAgentTool('c', 1, 'scan_interactive_elements', {}, { apiKey: 'fake' }, state);
    assert.equal(repeat.visualAnalyses['card-a'].description, 'Option B');
    assert.equal(requests, 1);
  }
  {
    const send = chrome.tabs.sendMessage;
    const oldCapture = chrome.tabs.captureVisibleTab, oldVision = ctx.callGeminiApi;
    let shots = 0;
    chrome.tabs.sendMessage = async (id, msg) => msg.type === 'POSITION_VISUAL_CONTEXT'
      ? { ok: true, figureCount: 1, questionText: 'Find the length' } : send(id, msg);
    chrome.tabs.captureVisibleTab = async () => { shots++; return 'data:image/png;base64,QUJD'; };
    ctx.callGeminiApi = async request => {
      assert.equal(request.contents[0].parts.filter(p => p.inlineData).length, 2);
      return { candidates: [{ content: { parts: [{ text: 'Length 4 m' }] } }] };
    };
    const visual = ctx.executeAgentTool('c', 1, 'inspect_question_visual', { id: '42', question: 'Read geometry' }, { apiKey: 'fake' }, run);
    await waitForGate();
    assert.equal(shots, 0);
    run.resolveGate(true);
    const result = await visual;
    assert.equal(result.imageCount, 2);
    assert.equal(shots, 2);
    assert.equal(result.description, 'Length 4 m');
    chrome.tabs.sendMessage = send;
    chrome.tabs.captureVisibleTab = oldCapture;
    ctx.callGeminiApi = oldVision;
  }
  {
    const send = chrome.tabs.sendMessage;
    const order = [];
    chrome.tabs.sendMessage = async (id, msg) => {
      if (msg.type === 'EXECUTE_PREPARED_ACTION') order.push('open');
      return send(id, msg);
    };
    chrome.tabs.captureVisibleTab = async () => { order.push('capture'); return 'data:image/png;base64,QUJD'; };
    const visual = ctx.executeAgentTool('c', 1, 'inspect_select_visual', { id: '1', question: 'Read options' }, { apiKey: 'fake' }, run);
    await waitForGate();
    assert.deepEqual(order, []);
    run.resolveGate(true);
    assert.equal((await visual).description, 'Triangle');
    assert.deepEqual(order, ['open', 'capture']);
    assert.equal(visionCalls, 2);
    chrome.tabs.sendMessage = send;
    chrome.tabs.captureVisibleTab = async () => { captures++; return 'data:image/png;base64,QUJD'; };
  }
  {
    const test = background();
    const state = { abortController: new AbortController(), targetTabId: 1, targetOrigin: 'https://example.test', readOrigins: new Set(['https://example.test']), steps: [] };
    const send = test.chrome.tabs.sendMessage;
    let captures = 0, requests = 0;
    test.chrome.tabs.sendMessage = async (id, msg) => {
      if (msg.type === 'READ_SELECT_OPTIONS') return { ok: true, native: true, needsOpen: false,
        visualContext: { key: 'group-1', figureCount: 1 }, options: [{ text: '6 m' }] };
      if (msg.type === 'POSITION_VISUAL_CONTEXT') return { ok: true, figureCount: 1, questionText: 'Match graph heights' };
      return send(id, msg);
    };
    test.chrome.tabs.captureVisibleTab = async () => { captures++; return 'data:image/png;base64,QUJD'; };
    test.ctx.callGeminiApi = async request => {
      requests++;
      assert.equal(request.contents[0].parts.filter(p => p.inlineData).length, 2);
      return { candidates: [{ content: { parts: [{ text: 'Second bounce is 3 m' }] } }] };
    };
    const pending = test.ctx.executeAgentTool('c', 1, 'inspect_select_options', { id: '1' }, { apiKey: 'fake' }, state);
    for (let i = 0; i < 100 && !state.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
    assert.ok(state.resolveGate);
    assert.equal(captures, 0);
    state.resolveGate(true);
    assert.equal((await pending).questionVisual.description, 'Second bounce is 3 m');
    const again = await test.ctx.executeAgentTool('c', 1, 'inspect_select_options', { id: '2' }, { apiKey: 'fake' }, state);
    assert.equal(again.questionVisual.description, 'Second bounce is 3 m');
    assert.equal(requests, 1);
    assert.equal(captures, 2);
  }
  {
    const test = background();
    const state = { abortController: new AbortController(), targetTabId: 1, targetOrigin: 'https://example.test', readOrigins: new Set(['https://example.test']), steps: [] };
    let opened = false, executed = [];
    const tokens = new Map();
    test.chrome.tabs.sendMessage = async (_tab, msg) => {
      if (msg.type === 'PING') return { ok: true };
      if (msg.type === 'READ_SELECT_OPTIONS') {
        const native = msg.id === '1';
        return { ok: true, native, needsOpen: !native && !opened, isOpen: opened,
          nextOffset: null, options: native ? [{ index: 1, text: 'Earth' }] :
            opened ? [{ index: 0, text: 'Venus', optionId: 'opt' }] : [] };
      }
      if (msg.type === 'PREPARE_AGENT_ACTION') {
        const token = String(tokens.size + 1);
        tokens.set(token, msg);
        return { ok: true, token, label: msg.id, context: 'Row ' + msg.id };
      }
      if (msg.type === 'EXECUTE_PREPARED_ACTION') {
        const action = tokens.get(msg.token);
        executed.push(action.kind);
        if (action.kind === 'openSelect') opened = true;
        if (action.kind === 'click') opened = false;
        return { ok: true, verified: true };
      }
      return { ok: true };
    };
    const pending = test.ctx.executeAgentTool('c', 1, 'match_selects', {
      matches: [{ id: '1', option_text: 'Earth' }, { id: '2', option_text: 'Venus' }]
    }, {}, state);
    for (let i = 0; i < 100 && !state.resolveGate; i++) await new Promise(r => setTimeout(r, 1));
    assert.ok(state.resolveGate);
    assert.deepEqual(executed, []);
    state.resolveGate(true);
    const result = await pending;
    assert.equal(result.ok, true);
    assert.equal(result.succeededCount, 2);
    assert.deepEqual(executed, ['selectIndex', 'openSelect', 'click']);
    assert.equal(test.ctx.exactSelectMatch([{ text: 'A' }, { text: 'a' }], 'A'), null);
  }
  chrome.tabs.query = async () => [{ id: 2, url: 'https://other.test/' }];
  vision = ctx.executeAgentTool('c', 1, 'inspect_visible_page', { question: 'Read the figure' }, { apiKey: 'fake' }, run);
  await waitForGate();
  run.resolveGate(true);
  assert.equal((await vision).ok, false);
  assert.equal(visionCalls, 2);
  console.log('PASS sender isolation, tab binding, approval and private hosts');
})().catch(e => { console.error(e); process.exitCode = 1; });
