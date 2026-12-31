/**
 * Nova — Side Panel Controller
 * Pure White RTL interface, Per-Tab Session Isolation, Screenshot Compression/Download,
 * Quick Prompts Management, Safety Gate & Zero-Knowledge Local Secure Input Modal,
 * Safe DOM Markdown Renderer (Zero innerHTML), and Keep-Alive Service Worker Port.
 */

'use strict';

// ============================================================================
// Constants & Default State
// ============================================================================

const GITHUB_REPO_SLUG = 'discord-bot7/nova-extension';
const GITHUB_MANIFEST_RAW = `https://raw.githubusercontent.com/${GITHUB_REPO_SLUG}/main/manifest.json`;

const DEFAULT_SETTINGS = {
  apiKey: '',
  modelPreset: 'gemini-2.5-flash',
  customModel: '',
  availableModels: [],
  modelsVerifiedForPlan: false,
  visualHighlight: true,
  quickAskEnabled: true,
  customSensitiveKeywords: '',
  interactionMode: 'chat'
};

const DEFAULT_QUICK_PROMPTS = [
  {
    id: 'builtin_summarize',
    label: '📝 لخّص الصفحة',
    prompt: 'لخّص محتوى الصفحة الحالية بشكل واضح ومنظم في نقاط رئيسية.',
    mode: 'chat',
    builtin: true
  },
  {
    id: 'builtin_autofill',
    label: '✨ عبّي النموذج ببياناتي',
    prompt: 'افحص النموذج الموجود في هذه الصفحة وعبّئ الحقول المناسبة باستخدام بيانات ملفي الشخصي. إذا كان هناك حقل كلمة مرور أو بيانات دخول أو حقول مطلوبة غير موجودة في ملفي، افتح لي نموذج الإدخال الآمن.',
    mode: 'agent',
    builtin: true
  },
  {
    id: 'builtin_extract',
    label: '📌 استخرج النقاط المهمة',
    prompt: 'استخرج أهم المعلومات والأرقام والتواريخ والنقاط الأساسية من الصفحة الحالية.',
    mode: 'chat',
    builtin: true
  }
];

const RESTRICTED_URL_PATTERNS = [
  /^chrome:\/\//i,
  /^chrome-extension:\/\//i,
  /^edge:\/\//i,
  /^brave:\/\//i,
  /^about:/i,
  /^devtools:\/\//i,
  /^view-source:\/\//i,
  /^https?:\/\/chrome\.google\.com\/webstore/i,
  /^https?:\/\/chromewebstore\.google\.com/i,
  /^https?:\/\/microsoftedge\.microsoft\.com\/addons/i
];

// Runtime State
let currentTabId = null;
let currentTabUrl = '';
let currentSettings = { ...DEFAULT_SETTINGS };
let fetchedModelsCache = [];
let keyFetchDebounceTimer = null;
let lastFetchedKey = '';
let customQuickPrompts = [];
let activeMode = 'chat'; // 'chat' | 'agent'
let currentSession = null;
let isTabRunning = false;
let currentRunStartedAt = null;
let liveTimerInterval = null;
let liveSteps = [];
let pendingGate = null;
let pendingSecureInput = null;

// Screenshot (up to 5) & Live Selection staging state
const MAX_SCREENSHOTS = 5;
let pendingScreenshots = []; // [{ id, visionDataUrl, thumbnailDataUrl, originalDataUrl, width, height }]
let pendingSelectionText = '';

// Keep-alive Port to Background Service Worker
let bgPort = null;
let keepAliveInterval = null;

// ============================================================================
// DOM Elements Cache
// ============================================================================

const el = {
  headerModelPicker: document.getElementById('headerModelPicker'),
  headerModelPill: document.getElementById('headerModelPill'),
  headerModelLabel: document.getElementById('headerModelLabel'),
  headerModelPopover: document.getElementById('headerModelPopover'),
  popoverModelCount: document.getElementById('popoverModelCount'),
  headerModelList: document.getElementById('headerModelList'),
  tabStatusDot: document.getElementById('tabStatusDot'),
  activeTabDomain: document.getElementById('activeTabDomain'),
  tokenCounterPill: document.getElementById('tokenCounterPill'),
  tokenCountValue: document.getElementById('tokenCountValue'),
  clearChatBtn: document.getElementById('clearChatBtn'),

  navSlider: document.getElementById('navSlider'),
  navTabs: Array.from(document.querySelectorAll('.nav-tab')),
  panels: {
    chat: document.getElementById('panelChat'),
    profile: document.getElementById('panelProfile'),
    settings: document.getElementById('panelSettings')
  },

  githubUpdateBanner: document.getElementById('githubUpdateBanner'),
  updateBannerTitle: document.getElementById('updateBannerTitle'),
  updateDownloadLink: document.getElementById('updateDownloadLink'),
  dismissUpdateBtn: document.getElementById('dismissUpdateBtn'),

  apiKeyBanner: document.getElementById('apiKeyBanner'),
  goToSettingsBtn: document.getElementById('goToSettingsBtn'),

  quickPromptsList: document.getElementById('quickPromptsList'),
  addQuickPromptBtn: document.getElementById('addQuickPromptBtn'),
  chatStream: document.getElementById('chatStream'),

  liveStepsBar: document.getElementById('liveStepsBar'),
  liveStepText: document.getElementById('liveStepText'),
  liveTimerPill: document.getElementById('liveTimerPill'),
  liveStepsLog: document.getElementById('liveStepsLog'),
  stopAgentBtn: document.getElementById('stopAgentBtn'),

  selectionPreview: document.getElementById('selectionPreview'),
  selectionCharsPill: document.getElementById('selectionCharsPill'),
  selectionPreviewText: document.getElementById('selectionPreviewText'),
  removeSelectionBtn: document.getElementById('removeSelectionBtn'),
  selectionActionChips: Array.from(document.querySelectorAll('.sel-act-chip')),

  screenshotPreview: document.getElementById('screenshotPreview'),
  screenshotCountPill: document.getElementById('screenshotCountPill'),
  screenshotGallery: document.getElementById('screenshotGallery'),
  clearAllScreenshotsBtn: document.getElementById('clearAllScreenshotsBtn'),
  camCountBadge: document.getElementById('camCountBadge'),

  modeSlider: document.getElementById('modeSlider'),
  modeBtnChat: document.getElementById('modeBtnChat'),
  modeBtnAgent: document.getElementById('modeBtnAgent'),
  modeHintBadge: document.getElementById('modeHintBadge'),

  captureScreenshotBtn: document.getElementById('captureScreenshotBtn'),
  chatInput: document.getElementById('chatInput'),
  sendMsgBtn: document.getElementById('sendMsgBtn'),

  // Profile
  profileForm: document.getElementById('profileForm'),
  profileFullName: document.getElementById('profileFullName'),
  profileEmail: document.getElementById('profileEmail'),
  profilePhone: document.getElementById('profilePhone'),
  profileAddress: document.getElementById('profileAddress'),
  profileBio: document.getElementById('profileBio'),
  addCustomFieldBtn: document.getElementById('addCustomFieldBtn'),
  customFieldsList: document.getElementById('customFieldsList'),

  // Settings
  settingsForm: document.getElementById('settingsForm'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  toggleApiKeyBtn: document.getElementById('toggleApiKeyBtn'),
  testApiKeyBtn: document.getElementById('testApiKeyBtn'),
  testStatusMsg: document.getElementById('testStatusMsg'),
  apiKeyHint: document.getElementById('apiKeyHint'),
  modelFieldGroup: document.getElementById('modelFieldGroup'),
  modelsCountPill: document.getElementById('modelsCountPill'),
  refreshModelsBtn: document.getElementById('refreshModelsBtn'),
  modelSelect: document.getElementById('modelSelect'),
  customModelGroup: document.getElementById('customModelGroup'),
  customModelInput: document.getElementById('customModelInput'),
  visualHighlightToggle: document.getElementById('visualHighlightToggle'),
  quickAskToggle: document.getElementById('quickAskToggle'),
  sensitiveKeywordsInput: document.getElementById('sensitiveKeywordsInput'),

  // Secure Local Input Modal
  secureInputModal: document.getElementById('secureInputModal'),
  closeSecureModalBtn: document.getElementById('closeSecureModalBtn'),
  confirmSecureTopBtn: document.getElementById('confirmSecureTopBtn'),
  secureInputForm: document.getElementById('secureInputForm'),
  secureModalTitle: document.getElementById('secureModalTitle'),
  secureModalDesc: document.getElementById('secureModalDesc'),
  secureModalFields: document.getElementById('secureModalFields'),

  // Add Quick Prompt Modal
  quickPromptModal: document.getElementById('quickPromptModal'),
  closeQpModalBtn: document.getElementById('closeQpModalBtn'),
  quickPromptForm: document.getElementById('quickPromptForm'),
  qpLabelInput: document.getElementById('qpLabelInput'),
  qpTextInput: document.getElementById('qpTextInput'),
  qpModeSelect: document.getElementById('qpModeSelect'),

  toastHost: document.getElementById('toastHost')
};

// ============================================================================
// Safe SVG Icon Builder (Zero innerHTML)
// ============================================================================

const SVG_NS = 'http://www.w3.org/2000/svg';

function makeSvg(paths, size = 16, viewBox = '0 0 24 24') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const def of paths) {
    const node = document.createElementNS(SVG_NS, def.tag || 'path');
    for (const [k, v] of Object.entries(def)) {
      if (k === 'tag') continue;
      node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  }
  return svg;
}

