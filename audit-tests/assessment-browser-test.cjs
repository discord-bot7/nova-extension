// Optional Chrome integration test. Set CHROME_BIN to a Chromium executable if needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-assessment-'));
const extension = path.join(temp, 'extension');
fs.mkdirSync(extension);
for (const name of ['manifest.json', 'background.js', 'content.js', 'storage.js', 'sidepanel.html', 'sidepanel.js', 'sidepanel.css', 'icons']) {
  fs.cpSync(path.join(root, name), path.join(extension, name), { recursive: true });
}
const manifestPath = path.join(extension, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.host_permissions.push('http://localhost/*');
fs.writeFileSync(manifestPath, JSON.stringify(manifest));

const fixture = `<!doctype html><title>Assessment fixture</title><main>
<fieldset><legend>Choose a color</legend>
<label><input type="radio" name="color" style="display:none">Blue</label>
<label><input type="radio" name="color" style="display:none">Red</label></fieldset>
<div role="listbox"><div role="option" tabindex="0" aria-selected="false" onclick="this.setAttribute('aria-selected','true')">Green</div></div>
<div class="question"><div class="answer-option" onclick="this.dataset.selected='yes'">Yellow</div></div>
<div class="question"><div class="option"><input type="radio" name="shade" value="p" style="display:none"><span>Purple</span></div></div>
<div class="question"><div><input type="radio" name="plain" value="z" style="display:none"><span>Plain answer</span></div></div>
<div class="question"><div><input type="radio" name="visible" value="v"><span>Visible answer</span></div></div>
<form id="rerender"><label><input type="radio" name="dynamic" value="a">Dynamic A</label><label><input type="radio" name="dynamic" value="b">Dynamic B</label></form>
<div class="question"><label><input type="radio" name="reject" value="x" onchange="setTimeout(()=>this.checked=false,20)">Rejected</label></div>
<section class="question-card"><div class="q-text">Read the chart</div>
<svg width="160" height="90" role="img" aria-label="Chart"><path d="M0 80 L80 20 L160 60"/></svg>
<label><input type="radio" name="chart">Chart A</label><label><input type="radio" name="chart">Chart B</label></section>
<section class="question-card"><div class="q-text">Read the map</div>
<div class="diagram" style="width:90px;height:60px;background-image:url(data:image/png;base64,QUJD)"></div>
<label><input type="radio" name="map">Map answer</label></section>
<section class="question-card"><div class="q-text">Pick the shape</div>
<label><input type="radio" name="shape"><svg width="80" height="60" role="img" aria-label="Square"><rect width="50" height="50"/></svg>Square</label>
<label><input type="radio" name="shape"><svg width="80" height="60" role="img" aria-label="Circle"><circle cx="30" cy="30" r="25"/></svg>Circle</label></section>
<section class="question-card"><div class="q-text">Read the image</div><img id="figure-fixture" width="120" height="80">
<fieldset><label><input type="radio" name="image">Image answer</label></fieldset></section>
<div class="plain-block"><img id="outside-figure" width="120" height="80">
<fieldset><legend>Read the outside figure</legend><label><input type="radio" name="outside">Outside answer</label></fieldset></div>
<iframe id="nested" title="Embedded assessment"></iframe>
<table><tr><td>Match Mercury</td><td><select id="native"><option value="">Choose</option></select></td></tr>
<tr><td>Match Venus</td><td><button type="button" id="trigger" role="combobox" aria-controls="popup" aria-expanded="false">Choose planet</button></td></tr></table>
<ul id="popup" role="listbox" hidden><li role="option">Earth</li><li role="option">Venus</li><li role="option">Mars</li></ul>
<div class="match-row">Match Mars <button type="button" id="plain-trigger">اختر...</button>
<div class="dropdown-content" id="plain-popup" hidden><div>Earth</div><div>Mars</div></div></div>
<section class="question-card"><div class="q-text">Match the fractions</div>
<svg width="180" height="100" role="img" aria-label="Graph"><path d="M0 90 L60 30 L120 60 L180 80"/></svg>
<div class="matching-row"><div class="matching-item">Half</div><div class="mq-cs"><button type="button" class="mq-cs-btn"><span class="mq-cs-value">اختر...</span></button></div></div>
<div class="matching-row"><div class="matching-item">Three quarters</div><div class="mq-cs"><button type="button" class="mq-cs-btn"><span class="mq-cs-value">اختر...</span></button></div></div></section>
<div draggable="true" id="source">Water</div>
<div data-dropzone id="destination" aria-label="Liquid" style="width:100px;height:50px">Liquid</div>
<table><caption>Values</caption><tr><th>Item</th><th>Count</th></tr><tr><td>Apples</td><td>3</td></tr></table>
<svg width="100" height="40" role="img" aria-label="Triangle"><path d="M0 40 L50 0 L100 40 Z"/></svg>
<div id="shadow"></div>
<div data-hover id="hover-fixture" style="width:120px;height:35px" onmouseenter="this.dataset.entered='yes'" onmouseleave="this.dataset.left='yes'" onclick="this.dataset.clicked='yes'">Hover fixture</div>
<script>
const imageCanvas = document.createElement('canvas'); imageCanvas.width = 120; imageCanvas.height = 80;
imageCanvas.getContext('2d').fillRect(0, 0, 120, 80);
document.querySelector('#figure-fixture').src = imageCanvas.toDataURL('image/png');
document.querySelector('#outside-figure').src = imageCanvas.toDataURL('image/png');
document.querySelector('#destination').addEventListener('dragover', e => e.preventDefault());
document.querySelector('#destination').addEventListener('drop', e => { e.preventDefault(); document.body.dataset.dropped = e.dataTransfer.getData('text/plain'); });
document.querySelector('#shadow').attachShadow({mode:'open'}).innerHTML = '<button type="button">Shadow choice</button>';
document.querySelector('#nested').srcdoc = '<fieldset><legend>Embedded question</legend><label><input type="radio" name="embedded" value="a">Embedded A</label></fieldset>';
for (let i = 1; i <= 20; i++) document.querySelector('#native').add(new Option('Planet ' + i, 'duplicate'));
const trigger = document.querySelector('#trigger'), popup = document.querySelector('#popup');
const plainTrigger = document.querySelector('#plain-trigger'), plainPopup = document.querySelector('#plain-popup');
plainTrigger.onclick = () => { plainPopup.hidden = false; };
plainPopup.onclick = e => { if (e.target !== plainPopup) { plainTrigger.textContent = e.target.textContent; plainPopup.hidden = true; } };
document.querySelectorAll('.mq-cs-btn').forEach(button => button.onclick = () => {
  const old = document.querySelector('.mq-cs-list');
  if (old) { old.remove(); return; }
  const list = document.createElement('div'); list.className = 'mq-cs-list';
  list.innerHTML = '<div class="mq-cs-opt mq-cs-opt-clear">إلغاء الاختيار</div>' +
    '<div class="mq-cs-opt"><span class="am-math" data-tex="&#92;frac{1}{2}"><math><mfrac><mn>١</mn><mn>٢</mn></mfrac></math></span> م</div>' +
    '<div class="mq-cs-opt"><span class="am-math" data-tex="&#92;frac{3}{4}"><math><mfrac><mn>٣</mn><mn>٤</mn></mfrac></math></span> م</div>';
  list.querySelectorAll('.mq-cs-opt').forEach(option => option.onclick = () => {
    button.querySelector('.mq-cs-value').innerHTML = option.innerHTML; list.remove();
  });
  document.body.appendChild(list);
});
trigger.addEventListener('mousedown', () => { setTimeout(() => { popup.hidden = false; trigger.setAttribute('aria-expanded','true'); }, 30); });
trigger.addEventListener('click', () => { if (trigger.getAttribute('aria-expanded') === 'true') { popup.hidden = true; trigger.setAttribute('aria-expanded','false'); } });
popup.addEventListener('click', e => {
  if (e.target.getAttribute('role') !== 'option') return;
  trigger.textContent = e.target.textContent; popup.hidden = true; trigger.setAttribute('aria-expanded','false');
});
document.querySelector('#rerender').addEventListener('change', e => {
  const form = e.currentTarget, value = e.target.value;
  form.innerHTML = '<label><input type="radio" name="dynamic" value="a">Dynamic A</label><label><input type="radio" name="dynamic" value="b">Dynamic B</label>';
  form.querySelector('[value="' + value + '"]').checked = true;
});
</script></main>`;
const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(fixture); });