const Icons = {
  sparkle: (size = 16) => makeSvg([
    { d: 'M12 2.4L14.35 9.65L21.6 12L14.35 14.35L12 21.6L9.65 14.35L2.4 12L9.65 9.65L12 2.4Z', fill: 'currentColor' }
  ], size),
  copy: (size = 13) => makeSvg([
    { tag: 'rect', x: '9', y: '9', width: '13', height: '13', rx: '2', stroke: 'currentColor', 'stroke-width': '2' },
    { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }
  ], size),
  check: (size = 13) => makeSvg([
    { d: 'M20 6L9 17L4 12', stroke: 'currentColor', 'stroke-width': '2.3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  shieldAlert: (size = 22) => makeSvg([
    { d: 'M12 2L4 5V11C4 16.55 7.42 21.74 12 23C16.58 21.74 20 16.55 20 11V5L12 2Z', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linejoin': 'round' },
    { d: 'M12 8V13M12 16.5H12.01', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round' }
  ], size),
  key: (size = 21) => makeSvg([
    { d: 'M21 2L19 4M11.39 11.61A5.5 5.5 0 1 1 7.5 10A5.5 5.5 0 0 1 11.39 11.61ZM11.39 11.61L15.5 7.5M15.5 7.5L18.5 10.5L22 7L19 4M15.5 7.5L19 4', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  eye: (size = 16) => makeSvg([
    { d: 'M1 12S5 4 12 4S23 12 23 12S19 20 12 20S1 12 1 12Z', stroke: 'currentColor', 'stroke-width': '1.85' },
    { tag: 'circle', cx: '12', cy: '12', r: '3', stroke: 'currentColor', 'stroke-width': '1.85' }
  ], size),
  eyeOff: (size = 16) => makeSvg([
    { d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20C5 20 1 12 1 12A18.45 18.45 0 0 1 5.06 6.06M9.9 4.24A9.12 9.12 0 0 1 12 4C19 4 23 12 23 12A18.5 18.5 0 0 1 20.84 15.19M1 1L23 23', stroke: 'currentColor', 'stroke-width': '1.85', 'stroke-linecap': 'round' }
  ], size),
  trash: (size = 14) => makeSvg([
    { d: 'M3 6H21M8 6V4H16V6M19 6L18 20H6L5 6', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  summary: (size = 17) => makeSvg([
    { d: 'M4 6H20M4 12H16M4 18H12', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }
  ], size),
  form: (size = 17) => makeSvg([
    { tag: 'rect', x: '3', y: '4', width: '18', height: '16', rx: '3', stroke: 'currentColor', 'stroke-width': '1.9' },
    { d: 'M7 9H17M7 13H13', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round' }
  ], size),
  camera: (size = 17) => makeSvg([
    { d: 'M23 19C23 20.1 22.1 21 21 21H3C1.9 21 1 20.1 1 19V8C1 6.9 1.9 6 3 6H7L9 3H15L17 6H21C22.1 6 23 6.9 23 8V19Z', stroke: 'currentColor', 'stroke-width': '1.85', 'stroke-linejoin': 'round' },
    { tag: 'circle', cx: '12', cy: '13', r: '3.5', stroke: 'currentColor', 'stroke-width': '1.85' }
  ], size),
  download: (size = 11) => makeSvg([
    { d: 'M12 3V15M12 15L7 10M12 15L17 10M4 17V19C4 20.1 4.9 21 6 21H18C19.1 21 20 20.1 20 19V17', stroke: 'currentColor', 'stroke-width': '2.1', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  close: (size = 11) => makeSvg([
    { d: 'M18 6L6 18M6 6L18 18', stroke: 'currentColor', 'stroke-width': '2.3', 'stroke-linecap': 'round' }
  ], size)
};

// ============================================================================
// Safe Markdown-to-DOM Renderer (Zero innerHTML — XSS Safe)
// ============================================================================

function appendInlineMarkdown(parent, text) {
  const rx = /(`[^`]+`|\*\*[^*]+\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  let m;
  while ((m = rx.exec(text)) !== null) {
    if (m.index > last) {
      parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    }
    const token = m[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      const code = document.createElement('code');
      code.className = 'md-inline-code';
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    } else if (m[2] && m[3]) {
      const a = document.createElement('a');
      a.className = 'md-link';
      a.textContent = m[2];
      a.href = m[3];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      parent.appendChild(a);
    }
    last = rx.lastIndex;
  }
  if (last < text.length) {
    parent.appendChild(document.createTextNode(text.slice(last)));
  }
}

function renderSafeMarkdown(container, rawText) {
  container.textContent = '';
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let inCode = false;
  let codeBuf = [];

  const flushCode = () => {
    const pre = document.createElement('pre');
    pre.className = 'md-code-block';
    const code = document.createElement('code');
    code.textContent = codeBuf.join('\n');
    pre.appendChild(code);
    container.appendChild(pre);
    codeBuf = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        inCode = false;
        flushCode();
      }
      i++;
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      i++;
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const h = document.createElement('div');
      h.className = `md-h${heading[1].length}`;
      appendInlineMarkdown(h, heading[2]);
      container.appendChild(h);
      i++;
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const ul = document.createElement('ul');
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const li = document.createElement('li');
        appendInlineMarkdown(li, lines[i].replace(/^\s*[-*•]\s+/, ''));
        ul.appendChild(li);
        i++;
      }
      container.appendChild(ul);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const ol = document.createElement('ol');
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const li = document.createElement('li');
        appendInlineMarkdown(li, lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        ol.appendChild(li);
        i++;
      }
      container.appendChild(ol);
      continue;
    }

    const p = document.createElement('p');
    appendInlineMarkdown(p, line);
    container.appendChild(p);
    i++;
  }

  if (inCode && codeBuf.length > 0) flushCode();
}

// ============================================================================
// Toast Notifications
// ============================================================================

function showToast(message, variant = 'default') {
  const pill = document.createElement('div');
  pill.className = `toast-pill ${variant}`;
  if (variant === 'success') {
    pill.appendChild(Icons.check(14));
  }
  const span = document.createElement('span');
  span.textContent = message;
  pill.appendChild(span);
  el.toastHost.appendChild(pill);

  setTimeout(() => {
    pill.classList.add('out');
    setTimeout(() => pill.remove(), 200);
  }, 2400);
}

// ============================================================================
// Keep-Alive Connection to Background Service Worker
// ============================================================================

function connectBackgroundPort() {
  try {
    bgPort = chrome.runtime.connect({ name: 'nova-sidepanel' });
  } catch (_) {
    return;
  }

  bgPort.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.tabId !== undefined && msg.tabId !== currentTabId) return;

    switch (msg.type) {
      case 'TAB_SESSION_UPDATED':
        refreshActiveTabSession();
        break;

      case 'AGENT_STATUS':
        isTabRunning = Boolean(msg.running);
        currentRunStartedAt = isTabRunning ? (msg.startedAt || Date.now()) : null;
        if (!isTabRunning) {
          pendingGate = null;
          pendingSecureInput = null;
        }
        renderLiveStepsBar();
        updateComposerAvailability();
        break;

      case 'AGENT_STEP':
        if (msg.step) {
          liveSteps.push(msg.step);
          if (liveSteps.length > 20) liveSteps.shift();
          renderLiveStepsBar();
        }
        break;

      case 'SAFETY_GATE_REQUEST':
        pendingGate = msg.gate || null;
        renderChatStream(true);
        break;

      case 'SECURE_INPUT_REQUEST':
        pendingSecureInput = msg.request || null;
        renderChatStream(true);
        break;

      case 'SELECTION_UPDATED':
        setStagedSelection(msg.text || '');
        break;
    }
  });

  bgPort.onDisconnect.addListener(() => {
    bgPort = null;
    setTimeout(connectBackgroundPort, 800);
  });

  clearInterval(keepAliveInterval);
  keepAliveInterval = setInterval(() => {
    if (bgPort) {
      try {
        bgPort.postMessage({ type: 'PING_KEEPALIVE' });
      } catch (_) {}
    }
  }, 20000);
}

// ============================================================================
// Tab Switching, Navigation & Mode Slider
// ============================================================================

function switchMainTab(tabName) {
  const indexMap = { chat: 0, profile: 1, settings: 2 };
  const idx = indexMap[tabName] ?? 0;

  // In RTL, slider starts at right: 3.5px and translates negatively to the left
  el.navSlider.style.transform = `translateX(${-idx * 100}%)`;

  el.navTabs.forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  Object.entries(el.panels).forEach(([key, panel]) => {
    panel.classList.toggle('active', key === tabName);
  });
}

function setInteractionMode(mode, persist = true) {
  activeMode = mode === 'agent' ? 'agent' : 'chat';
  const isAgent = activeMode === 'agent';

  // In RTL, option 0 (chat) is on the right, option 1 (agent) shifts -100% left
  el.modeSlider.style.transform = isAgent ? 'translateX(-100%)' : 'translateX(0%)';
  el.modeBtnChat.classList.toggle('active', !isAgent);
  el.modeBtnAgent.classList.toggle('active', isAgent);
  el.modeBtnChat.setAttribute('aria-checked', String(!isAgent));
  el.modeBtnAgent.setAttribute('aria-checked', String(isAgent));

  if (isAgent) {
    el.modeHintBadge.textContent = 'تعبئة ونقر تلقائي';
    el.modeHintBadge.classList.add('agent-active');
    el.chatInput.placeholder = 'اطلب من Nova تعبئة نموذج، النقر، أو تنفيذ مهمة...';
  } else {
    el.modeHintBadge.textContent = 'توفير التوكنز';
    el.modeHintBadge.classList.remove('agent-active');
    el.chatInput.placeholder = 'اسأل Nova عن الصفحة أو أرفق لقطة شاشة...';
  }

  if (persist) {
    currentSettings.interactionMode = activeMode;
    chrome.storage.local.set({ nova_settings: currentSettings }).catch(() => {});
  }
}

// ============================================================================
// Active Browser Tab Tracking (Per-Tab Chat History)
// ============================================================================

function isRestrictedUrl(url) {
  if (!url) return true;
  return RESTRICTED_URL_PATTERNS.some((rx) => rx.test(url));
}

function updateHeaderTabInfo(tab) {
  if (!tab) return;
  currentTabUrl = tab.url || '';
  const restricted = isRestrictedUrl(currentTabUrl);
  el.tabStatusDot.classList.toggle('restricted', restricted);

  if (restricted) {
    el.activeTabDomain.textContent = 'صفحة محمية من المتصفح';
    return;
  }

  try {
    const parsed = new URL(currentTabUrl);
    el.activeTabDomain.textContent = parsed.hostname.replace(/^www\./, '');
  } catch (_) {
    el.activeTabDomain.textContent = tab.title || 'التبويب الحالي';
  }
}

async function syncToActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || typeof tab.id !== 'number') return;

    const changed = tab.id !== currentTabId;
    currentTabId = tab.id;
    updateHeaderTabInfo(tab);

    if (changed) {
      // Clear staged screenshot & load selection for the newly focused tab
      clearStagedScreenshot();
      clearStagedSelection(false);
      closeSecureInputModal(false);
    }

    await refreshActiveTabSession();
    await loadCurrentTabSelection();
  } catch (_) {}
}

async function refreshActiveTabSession() {
  if (typeof currentTabId !== 'number') return;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'GET_TAB_SESSION',
      tabId: currentTabId
    });
    if (!res || !res.ok) return;

    const prevTokens = currentSession ? currentSession.totalTokens : 0;
    currentSession = res.session;
    isTabRunning = Boolean(res.running);
    currentRunStartedAt = isTabRunning ? (res.startedAt || currentRunStartedAt || Date.now()) : null;
    liveSteps = Array.isArray(res.steps) ? res.steps : [];
    pendingGate = res.pendingGate || null;
    pendingSecureInput = res.pendingSecureInput || null;

    updateTokenDisplay(
      currentSession.totalTokens || 0,
      prevTokens,
      currentSession.promptTokens || 0,
      currentSession.candidateTokens || 0
    );
    renderLiveStepsBar();
    renderChatStream(true);
    updateComposerAvailability();
  } catch (_) {}
}

function updateTokenDisplay(totalTokens, prevTokens = 0, promptTokens = 0, candidateTokens = 0) {
  el.tokenCountValue.textContent = Number(totalTokens || 0).toLocaleString('en-US');
  el.tokenCounterPill.title =
    `إجمالي التوكنز في هذا التبويب: ${Number(totalTokens || 0).toLocaleString('en-US')}\n` +
    `• الإدخال (Prompt): ${Number(promptTokens || 0).toLocaleString('en-US')}\n` +
    `• الإخراج (Output): ${Number(candidateTokens || 0).toLocaleString('en-US')}`;
  if (totalTokens > prevTokens) {
    el.tokenCounterPill.classList.remove('bump');
    void el.tokenCounterPill.offsetWidth;
    el.tokenCounterPill.classList.add('bump');
    setTimeout(() => el.tokenCounterPill.classList.remove('bump'), 340);
  }
}

function updateComposerAvailability() {
  el.sendMsgBtn.disabled = isTabRunning;
}

// ============================================================================
// Chat Stream Rendering (Messages, Welcome State, Safety Gate, Secure Input)
// ============================================================================

function renderWelcomeState() {
  const wrap = document.createElement('div');
  wrap.className = 'welcome-state';

  const orb = document.createElement('div');
  orb.className = 'welcome-orb';
  orb.appendChild(Icons.sparkle(26));

  const title = document.createElement('h1');
  title.className = 'welcome-title';
  title.textContent = 'أهلاً بك في Nova';

  const sub = document.createElement('p');
  sub.className = 'welcome-sub';
  sub.textContent = 'مساعدك الشخصي لتلخيص الصفحات، تحليل الصور، وتعبئة النماذج بذكاء وأمان.';

  const cards = document.createElement('div');
  cards.className = 'welcome-cards';

  const starters = [
    {
      icon: Icons.summary(17),
      title: 'لخّص الصفحة الحالية',
      desc: 'قراءة سريعة وموفّرة للتوكنز في نقاط واضحة',
      prompt: 'لخّص الصفحة الحالية في نقاط منظمة ومختصرة.',
      mode: 'chat'
    },
    {
      icon: Icons.form(17),
      title: 'عبّئ النموذج ببياناتي',
      desc: 'تعبئة ذكية + نموذج محلي آمن لكلمات المرور',
      prompt: 'افحص النموذج في هذه الصفحة وعبّئه باستخدام بيانات ملفي الشخصي، واستخدم الإدخال الآمن لأي كلمة مرور أو حقل ناقص.',
      mode: 'agent'
    },
    {
      icon: Icons.camera(17),
      title: 'التقط صورة وحلّلها',
      desc: 'تصوير الصفحة وإرسالها مباشرة لـ Gemini Vision',
      action: 'screenshot'
    }
  ];

  for (const item of starters) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'welcome-card';

    const iconBox = document.createElement('div');
    iconBox.className = 'welcome-card-icon';
    iconBox.appendChild(item.icon);

    const textCol = document.createElement('div');
    textCol.className = 'welcome-card-text';

    const cTitle = document.createElement('span');
    cTitle.className = 'welcome-card-title';
    cTitle.textContent = item.title;

    const cDesc = document.createElement('span');
    cDesc.className = 'welcome-card-desc';
    cDesc.textContent = item.desc;

    textCol.appendChild(cTitle);
    textCol.appendChild(cDesc);
    card.appendChild(iconBox);
    card.appendChild(textCol);

    card.addEventListener('click', () => {
      if (item.action === 'screenshot') {
        captureTabScreenshot();
      } else {
        setInteractionMode(item.mode);
        sendMessage(item.prompt);
      }
    });

    cards.appendChild(card);
  }

  wrap.appendChild(orb);
  wrap.appendChild(title);
  wrap.appendChild(sub);
  wrap.appendChild(cards);
  return wrap;
}

async function copyTextSafely(text) {
  const value = String(text || '');
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch (_) {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (__) {
      return false;
    }
  }
}

function buildMessageElement(msg) {
  if (msg.role === 'divider') {
    const div = document.createElement('div');
    div.className = 'page-divider';
    const pill = document.createElement('span');
    pill.className = 'page-divider-pill';
    pill.textContent = msg.text;
    pill.title = msg.url || msg.text;
    div.appendChild(pill);
    return div;
  }

  if (msg.role === 'system') {
    const div = document.createElement('div');
    div.className = 'msg-system';
    div.textContent = msg.text;
    return div;
  }

  if (msg.role === 'error') {
    const div = document.createElement('div');
    div.className = 'msg-error';
    div.textContent = msg.text;
    return div;
  }

  if (msg.role === 'user') {
    const row = document.createElement('div');
    row.className = 'msg-row user';

    const wrap = document.createElement('div');
    wrap.className = 'msg-user-wrap';

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble-user';

    const imgList = Array.isArray(msg.imagePreviews) && msg.imagePreviews.length > 0
      ? msg.imagePreviews
      : (msg.imagePreview ? [msg.imagePreview] : []);

    if (imgList.length > 0) {
      const grid = document.createElement('div');
      grid.className = `msg-user-imgs-grid${imgList.length === 1 ? ' single' : ''}`;
      imgList.forEach((src, i) => {
        const img = document.createElement('img');
        img.className = 'msg-user-img';
        img.src = src;
        img.alt = `لقطة شاشة ${i + 1}`;
        grid.appendChild(img);
      });
      bubble.appendChild(grid);
    }

    if (msg.selectedQuote) {
      const quote = document.createElement('div');
      quote.className = 'msg-user-quote';
      quote.textContent = msg.selectedQuote;
      bubble.appendChild(quote);
    }

    const txt = document.createElement('div');
    txt.textContent = msg.text || '';
    bubble.appendChild(txt);

    wrap.appendChild(bubble);

    const copyTextPayload = (msg.text && msg.text.trim()) ? msg.text : (msg.selectedQuote || '');
    if (copyTextPayload) {
      const userCopyBtn = document.createElement('button');
      userCopyBtn.type = 'button';
      userCopyBtn.className = 'msg-user-copy-btn';
      userCopyBtn.title = 'نسخ رسالتك';
      userCopyBtn.setAttribute('aria-label', 'نسخ رسالتك');
      userCopyBtn.appendChild(Icons.copy(12));
      const copyLbl = document.createElement('span');
      copyLbl.textContent = 'نسخ';
      userCopyBtn.appendChild(copyLbl);

      let resetTimer = null;
      userCopyBtn.addEventListener('click', async () => {
        const ok = await copyTextSafely(copyTextPayload);
        if (!ok) return;
        clearTimeout(resetTimer);
        userCopyBtn.classList.add('copied');
        userCopyBtn.textContent = '';
        userCopyBtn.appendChild(Icons.check(12));
        const done = document.createElement('span');
        done.textContent = 'تم النسخ';
        userCopyBtn.appendChild(done);
        resetTimer = setTimeout(() => {
          userCopyBtn.classList.remove('copied');
          userCopyBtn.textContent = '';
          userCopyBtn.appendChild(Icons.copy(12));
          const reset = document.createElement('span');
          reset.textContent = 'نسخ';
          userCopyBtn.appendChild(reset);
        }, 1500);
      });

      wrap.appendChild(userCopyBtn);
    }

    row.appendChild(wrap);
    return row;
  }

  // Assistant Message Card
  const row = document.createElement('div');
  row.className = 'msg-row assistant';

  const card = document.createElement('div');
  card.className = 'msg-card-assistant';

  const head = document.createElement('div');
  head.className = 'msg-assistant-head';

  const brand = document.createElement('div');
  brand.className = 'msg-assistant-brand';
  const dot = document.createElement('span');
  dot.className = 'msg-assistant-dot';
  dot.appendChild(Icons.sparkle(11));
  const brandLabel = document.createElement('span');
  brandLabel.textContent = 'Nova';
  brand.appendChild(dot);
  brand.appendChild(brandLabel);

  if (typeof msg.durationMs === 'number' && msg.durationMs > 0) {
    const durPill = document.createElement('span');
    durPill.className = 'msg-duration-pill';
    const shortMdl = msg.model ? msg.model.replace(/^gemini-/i, '') : '';
    durPill.textContent = msg.failedOver && shortMdl
      ? `⚡ ${formatDurationArabic(msg.durationMs)} • ${shortMdl}`
      : `⏱ ${formatDurationArabic(msg.durationMs)}`;
    durPill.title = msg.failedOver
      ? `تم التبديل الفوري إلى ${msg.model} لتفادي زحام الطلبات`
      : `الوقت المستغرق (${msg.model || 'Gemini'})`;
    brand.appendChild(durPill);
  }

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'msg-copy-btn';
  copyBtn.appendChild(Icons.copy(12));
  const copyTxt = document.createElement('span');
  copyTxt.textContent = 'نسخ';
  copyBtn.appendChild(copyTxt);

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(msg.text || '');
      copyBtn.classList.add('copied');
      copyBtn.textContent = '';
      copyBtn.appendChild(Icons.check(12));
      const done = document.createElement('span');
      done.textContent = 'تم النسخ';
      copyBtn.appendChild(done);
      setTimeout(() => {
        copyBtn.classList.remove('copied');
        copyBtn.textContent = '';
        copyBtn.appendChild(Icons.copy(12));
        const reset = document.createElement('span');
        reset.textContent = 'نسخ';
        copyBtn.appendChild(reset);
      }, 1500);
    } catch (_) {}
  });

  head.appendChild(brand);
  head.appendChild(copyBtn);
  card.appendChild(head);

  if (Array.isArray(msg.stepsSummary) && msg.stepsSummary.length > 0) {
    const details = document.createElement('details');
    details.className = 'msg-steps-summary';
    const summary = document.createElement('summary');
    summary.textContent = `✓ خطوات منفّذة (${msg.stepsSummary.length})`;
    const ul = document.createElement('ul');
    ul.className = 'msg-steps-ul';
    for (const s of msg.stepsSummary) {
      const li = document.createElement('li');
      li.textContent = s;
      ul.appendChild(li);
    }
    details.appendChild(summary);
    details.appendChild(ul);
    card.appendChild(details);
  }

  const body = document.createElement('div');
  body.className = 'md-body';
  renderSafeMarkdown(body, msg.text || '');
  card.appendChild(body);

  row.appendChild(card);
  return row;
}

function buildSafetyGateCard(gate) {
  const card = document.createElement('div');
  card.className = 'action-card safety-card';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'action-card-icon-wrap';
  iconWrap.appendChild(Icons.shieldAlert(22));

  const eyebrow = document.createElement('div');
  eyebrow.className = 'action-card-eyebrow';
  eyebrow.textContent = 'بوابة الأمان — تأكيد إلزامي';

  const title = document.createElement('h3');
  title.className = 'action-card-title';
  title.textContent = 'هل تريد تنفيذ هذا النقر الحساس؟';

  const desc = document.createElement('p');
  desc.className = 'action-card-desc';
  desc.textContent = 'تم تمييز الزر داخل الصفحة بإطار برتقالي لتتمكن من مراجعته قبل التنفيذ.';

  const preview = document.createElement('div');
  preview.className = 'safety-target-preview';

  const tName = document.createElement('div');
  tName.className = 'safety-target-name';
  tName.textContent = `العنصر: ${gate.elementInfo.displayName || '#' + gate.elementInfo.id}`;

  const tMeta = document.createElement('div');
  tMeta.className = 'safety-target-meta';
  const reasonText = Array.isArray(gate.reasons) && gate.reasons.length ? gate.reasons.join(' • ') : 'إجراء حساس';
  tMeta.textContent = `السبب: ${reasonText} (${gate.elementInfo.tag || 'button'})`;

  preview.appendChild(tName);
  preview.appendChild(tMeta);

  const btns = document.createElement('div');
  btns.className = 'action-card-btns';

  const approveBtn = document.createElement('button');
  approveBtn.type = 'button';
  approveBtn.className = 'btn-confirm-danger';
  approveBtn.textContent = 'تأكيد التنفيذ';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-cancel-soft';
  cancelBtn.textContent = 'إلغاء';

  const resolveGate = async (approved) => {
    approveBtn.disabled = true;
    cancelBtn.disabled = true;
    pendingGate = null;
    await chrome.runtime.sendMessage({
      type: 'RESOLVE_SAFETY_GATE',
      tabId: currentTabId,
      gateId: gate.gateId,
      approved
    }).catch(() => {});
    renderChatStream(true);
  };

  approveBtn.addEventListener('click', () => resolveGate(true));
  cancelBtn.addEventListener('click', () => resolveGate(false));

  btns.appendChild(approveBtn);
  btns.appendChild(cancelBtn);

  card.appendChild(iconWrap);
  card.appendChild(eyebrow);
  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(preview);
  card.appendChild(btns);
  return card;
}

function buildSecureInputCard(request) {
  const card = document.createElement('div');
  card.className = 'action-card secure-card';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'action-card-icon-wrap';
  iconWrap.appendChild(Icons.key(20));

  const eyebrow = document.createElement('div');
  eyebrow.className = 'action-card-eyebrow';
  eyebrow.textContent = 'إجراء مطلوب • إدخال محلي آمن';

  const title = document.createElement('h3');
  title.className = 'action-card-title';
  title.textContent = request.title || 'بيانات مطلوبة للموقع';

  const desc = document.createElement('p');
  desc.className = 'action-card-desc';
  desc.textContent = request.description || 'أدخل البيانات لتعبئتها مباشرة داخل الصفحة بدون إرسالها لسيرفر الذكاء الاصطناعي.';

  const btns = document.createElement('div');
  btns.className = 'action-card-btns stacked';

  const continueBtn = document.createElement('button');
  continueBtn.type = 'button';
  continueBtn.className = 'btn-confirm-primary';
  continueBtn.textContent = 'متابعة وإدخال البيانات';
  continueBtn.addEventListener('click', () => openSecureInputModal(request));

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-cancel-soft';
  cancelBtn.textContent = 'إلغاء';
  cancelBtn.addEventListener('click', async () => {
    pendingSecureInput = null;
    await chrome.runtime.sendMessage({
      type: 'RESOLVE_SECURE_INPUT',
      tabId: currentTabId,
      requestId: request.requestId,
      submitted: false,
      filledFields: []
    }).catch(() => {});
    renderChatStream(true);
  });

  btns.appendChild(continueBtn);
  btns.appendChild(cancelBtn);

  card.appendChild(iconWrap);
  card.appendChild(eyebrow);
  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(btns);
  return card;
}

function renderChatStream(scrollToBottom = false) {
  el.chatStream.textContent = '';

  const messages = currentSession && Array.isArray(currentSession.messages)
    ? currentSession.messages
    : [];

  if (messages.length === 0 && !pendingGate && !pendingSecureInput) {
    el.chatStream.appendChild(renderWelcomeState());
    return;
  }

  for (const msg of messages) {
    el.chatStream.appendChild(buildMessageElement(msg));
  }

  if (pendingGate) {
    el.chatStream.appendChild(buildSafetyGateCard(pendingGate));
  }

  if (pendingSecureInput) {
    el.chatStream.appendChild(buildSecureInputCard(pendingSecureInput));
  }

  if (scrollToBottom) {
    requestAnimationFrame(() => {
      el.chatStream.scrollTop = el.chatStream.scrollHeight;
    });
  }
}

function formatDurationArabic(ms) {
  const totalSec = Math.max(0.1, (Number(ms) || 0) / 1000);
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)} ث`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.round(totalSec % 60);
  return `${mins} د ${remSec} ث`;
}

function updateLiveTimerTick() {
  if (!isTabRunning || !currentRunStartedAt) {
    clearInterval(liveTimerInterval);
    liveTimerInterval = null;
    return;
  }
  const elapsed = Math.max(0, Date.now() - currentRunStartedAt);
  el.liveTimerPill.textContent = `⏱ ${formatDurationArabic(elapsed)}`;
}

function renderLiveStepsBar() {
  if (!isTabRunning) {
    el.liveStepsBar.classList.add('hidden');
    el.liveStepsLog.textContent = '';
    clearInterval(liveTimerInterval);
    liveTimerInterval = null;
    return;
  }

  el.liveStepsBar.classList.remove('hidden');
  if (!currentRunStartedAt) currentRunStartedAt = Date.now();
  updateLiveTimerTick();
  if (!liveTimerInterval) {
    liveTimerInterval = setInterval(updateLiveTimerTick, 100);
  }

  const latest = liveSteps[liveSteps.length - 1];
  el.liveStepText.textContent = latest ? latest.text : 'جاري التفكير والتحليل...';

  el.liveStepsLog.textContent = '';
  const recentHistory = liveSteps.slice(-5, -1);
  for (const step of recentHistory) {
    const row = document.createElement('div');
    row.className = 'step-log-item';
    const dot = document.createElement('span');
    dot.className = `step-dot ${step.stepType || 'tool'}`;
    const txt = document.createElement('span');
    txt.textContent = step.text;
    row.appendChild(dot);
    row.appendChild(txt);
    el.liveStepsLog.appendChild(row);
  }
  el.liveStepsLog.scrollTop = el.liveStepsLog.scrollHeight;
}

// ============================================================================
// Zero-Knowledge Local Secure Input Modal (Side Panel -> Content Script ONLY)
// ============================================================================

let activeSecureModalRequest = null;

function openSecureInputModal(request) {
  activeSecureModalRequest = request;
  el.secureModalTitle.textContent = request.title || 'بيانات مطلوبة';
  el.secureModalDesc.textContent = request.description || '';
  el.secureModalFields.textContent = '';

  const fields = Array.isArray(request.fields) ? request.fields : [];
  fields.forEach((field, idx) => {
    const group = document.createElement('div');
    group.className = 'field-group';

    const label = document.createElement('label');
    const inputId = `sec_field_${idx}`;
    label.setAttribute('for', inputId);
    label.textContent = field.label || `حقل ${idx + 1}`;
    if (field.required) {
      const star = document.createElement('span');
      star.className = 'req-star';
      star.textContent = ' *';
      label.appendChild(star);
    }

    const isPass = field.input_type === 'password';
    const input = document.createElement('input');
    input.id = inputId;
    input.type = isPass ? 'password' : (field.input_type || 'text');
    input.required = Boolean(field.required);
    input.placeholder = field.placeholder || '';
    input.dataset.agentId = field.agent_id || '';
    input.dataset.fieldLabel = field.label || '';
    input.autocomplete = 'off';
    if (['email', 'password', 'tel', 'number'].includes(field.input_type)) {
      input.dir = 'ltr';
      input.className = 'ltr-input';
    }

    group.appendChild(label);

    if (isPass) {
      const wrap = document.createElement('div');
      wrap.className = 'password-input-wrap';

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'eye-toggle-btn';
      eyeBtn.title = 'إظهار / إخفاء كلمة المرور';
      eyeBtn.appendChild(Icons.eye(16));

      eyeBtn.addEventListener('click', () => {
        const revealed = input.type === 'text';
        input.type = revealed ? 'password' : 'text';
        eyeBtn.textContent = '';
        eyeBtn.appendChild(revealed ? Icons.eye(16) : Icons.eyeOff(16));
      });

      wrap.appendChild(input);
      wrap.appendChild(eyeBtn);
      group.appendChild(wrap);
    } else {
      group.appendChild(input);
    }

    el.secureModalFields.appendChild(group);
  });

  el.secureInputModal.classList.remove('hidden');
  const firstInput = el.secureModalFields.querySelector('input');
  if (firstInput) setTimeout(() => firstInput.focus(), 60);
}

function closeSecureInputModal(wipeOnly = true) {
  // Wipe all sensitive field values from DOM immediately
  el.secureModalFields.querySelectorAll('input').forEach((inp) => {
    inp.value = '';
  });
  el.secureModalFields.textContent = '';
  el.secureInputModal.classList.add('hidden');
  if (wipeOnly) {
    activeSecureModalRequest = null;
  }
}

async function submitSecureInputModal(e) {
  if (e) e.preventDefault();
  if (!activeSecureModalRequest || typeof currentTabId !== 'number') return;

  const request = activeSecureModalRequest;
  const inputs = Array.from(el.secureModalFields.querySelectorAll('input'));
  const fieldsPayload = [];

  for (const inp of inputs) {
    if (inp.required && !inp.value.trim()) {
      inp.focus();
      showToast('يرجى تعبئة الحقول المطلوبة.', 'error');
      return;
    }
    fieldsPayload.push({
      agent_id: inp.dataset.agentId,
      label: inp.dataset.fieldLabel,
      value: inp.value
    });
  }

  try {
    // Ensure content script is ready
    await chrome.runtime.sendMessage({ type: 'ENSURE_CONTENT_SCRIPT', tabId: currentTabId });

    // ZERO-KNOWLEDGE LOCAL FILL: Values travel directly SidePanel -> Content Script, NEVER to background/Gemini!
    const fillRes = await chrome.tabs.sendMessage(currentTabId, {
      type: 'FILL_SECURE_FIELDS',
      fields: fieldsPayload,
      visualHighlight: currentSettings.visualHighlight !== false
    });

    // Immediately zero out sensitive strings in memory & DOM
    fieldsPayload.forEach((f) => {
      f.value = '';
    });
    closeSecureInputModal(true);

    if (!fillRes || !fillRes.ok) {
      showToast((fillRes && fillRes.error) || 'تعذّر تعبئة الحقول في الصفحة.', 'error');
      return;
    }

    pendingSecureInput = null;
    showToast('تمت تعبئة بياناتك محلياً بأمان بدون إرسالها للسيرفر', 'success');

    // Report ONLY field labels & success status to background.js -> Gemini
    await chrome.runtime.sendMessage({
      type: 'RESOLVE_SECURE_INPUT',
      tabId: currentTabId,
      requestId: request.requestId,
      submitted: true,
      filledFields: fillRes.filledLabels || []
    });

    renderChatStream(true);
  } catch (_) {
    fieldsPayload.forEach((f) => {
      f.value = '';
    });
    showToast('انقطع الاتصال بالصفحة. تأكد أنها مفتوحة وأعد المحاولة.', 'error');
  }
}

// ============================================================================
// Screenshot Capture, Compression & Device Download
// ============================================================================

function compressImageDataUrl(dataUrl, maxWidth, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      resolve({
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        width: w,
        height: h
      });
    };
    img.onerror = () => reject(new Error('تعذّر معالجة الصورة.'));
    img.src = dataUrl;
  });
}

function renderScreenshotGallery() {
  const count = pendingScreenshots.length;
  el.screenshotGallery.textContent = '';

  if (count === 0) {
    el.screenshotPreview.classList.add('hidden');
    el.camCountBadge.classList.add('hidden');
    el.camCountBadge.textContent = '0';
    return;
  }

  el.screenshotPreview.classList.remove('hidden');
  el.screenshotCountPill.textContent = `${count} / ${MAX_SCREENSHOTS}`;
  el.camCountBadge.textContent = String(count);
  el.camCountBadge.classList.remove('hidden');

  pendingScreenshots.forEach((shot, index) => {
    const card = document.createElement('div');
    card.className = 'shot-card';

    const img = document.createElement('img');
    img.src = shot.thumbnailDataUrl;
    img.alt = `لقطة شاشة ${index + 1}`;

    const idxTag = document.createElement('span');
    idxTag.className = 'shot-index-tag';
    idxTag.textContent = String(index + 1);

    const actions = document.createElement('div');
    actions.className = 'shot-card-actions';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'shot-mini-btn';
    dlBtn.title = `حفظ الصورة #${index + 1} على الجهاز`;
    dlBtn.appendChild(Icons.download(11));
    dlBtn.addEventListener('click', () => downloadSingleScreenshot(shot, index + 1));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'shot-mini-btn del';
    delBtn.title = `حذف الصورة #${index + 1}`;
    delBtn.appendChild(Icons.close(11));
    delBtn.addEventListener('click', () => {
      pendingScreenshots = pendingScreenshots.filter((s) => s.id !== shot.id);
      renderScreenshotGallery();
    });

    actions.appendChild(dlBtn);
    actions.appendChild(delBtn);

    card.appendChild(img);
    card.appendChild(idxTag);
    card.appendChild(actions);
    el.screenshotGallery.appendChild(card);
  });
}

async function captureTabScreenshot() {
  if (typeof currentTabId !== 'number') return;

  if (pendingScreenshots.length >= MAX_SCREENSHOTS) {
    showToast(`وصلت للحد الأقصى (${MAX_SCREENSHOTS} صور للرسالة الواحدة).`, 'error');
    return;
  }

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'CAPTURE_SCREENSHOT',
      tabId: currentTabId
    });
    if (!res || !res.ok || !res.dataUrl) {
      showToast((res && res.error) || 'تعذّر التقاط لقطة الشاشة.', 'error');
      return;
    }

    // Fast & crisp Vision compression: 1280px (0.82) for 1-2 shots, 1024px (0.76) for 3-5 shots (~4x faster upload!)
    const maxVisionWidth = pendingScreenshots.length < 2 ? 1280 : 1024;
    const visionQuality = pendingScreenshots.length < 2 ? 0.82 : 0.76;
    const [vision, thumb] = await Promise.all([
      compressImageDataUrl(res.dataUrl, maxVisionWidth, visionQuality),
      compressImageDataUrl(res.dataUrl, 340, 0.65)
    ]);

    pendingScreenshots.push({
      id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      originalDataUrl: res.dataUrl,
      visionDataUrl: vision.dataUrl,
      thumbnailDataUrl: thumb.dataUrl,
      width: vision.width,
      height: vision.height
    });

    renderScreenshotGallery();
    el.chatInput.focus();
    showToast(`تم التقاط الصورة (${pendingScreenshots.length} / ${MAX_SCREENSHOTS})`, 'success');
  } catch (_) {
    showToast('تعذّر التقاط لقطة الشاشة لهذه الصفحة.', 'error');
  }
}

function clearStagedScreenshot() {
  pendingScreenshots = [];
  renderScreenshotGallery();
}

function downloadSingleScreenshot(shot, indexNum) {
  if (!shot || !shot.originalDataUrl) return;
  const link = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  link.href = shot.originalDataUrl;
  link.download = `nova-screenshot-${indexNum}-${stamp}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast(`تم حفظ الصورة #${indexNum} على جهازك`, 'success');
}

// ============================================================================
// Live Highlighted Text Selection Sync (Page -> Side Panel)
// ============================================================================

function setStagedSelection(text) {
  const clean = String(text || '').trim().slice(0, 4000);
  if (clean.length <= 2) {
    clearStagedSelection(false);
    return;
  }
  pendingSelectionText = clean;
  el.selectionPreviewText.textContent = clean;
  el.selectionCharsPill.textContent = `${clean.length} حرف`;
  el.selectionPreview.classList.remove('hidden');
}

function clearStagedSelection(notifyBackground = true) {
  pendingSelectionText = '';
  el.selectionPreviewText.textContent = '';
  el.selectionPreview.classList.add('hidden');
  if (notifyBackground && typeof currentTabId === 'number') {
    chrome.runtime.sendMessage({ type: 'CLEAR_TAB_SELECTION', tabId: currentTabId }).catch(() => {});
  }
}

async function loadCurrentTabSelection() {
  if (typeof currentTabId !== 'number') return;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'GET_TAB_SELECTION',
      tabId: currentTabId
    });
    if (res && res.ok && res.text) {
      setStagedSelection(res.text);
    }
  } catch (_) {}
}

// ============================================================================
// Send Chat Message & Quick Prompts
// ============================================================================

async function sendMessage(overrideText = null) {
  if (isTabRunning || typeof currentTabId !== 'number') return;

  const text = (overrideText !== null ? overrideText : el.chatInput.value).trim();
  const hasImage = pendingScreenshots.length > 0;
  const hasSelection = Boolean(pendingSelectionText && pendingSelectionText.length > 2);

  if (!text && !hasImage && !hasSelection) return;

  if (!currentSettings.apiKey || !currentSettings.apiKey.trim()) {
    showToast('أضف مفتاح Gemini API أولاً في الإعدادات.', 'error');
    switchMainTab('settings');
    el.apiKeyInput.focus();
    return;
  }

  const images = pendingScreenshots.map((s) => s.visionDataUrl);
  const imageThumbnails = pendingScreenshots.map((s) => s.thumbnailDataUrl);
  const selectedText = hasSelection ? pendingSelectionText : null;

  if (overrideText === null) {
    el.chatInput.value = '';
    autoResizeTextarea();
  }
  clearStagedScreenshot();
  clearStagedSelection(true);

  liveSteps = [{ text: 'جاري الإرسال إلى Nova...', stepType: 'info' }];
  isTabRunning = true;
  currentRunStartedAt = Date.now();
  renderLiveStepsBar();
  updateComposerAvailability();

  const res = await chrome.runtime.sendMessage({
    type: 'SEND_CHAT_MESSAGE',
    tabId: currentTabId,
    text,
    selectedText,
    images,
    imageThumbnails,
    mode: activeMode
  });

  if (res && !res.ok && res.error) {
    isTabRunning = false;
    renderLiveStepsBar();
    updateComposerAvailability();
    showToast(res.error, 'error');
  }
}

function renderQuickPrompts() {
  el.quickPromptsList.textContent = '';
  const all = [...DEFAULT_QUICK_PROMPTS, ...customQuickPrompts];

  for (const item of all) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'qp-chip';
    chip.title = item.prompt;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = item.label;
    chip.appendChild(labelSpan);

    chip.addEventListener('click', () => {
      if (item.mode) setInteractionMode(item.mode);
      sendMessage(item.prompt);
    });

    if (!item.builtin) {
      const delBtn = document.createElement('span');
      delBtn.className = 'qp-delete';
      delBtn.title = 'حذف الأمر';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        customQuickPrompts = customQuickPrompts.filter((p) => p.id !== item.id);
        await chrome.storage.local.set({ nova_quick_prompts: customQuickPrompts });
        renderQuickPrompts();
        showToast('تم حذف الأمر السريع');
      });
      chip.appendChild(delBtn);
    }

    el.quickPromptsList.appendChild(chip);
  }
}

// ============================================================================
// Profile Management (Single Local Profile + Unlimited Custom Fields)
// ============================================================================

function addCustomFieldRow(key = '', value = '') {
  const row = document.createElement('div');
  row.className = 'custom-field-row';

  const keyInput = document.createElement('input');
  keyInput.type = 'text';
  keyInput.placeholder = 'اسم الحقل (مثلاً: LinkedIn)';
  keyInput.value = key;
  keyInput.className = 'cf-key';

  const valInput = document.createElement('input');
  valInput.type = 'text';
  valInput.placeholder = 'القيمة';
  valInput.value = value;
  valInput.className = 'cf-val';

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'mini-icon-btn danger-hover';
  delBtn.title = 'حذف الحقل';
  delBtn.appendChild(Icons.trash(14));
  delBtn.addEventListener('click', () => row.remove());

  row.appendChild(keyInput);
  row.appendChild(valInput);
  row.appendChild(delBtn);
  el.customFieldsList.appendChild(row);
}

async function loadProfile() {
  const data = await chrome.storage.local.get(['nova_profile']);
  const p = data.nova_profile || {};
  el.profileFullName.value = p.fullName || '';
  el.profileEmail.value = p.email || '';
  el.profilePhone.value = p.phone || '';
  el.profileAddress.value = p.address || '';
  el.profileBio.value = p.bio || '';

  el.customFieldsList.textContent = '';
  if (Array.isArray(p.customFields)) {
    p.customFields.forEach((f) => addCustomFieldRow(f.key || '', f.value || ''));
  }
}

async function saveProfile(e) {
  e.preventDefault();
  const customFields = [];
  el.customFieldsList.querySelectorAll('.custom-field-row').forEach((row) => {
    const key = row.querySelector('.cf-key').value.trim();
    const value = row.querySelector('.cf-val').value.trim();
    if (key || value) customFields.push({ key, value });
  });

  const profile = {
    fullName: el.profileFullName.value.trim(),
    email: el.profileEmail.value.trim(),
    phone: el.profilePhone.value.trim(),
    address: el.profileAddress.value.trim(),
    bio: el.profileBio.value.trim(),
    customFields
  };

  await chrome.storage.local.set({ nova_profile: profile });
  showToast('تم حفظ ملفك الشخصي محلياً بنجاح', 'success');
}

// ============================================================================
// Settings & Dynamic Key-Based Model Discovery
// ============================================================================

function getActiveModelNameFromForm() {
  if (el.modelSelect.value === 'custom') {
    return el.customModelInput.value.trim() || 'gemini-2.5-flash';
  }
  return el.modelSelect.value || 'gemini-2.5-flash';
}

function hideModelsSection() {
  fetchedModelsCache = [];
  el.modelSelect.textContent = '';
  el.modelFieldGroup.classList.add('hidden');
  el.customModelGroup.classList.add('hidden');
  el.apiKeyHint.classList.remove('hidden');
  renderHeaderModelPopover();
}

function populateModelsDropdown(models, preferredModel = '') {
  fetchedModelsCache = Array.isArray(models) ? models.slice(0, 10) : [];
  el.modelSelect.textContent = '';

  if (fetchedModelsCache.length === 0) {
    hideModelsSection();
    return;
  }

  for (const m of fetchedModelsCache) {
    const opt = document.createElement('option');
    opt.value = m.id;
    const isFlashDefault = m.id === 'gemini-2.5-flash';
    const labelText = m.displayName && m.displayName.toLowerCase() !== m.id.toLowerCase()
      ? `${m.displayName} (${m.id})`
      : m.id;
    opt.textContent = isFlashDefault ? `${labelText} — افتراضي` : labelText;
    el.modelSelect.appendChild(opt);
  }

  const customOpt = document.createElement('option');
  customOpt.value = 'custom';
  customOpt.textContent = 'موديل مخصص...';
  el.modelSelect.appendChild(customOpt);

  // Pick preferred model if present, else gemini-2.5-flash, else first available
  const hasPreferred = preferredModel === 'custom' || fetchedModelsCache.some((m) => m.id === preferredModel);
  if (hasPreferred && preferredModel) {
    el.modelSelect.value = preferredModel;
  } else if (fetchedModelsCache.some((m) => m.id === 'gemini-2.5-flash')) {
    el.modelSelect.value = 'gemini-2.5-flash';
  } else {
    el.modelSelect.value = fetchedModelsCache[0].id;
  }

  el.modelsCountPill.textContent = `${fetchedModelsCache.length} شغّال في باقتك`;
  el.apiKeyHint.classList.add('hidden');
  el.modelFieldGroup.classList.remove('hidden');
  el.customModelGroup.classList.toggle('hidden', el.modelSelect.value !== 'custom');
  renderHeaderModelPopover();
}

function closeHeaderModelPopover() {
  el.headerModelPopover.classList.add('hidden');
  el.headerModelPill.setAttribute('aria-expanded', 'false');
}

function toggleHeaderModelPopover() {
  const isOpen = !el.headerModelPopover.classList.contains('hidden');
  if (isOpen) {
    closeHeaderModelPopover();
  } else {
    renderHeaderModelPopover();
    el.headerModelPopover.classList.remove('hidden');
    el.headerModelPill.setAttribute('aria-expanded', 'true');
  }
}

async function selectModelDirectlyFromHeader(modelId, displayLabel) {
  currentSettings = {
    ...currentSettings,
    modelPreset: modelId,
    availableModels: fetchedModelsCache.slice(0, 10)
  };
  el.modelSelect.value = modelId;
  el.customModelGroup.classList.toggle('hidden', modelId !== 'custom');
  await chrome.storage.local.set({ nova_settings: currentSettings });
  updateModelBadge();
  renderHeaderModelPopover();
  closeHeaderModelPopover();
  showToast(`تم التبديل إلى ${displayLabel || modelId}`, 'success');
}

function renderHeaderModelPopover() {
  el.headerModelList.textContent = '';
  const list = fetchedModelsCache.slice(0, 10);
  el.popoverModelCount.textContent = `${list.length} شغّال`;

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'model-pop-id';
    empty.style.padding = '10px';
    empty.style.textAlign = 'center';
    empty.textContent = 'أضف مفتاح API في الإعدادات أولاً';
    el.headerModelList.appendChild(empty);
    return;
  }

  const activeId = currentSettings.modelPreset === 'custom' && currentSettings.customModel
    ? 'custom'
    : (currentSettings.modelPreset || list[0].id);

  for (const m of list) {
    const isActive = activeId === m.id;
    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = `model-pop-item${isActive ? ' active' : ''}`;
    itemBtn.setAttribute('role', 'option');
    itemBtn.setAttribute('aria-selected', String(isActive));

    const info = document.createElement('div');
    info.className = 'model-pop-info';

    const nameEl = document.createElement('span');
    nameEl.className = 'model-pop-name';
    nameEl.textContent = m.displayName || m.id;

    const idEl = document.createElement('span');
    idEl.className = 'model-pop-id';
    idEl.textContent = m.id;

    info.appendChild(nameEl);
    info.appendChild(idEl);
    itemBtn.appendChild(info);

    if (isActive) {
      const checkWrap = document.createElement('span');
      checkWrap.className = 'model-pop-check';
      checkWrap.appendChild(Icons.check(14));
      itemBtn.appendChild(checkWrap);
    }

    itemBtn.addEventListener('click', () => {
      selectModelDirectlyFromHeader(m.id, m.displayName || m.id);
    });

    el.headerModelList.appendChild(itemBtn);
  }

  // If user configured a custom model, show it at the bottom of the quick switcher too
  if (currentSettings.customModel && currentSettings.customModel.trim()) {
    const isCustomActive = activeId === 'custom';
    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = `model-pop-item${isCustomActive ? ' active' : ''}`;
    customBtn.setAttribute('role', 'option');
    customBtn.setAttribute('aria-selected', String(isCustomActive));

    const info = document.createElement('div');
    info.className = 'model-pop-info';
    const nameEl = document.createElement('span');
    nameEl.className = 'model-pop-name';
    nameEl.textContent = currentSettings.customModel.trim();
    const idEl = document.createElement('span');
    idEl.className = 'model-pop-id';
    idEl.textContent = 'موديل مخصص';
    info.appendChild(nameEl);
    info.appendChild(idEl);
    customBtn.appendChild(info);

    if (isCustomActive) {
      const checkWrap = document.createElement('span');
      checkWrap.className = 'model-pop-check';
      checkWrap.appendChild(Icons.check(14));
      customBtn.appendChild(checkWrap);
    }

    customBtn.addEventListener('click', () => {
      selectModelDirectlyFromHeader('custom', currentSettings.customModel.trim());
    });
    el.headerModelList.appendChild(customBtn);
  }
}

async function fetchModelsForKey(apiKey, { silent = false } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) {
    hideModelsSection();
    return { ok: false, error: 'أدخل مفتاح API أولاً.' };
  }

  el.refreshModelsBtn.classList.add('spinning');
  if (!silent) {
    el.testStatusMsg.className = 'test-status-msg loading';
    el.testStatusMsg.textContent = 'جاري فحص الموديلات الشغّالة فعلياً في باقتك...';
  }

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'FETCH_MODELS',
      apiKey: key
    });

    if (res && res.ok && Array.isArray(res.models) && res.models.length > 0) {
      lastFetchedKey = key;
      const desired = el.modelSelect.value || currentSettings.modelPreset || 'gemini-2.5-flash';
      populateModelsDropdown(res.models, desired);
      if (!silent) {
        el.testStatusMsg.className = 'test-status-msg ok';
        el.testStatusMsg.textContent = `✓ تم تفعيل ${res.models.length} موديل شغّال في باقتك (استُبعدت المقفلة)`;
      }
      return { ok: true, models: res.models };
    }

    hideModelsSection();
    const errMsg = (res && res.error) || 'تعذّر جلب الموديلات لهذا المفتاح.';
    if (!silent) {
      el.testStatusMsg.className = 'test-status-msg err';
      el.testStatusMsg.textContent = `✕ ${errMsg}`;
    }
    return { ok: false, error: errMsg };
  } catch (_) {
    hideModelsSection();
    if (!silent) {
      el.testStatusMsg.className = 'test-status-msg err';
      el.testStatusMsg.textContent = '✕ تعذّر الاتصال بجلب الموديلات.';
    }
    return { ok: false, error: 'تعذّر الاتصال.' };
  } finally {
    el.refreshModelsBtn.classList.remove('spinning');
  }
}

function updateModelBadge() {
  if (!currentSettings.apiKey || !currentSettings.apiKey.trim()) {
    el.headerModelPicker.classList.add('hidden');
    closeHeaderModelPopover();
    return;
  }
  el.headerModelPicker.classList.remove('hidden');

  const modelName = currentSettings.modelPreset === 'custom' && currentSettings.customModel
    ? currentSettings.customModel.trim()
    : (currentSettings.modelPreset || 'gemini-2.5-flash');

  const shortLabel = modelName
    .replace(/^gemini-/i, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  el.headerModelLabel.textContent = shortLabel.slice(0, 20);
  el.headerModelPill.title = `الموديل النشط: ${modelName} — اضغط للتغيير`;
}

function updateApiBannerVisibility() {
  const missing = !currentSettings.apiKey || !currentSettings.apiKey.trim();
  el.apiKeyBanner.classList.toggle('hidden', !missing);
}

async function loadSettingsAndPrompts() {
  const data = await chrome.storage.local.get(['nova_settings', 'nova_quick_prompts']);
  currentSettings = { ...DEFAULT_SETTINGS, ...(data.nova_settings || {}) };
  customQuickPrompts = Array.isArray(data.nova_quick_prompts) ? data.nova_quick_prompts : [];

  el.apiKeyInput.value = currentSettings.apiKey || '';
  el.customModelInput.value = currentSettings.customModel || '';
  el.visualHighlightToggle.checked = currentSettings.visualHighlight !== false;
  el.quickAskToggle.checked = currentSettings.quickAskEnabled !== false;
  el.sensitiveKeywordsInput.value = currentSettings.customSensitiveKeywords || '';

  if (currentSettings.apiKey && currentSettings.apiKey.trim()) {
    lastFetchedKey = currentSettings.apiKey.trim();
    if (
      currentSettings.modelsVerifiedForPlan &&
      Array.isArray(currentSettings.availableModels) &&
      currentSettings.availableModels.length > 0 &&
      currentSettings.availableModels.length <= 10
    ) {
      populateModelsDropdown(currentSettings.availableModels, currentSettings.modelPreset);
    } else {
      // Automatically probe & keep ONLY verified working models on this key's plan
      fetchModelsForKey(currentSettings.apiKey.trim(), { silent: true }).then((res) => {
        if (res && res.ok) {
          currentSettings.availableModels = res.models.slice(0, 10);
          currentSettings.modelsVerifiedForPlan = true;
          // Auto-switch away from any locked limit:0 model (like gemini-4-carbon) to best working model
          const stillValid = currentSettings.modelPreset === 'custom' ||
            currentSettings.availableModels.some((m) => m.id === currentSettings.modelPreset);
          if (!stillValid) {
            currentSettings.modelPreset = el.modelSelect.value || currentSettings.availableModels[0].id;
          }
          chrome.storage.local.set({ nova_settings: currentSettings }).catch(() => {});
          updateModelBadge();
          renderHeaderModelPopover();
        }
      });
    }
  } else {
    hideModelsSection();
  }

  setInteractionMode(currentSettings.interactionMode || 'chat', false);
  updateModelBadge();
  updateApiBannerVisibility();
  renderQuickPrompts();
}

async function saveSettings(e) {
  e.preventDefault();
  const key = el.apiKeyInput.value.trim();

  // If user entered a new key and hasn't fetched its models yet, fetch before saving
  if (key && (fetchedModelsCache.length === 0 || key !== lastFetchedKey)) {
    await fetchModelsForKey(key, { silent: false });
  }
  if (!key) {
    hideModelsSection();
  }

  currentSettings = {
    ...currentSettings,
    apiKey: key,
    modelPreset: key && el.modelSelect.value ? el.modelSelect.value : 'gemini-2.5-flash',
    customModel: el.customModelInput.value.trim(),
    availableModels: key ? fetchedModelsCache : [],
    modelsVerifiedForPlan: Boolean(key && fetchedModelsCache.length > 0),
    visualHighlight: el.visualHighlightToggle.checked,
    quickAskEnabled: el.quickAskToggle.checked,
    customSensitiveKeywords: el.sensitiveKeywordsInput.value.trim(),
    interactionMode: activeMode
  };

  await chrome.storage.local.set({ nova_settings: currentSettings });
  updateModelBadge();
  updateApiBannerVisibility();
  showToast('تم حفظ الإعدادات بنجاح', 'success');
}

async function testApiConnection() {
  const apiKey = el.apiKeyInput.value.trim();
  if (!apiKey) {
    hideModelsSection();
    el.testStatusMsg.className = 'test-status-msg err';
    el.testStatusMsg.textContent = 'أدخل مفتاح API أولاً.';
    return;
  }

  el.testApiKeyBtn.disabled = true;
  el.testStatusMsg.className = 'test-status-msg loading';
  el.testStatusMsg.textContent = 'جاري جلب الموديلات واختبار الاتصال...';

  try {
    const modelsRes = await fetchModelsForKey(apiKey, { silent: true });
    if (!modelsRes.ok) {
      el.testStatusMsg.className = 'test-status-msg err';
      el.testStatusMsg.textContent = `✕ ${modelsRes.error}`;
      return;
    }

    const model = getActiveModelNameFromForm();
    const res = await chrome.runtime.sendMessage({
      type: 'TEST_API_KEY',
      apiKey,
      model
    });
    if (res && res.ok) {
      el.testStatusMsg.className = 'test-status-msg ok';
      el.testStatusMsg.textContent = `✓ متصل (${modelsRes.models.length} موديل متاح لحسابك)`;
      showToast(`تم الاتصال بنجاح وجلب ${modelsRes.models.length} موديل`, 'success');
    } else {
      el.testStatusMsg.className = 'test-status-msg err';
      el.testStatusMsg.textContent = `✕ ${(res && res.error) || 'فشل الاتصال بالموديل المحدد'}`;
    }
  } catch (_) {
    el.testStatusMsg.className = 'test-status-msg err';
    el.testStatusMsg.textContent = '✕ تعذّر إجراء الاختبار.';
  } finally {
    el.testApiKeyBtn.disabled = false;
  }
}

// ============================================================================
// Auto-Resize Textarea & Event Wiring
// ============================================================================

function autoResizeTextarea() {
  el.chatInput.style.height = 'auto';
  el.chatInput.style.height = `${Math.min(el.chatInput.scrollHeight, 120)}px`;
}

function bindEvents() {
  // Inline Header Model Switcher (switch model right from Chat without opening Settings)
  el.headerModelPill.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleHeaderModelPopover();
  });

  document.addEventListener('click', (e) => {
    if (!el.headerModelPicker.contains(e.target)) {
      closeHeaderModelPopover();
    }
  });

  // Navigation tabs
  el.navTabs.forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });

  el.dismissUpdateBtn.addEventListener('click', () => {
    el.githubUpdateBanner.classList.add('hidden');
  });

  el.goToSettingsBtn.addEventListener('click', () => {
    switchMainTab('settings');
    setTimeout(() => el.apiKeyInput.focus(), 100);
  });

  // Clear current tab chat only
  el.clearChatBtn.addEventListener('click', async () => {
    if (typeof currentTabId !== 'number') return;
    await chrome.runtime.sendMessage({ type: 'CLEAR_TAB_CHAT', tabId: currentTabId });
    clearStagedScreenshot();
    pendingGate = null;
    pendingSecureInput = null;
    liveSteps = [];
    isTabRunning = false;
    await refreshActiveTabSession();
    showToast('تم مسح محادثة هذا التبويب فقط');
  });

  // Mode Switcher
  el.modeBtnChat.addEventListener('click', () => setInteractionMode('chat', true));
  el.modeBtnAgent.addEventListener('click', () => setInteractionMode('agent', true));

  // Chat Composer
  el.chatInput.addEventListener('input', autoResizeTextarea);
  el.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  el.sendMsgBtn.addEventListener('click', () => sendMessage());

  // Stop Agent immediately
  el.stopAgentBtn.addEventListener('click', async () => {
    if (typeof currentTabId !== 'number') return;
    await chrome.runtime.sendMessage({ type: 'STOP_AGENT', tabId: currentTabId });
    isTabRunning = false;
    pendingGate = null;
    pendingSecureInput = null;
    closeSecureInputModal(true);
    renderLiveStepsBar();
    updateComposerAvailability();
  });

  // Highlighted selection preview controls
  el.removeSelectionBtn.addEventListener('click', () => clearStagedSelection(true));
  el.selectionActionChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const prompt = chip.dataset.selPrompt;
      if (prompt && pendingSelectionText) {
        sendMessage(prompt);
      }
    });
  });

  // Screenshot buttons
  el.captureScreenshotBtn.addEventListener('click', captureTabScreenshot);
  el.clearAllScreenshotsBtn.addEventListener('click', clearStagedScreenshot);

  // Add Quick Prompt Modal
  el.addQuickPromptBtn.addEventListener('click', () => {
    el.qpLabelInput.value = '';
    el.qpTextInput.value = '';
    el.qpModeSelect.value = 'chat';
    el.quickPromptModal.classList.remove('hidden');
    setTimeout(() => el.qpLabelInput.focus(), 60);
  });

  el.closeQpModalBtn.addEventListener('click', () => el.quickPromptModal.classList.add('hidden'));
  el.quickPromptModal.addEventListener('mousedown', (e) => {
    if (e.target === el.quickPromptModal) el.quickPromptModal.classList.add('hidden');
  });

  el.quickPromptForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = el.qpLabelInput.value.trim();
    const prompt = el.qpTextInput.value.trim();
    const mode = el.qpModeSelect.value === 'agent' ? 'agent' : 'chat';
    if (!label || !prompt) return;

    customQuickPrompts.push({
      id: `custom_${Date.now()}`,
      label,
      prompt,
      mode,
      builtin: false
    });
    await chrome.storage.local.set({ nova_quick_prompts: customQuickPrompts });
    renderQuickPrompts();
    el.quickPromptModal.classList.add('hidden');
    showToast('تمت إضافة الأمر السريع', 'success');
  });

  // Profile form
  el.addCustomFieldBtn.addEventListener('click', () => addCustomFieldRow('', ''));
  el.profileForm.addEventListener('submit', saveProfile);

  // Settings form
  el.apiKeyInput.addEventListener('input', () => {
    clearTimeout(keyFetchDebounceTimer);
    const val = el.apiKeyInput.value.trim();
    el.testStatusMsg.textContent = '';
    if (!val) {
      lastFetchedKey = '';
      hideModelsSection();
      return;
    }
    if (val.length >= 20 && val !== lastFetchedKey) {
      keyFetchDebounceTimer = setTimeout(() => {
        fetchModelsForKey(val, { silent: false });
      }, 650);
    }
  });

  el.refreshModelsBtn.addEventListener('click', () => {
    const val = el.apiKeyInput.value.trim();
    if (val) fetchModelsForKey(val, { silent: false });
  });

  el.toggleApiKeyBtn.addEventListener('click', () => {
    const isPassword = el.apiKeyInput.type === 'password';
    el.apiKeyInput.type = isPassword ? 'text' : 'password';
    el.toggleApiKeyBtn.textContent = '';
    el.toggleApiKeyBtn.appendChild(isPassword ? Icons.eyeOff(16) : Icons.eye(16));
  });

  el.modelSelect.addEventListener('change', () => {
    el.customModelGroup.classList.toggle('hidden', el.modelSelect.value !== 'custom');
  });

  el.testApiKeyBtn.addEventListener('click', testApiConnection);
  el.settingsForm.addEventListener('submit', saveSettings);

  // Secure Local Input Modal
  el.closeSecureModalBtn.addEventListener('click', () => closeSecureInputModal(true));
  el.secureInputModal.addEventListener('mousedown', (e) => {
    if (e.target === el.secureInputModal) closeSecureInputModal(true);
  });
  el.confirmSecureTopBtn.addEventListener('click', () => el.secureInputForm.requestSubmit());
  el.secureInputForm.addEventListener('submit', submitSecureInputModal);

  // Escape key closes open modals & popovers
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeHeaderModelPopover();
      if (!el.secureInputModal.classList.contains('hidden')) {
        closeSecureInputModal(true);
      } else if (!el.quickPromptModal.classList.contains('hidden')) {
        el.quickPromptModal.classList.add('hidden');
      }
    }
  });

  // Browser Tab Listeners for automatic Per-Tab History switching
  chrome.tabs.onActivated.addListener(() => {
    syncToActiveTab();
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tabId === currentTabId && (changeInfo.url || changeInfo.status === 'complete')) {
      updateHeaderTabInfo(tab);
      if (changeInfo.status === 'complete') {
        refreshActiveTabSession();
      }
    }
  });
}