server.listen(0, 'localhost', async () => {
  const url = 'http://localhost:' + server.address().port + '/';
  const proc = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--enable-unsafe-extension-debugging', '--remote-debugging-pipe',
    '--user-data-dir=' + path.join(temp, 'profile'), 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let buffer = '', sequence = 0, errors = '';
  const pending = new Map();
  proc.stderr.on('data', d => { errors = (errors + d).slice(-2000); });
  proc.on('error', e => { errors += e.message; });
  proc.stdio[4].on('data', d => {
    buffer += d.toString();
    let index;
    while ((index = buffer.indexOf('\0')) >= 0) {
      const raw = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      const msg = JSON.parse(raw);
      if (pending.has(msg.id)) {
        const { resolve, reject, timer } = pending.get(msg.id);
        pending.delete(msg.id); clearTimeout(timer);
        msg.error ? reject(Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    }
  });
  const cmd = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Timeout ' + method)); }, 10000);
    pending.set(id, { resolve, reject, timer });
    proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
  try {
    const ext = await cmd('Extensions.loadUnpacked', { path: extension });
    const panel = await cmd('Target.createTarget', { url: 'chrome-extension://' + ext.id + '/sidepanel.html' });
    const session = await cmd('Target.attachToTarget', { targetId: panel.targetId, flatten: true });
    const evaluate = async expression => {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const result = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session.sessionId);
          if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
          return result.result.value;
        } catch (error) {
          if (!/Execution context was destroyed|Cannot find context/.test(error.message) || attempt === 4) throw error;
          await new Promise(resolve => setTimeout(resolve, 400));
        }
      }
    };
    await new Promise(resolve => setTimeout(resolve, 1200));
    const hoverPoint = await evaluate(`(() => {
      const root = document.createElement('div');
      root.id = 'hover-copy-test';
      root.style.cssText = 'position:fixed;top:20px;left:20px;width:350px;z-index:999999';
      root.appendChild(buildMessageElement({role:'user', text:'Hover test', id:'hover-test'}));
      document.body.appendChild(root);
      const bubble = root.querySelector('.msg-bubble-user').getBoundingClientRect();
      return {x: bubble.left + bubble.width / 2, y: bubble.top + bubble.height / 2};
    })()`);
    await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 }, session.sessionId);
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#hover-copy-test .msg-user-copy-btn')).opacity`), '0');
    await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', ...hoverPoint }, session.sessionId);
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#hover-copy-test .msg-user-copy-btn')).opacity`), '1');
    await evaluate(`document.querySelector('#hover-copy-test').remove()`);
    await cmd('Target.createTarget', { url });
    await evaluate('new Promise(r => setTimeout(r, 700))');
    const tab = (await evaluate('chrome.tabs.query({})')).find(t => t.url === url);
    assert.ok(tab, 'fixture tab');
    const captured = await evaluate('chrome.tabs.captureVisibleTab(' + tab.windowId + ', {format:"png"}).then(s=>s.startsWith("data:image/png;base64,")).catch(e=>String(e))');
    assert.match(captured, /activeTab|all_urls|permission/i, 'site access alone does not grant tab capture');
    await evaluate('chrome.scripting.executeScript(' + JSON.stringify({ target: { tabId: tab.id }, files: ['content.js'] }) + ')');
    const send = message => evaluate('chrome.tabs.sendMessage(' + tab.id + ',' + JSON.stringify(message) + ')');
    const backgroundSource = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
    const cropSource = backgroundSource.slice(backgroundSource.indexOf('async function cropQuestionImage'), backgroundSource.indexOf('async function analyzeQuestionGroups'));
    const cropResult = await evaluate(`(async () => {
      const crop = ${cropSource};
      const canvas = new OffscreenCanvas(200, 100);
      canvas.getContext('2d').fillRect(0, 0, 200, 100);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({type:'image/png'})).arrayBuffer());
      const input = btoa(String.fromCharCode(...bytes));
      const result = await crop(input, {x:10,y:5,width:40,height:20,viewportWidth:100,viewportHeight:50});
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(result.data), c=>c.charCodeAt(0))]));
      const size = [image.width,image.height,result.clipped]; image.close(); return size;
    })()`);
    assert.deepEqual(cropResult, [80, 40, false]);
    const scan = await send({ type: 'SCAN_INTERACTIVE_ELEMENTS' });
    const byLabel = label => { const el = scan.elements.find(e => e.label === label); assert.ok(el, label); return el; };
    const blue = byLabel('Blue'), green = byLabel('Green'), source = byLabel('Water'), target = byLabel('Liquid');
    const yellow = byLabel('Yellow');
    const purple = byLabel('Purple'), embedded = byLabel('Embedded A'), dynamic = byLabel('Dynamic A'), dynamicB = byLabel('Dynamic B'), rejected = byLabel('Rejected');
    const plain = byLabel('Plain answer');
    const visible = byLabel('Visible answer');
    const native = scan.elements.find(e => e.tag === 'select');
    const custom = scan.elements.find(e => e.tag === 'button' && e.canInspectSelect);
    const plainSelect = scan.elements.find(e => e.label === 'اختر...' && e.canInspectSelect);
    const portalRows = scan.elements.filter(e => e.canInspectSelect && ['Half', 'Three quarters'].includes(e.matchPrompt));
    assert.equal(portalRows.length, 2);
    assert.ok(portalRows[0].visualContext?.key);
    assert.equal(portalRows[0].visualContext.key, portalRows[1].visualContext.key);
    const chartA = byLabel('Chart A'), chartB = byLabel('Chart B');
    assert.ok(chartA.visualContext?.key);
    assert.equal(chartA.visualContext.key, chartB.visualContext.key);
    const chart = await send({ type: 'POSITION_VISUAL_CONTEXT', id: chartA.id, figureIndex: 0, scopedOnly: true });
    assert.equal(chart.totalFigures, 1);
    assert.equal(chart.crop.width, 160);
    assert.match(chart.questionText, /Read the chart/);
    assert.equal((await send({ type: 'POSITION_VISUAL_CONTEXT', id: chartA.id, figureIndex: 1, scopedOnly: true })).ok, false);
    const map = byLabel('Map answer');
    assert.equal(map.visualContext?.figureCount, 1);
    assert.equal((await send({ type: 'POSITION_VISUAL_CONTEXT', id: map.id, figureIndex: 0, scopedOnly: true })).crop.width, 90);
    assert.deepEqual(byLabel('Square').visualOptionIndexes, [1]);
    assert.deepEqual(byLabel('Circle').visualOptionIndexes, [2]);
    const imageAnswer = byLabel('Image answer');
    assert.ok(imageAnswer.visualContext?.key);
    const imageRead = await send({ type: 'READ_QUESTION_FIGURE', id: imageAnswer.id, figureIndex: 0 });
    assert.equal(imageRead.ok, true);
    assert.match(imageRead.data, /^data:image\/png;base64,/);
    const outside = byLabel('Outside answer');
    assert.ok(outside.visualContext?.key);
    assert.equal((await send({ type: 'READ_QUESTION_FIGURE', id: outside.id, figureIndex: 0 })).ok, true);
    const visualScan = await send({ type: 'SCAN_QUESTION_VISUALS' });
    assert.ok(visualScan.groups.some(g => g.key === imageAnswer.visualContext.key && /Read the image/.test(g.questionText)));
    const matchingVisual = await send({ type: 'POSITION_VISUAL_CONTEXT', id: portalRows[0].id, figureIndex: 0 });
    assert.equal(matchingVisual.ok, true);
    assert.match(matchingVisual.questionText, /Match the fractions/);
    assert.ok(plainSelect, JSON.stringify(scan.elements.filter(e => e.tag === 'button')));
    assert.ok(native && custom);
    assert.match(native.matchPrompt, /Mercury/);
    const positioned = await send({ type: 'POSITION_VISUAL_CONTEXT', id: custom.id, figureIndex: -1 });
    assert.equal(positioned.ok, true);
    assert.match(positioned.questionText, /Venus/);
    assert.ok(positioned.figureCount > 0);
    assert.equal((await send({ type: 'POSITION_VISUAL_CONTEXT', id: custom.id, figureIndex: 0 })).ok, true);
    assert.ok(scan.radioSummary.unanswered >= 4);
    assert.equal(purple.type, 'radio');
    assert.equal(yellow.type, 'custom-choice');
    byLabel('Shadow choice');
    assert.equal(blue.type, 'radio');
    assert.equal(source.canDrag, true); assert.equal(target.canDrop, true);
    const perform = async (kind, id, extra = {}, value) => {
      const p = await send({ type: 'PREPARE_AGENT_ACTION', kind, id, ...extra });
      assert.equal(p.ok, true, JSON.stringify(p));
      return send({ type: 'EXECUTE_PREPARED_ACTION', token: p.token, value, visualHighlight: false });
    };
    const hover = scan.elements.find(e => e.text === 'Hover fixture');
    assert.ok(hover?.canHover);
    assert.equal((await perform('hover', hover.id)).hover, true);
    const hoverState = async () => (await evaluate('chrome.scripting.executeScript({target:{tabId:' + tab.id +
      '},func:()=>({...document.querySelector("#hover-fixture").dataset})})'))[0].result;
    assert.equal((await hoverState()).entered, 'yes');
    assert.equal((await hoverState()).clicked, undefined);
    assert.equal((await perform('check', blue.id, {}, true)).ok, true);
    assert.equal((await perform('pointer', green.id)).ok, true);
    assert.equal((await hoverState()).left, 'yes');
    assert.equal((await perform('click', yellow.id)).ok, true);
    assert.equal((await perform('check', purple.id, {}, true)).verified, true);
    assert.equal((await perform('check', plain.id, {}, true)).verified, true);
    assert.equal((await perform('check', visible.id, {}, true)).verified, true);
    assert.equal((await perform('check', embedded.id, {}, true)).verified, true);
    const pendingB = await send({ type: 'PREPARE_AGENT_ACTION', kind: 'check', id: dynamicB.id });
    assert.equal(pendingB.ok, true);
    assert.equal((await perform('check', dynamic.id, {}, true)).verified, true);
    const rebound = await send({ type: 'EXECUTE_PREPARED_ACTION', token: pendingB.token, value: true, visualHighlight: false });
    assert.equal(rebound.verified, true, JSON.stringify(rebound));
    assert.equal((await perform('check', rejected.id, {}, true)).ok, false);
    const readOptions = id => send({ type: 'READ_SELECT_OPTIONS', id });
    const nativeOptions = await readOptions(native.id);
    assert.equal(nativeOptions.options[20].text, 'Planet 20');
    const nativePrep = await send({ type: 'PREPARE_AGENT_ACTION', kind: 'selectIndex', id: native.id, optionIndex: 20 });
    assert.equal(nativePrep.ok, true);
    assert.equal((await send({ type: 'EXECUTE_PREPARED_ACTION', token: nativePrep.token, visualHighlight: false })).verified, true);
    assert.equal((await readOptions(custom.id)).needsOpen, true);
    assert.equal((await perform('openSelect', custom.id)).ok, true);
    await new Promise(resolve => setTimeout(resolve, 100));
    const customOptions = await readOptions(custom.id);
    assert.equal(customOptions.options.length, 3);
    const chosen = await perform('click', customOptions.options[1].optionId);
    assert.equal(chosen.verified, true, JSON.stringify(chosen));
    assert.equal((await perform('openSelect', plainSelect.id)).ok, true);
    const plainOptions = await readOptions(plainSelect.id);
    assert.equal(plainOptions.options[1].text, 'Mars');
    assert.equal((await perform('click', plainOptions.options[1].optionId)).verified, true);
    assert.equal((await perform('openSelect', portalRows[0].id)).ok, true);
    assert.equal((await perform('openSelect', portalRows[1].id)).ok, true);
    assert.equal((await readOptions(portalRows[0].id)).needsOpen, true);
    const fractions = await readOptions(portalRows[1].id);
    assert.equal(fractions.options.length, 2);
    assert.equal(fractions.options[1].text, String.fromCharCode(92) + 'frac{3}{4} م');
    assert.equal((await perform('click', fractions.options[1].optionId)).verified, true);
    const page = await send({ type: 'GET_PAGE_CONTENT' });
    assert.equal(page.tables.find(t => t.caption === 'Values').rows[1][1].text, '3');
    assert.ok(page.figures.some(f => f.description === 'Triangle'));
    const bad = await send({ type: 'PREPARE_AGENT_ACTION', kind: 'match', id: source.id, targetId: green.id });
    assert.equal(bad.ok, false);
    const match = await perform('match', source.id, { targetId: target.id });
    assert.equal(match.verificationRequired, true, JSON.stringify(match));
    const state = await evaluate('chrome.scripting.executeScript({target:{tabId:' + tab.id +
      '},func:()=>({dropped:document.body.dataset.dropped,blue:document.querySelector("input").checked,green:document.querySelector("[role=option]").getAttribute("aria-selected"),yellow:document.querySelector(".answer-option").dataset.selected})})');
    assert.deepEqual(state[0].result, { dropped: 'Water', blue: true, green: 'true', yellow: 'yes' });
    console.log('PASS browser assessment controls, shadow DOM, tables, figures and drag events');
  } catch (error) {
    console.error(error, errors); process.exitCode = 1;
  } finally {
    proc.kill(); server.close();
    proc.on('exit', () => { try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) {} });
  }
});