// ============================================================================
// Bootstrap
// ============================================================================

function isNewerSemver(remoteVer, localVer) {
  const r = String(remoteVer || '').split('.').map((n) => parseInt(n, 10) || 0);
  const l = String(localVer || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    const rv = r[i] || 0;
    const lv = l[i] || 0;
    if (rv > lv) return true;
    if (rv < lv) return false;
  }
  return false;
}

async function checkForGitHubUpdate() {
  try {
    const localVer = chrome.runtime.getManifest().version || '1.0.0';
    const res = await fetch(`${GITHUB_MANIFEST_RAW}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const remoteManifest = await res.json();
    if (remoteManifest && remoteManifest.version && isNewerSemver(remoteManifest.version, localVer)) {
      el.updateBannerTitle.textContent = `تحديث جديد متاح لـ Nova (v${remoteManifest.version})`;
      el.updateDownloadLink.href = `https://github.com/${GITHUB_REPO_SLUG}/archive/refs/heads/main.zip`;
      el.githubUpdateBanner.classList.remove('hidden');
    }
  } catch (_) {}
}

async function init() {
  bindEvents();
  connectBackgroundPort();
  await Promise.all([loadSettingsAndPrompts(), loadProfile()]);
  await syncToActiveTab();
  checkForGitHubUpdate();
}

init();
