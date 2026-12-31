/**
 * Nova v2.0 — Side Panel Controller
 * - Gemini-Style Persistent Conversations System + Slide-in Drawer (persists across tabs & sites)
 * - Real-Time Word-by-Word Live Streaming Renderer
 * - Area Crop Screenshot, Clipboard Paste (Cmd+V), Drag & Drop Images, & Lightbox Zoom
 * - Hover Copy & Edit-and-Resend on User Messages + Regenerate & Star/Save on Assistant Replies
 * - Arabic Voice-to-Text Dictation (Web Speech API)
 * - 4 Signature White Accent Themes (Cobalt, Emerald, Violet, Obsidian) & Markdown Export
 *
 * Security: 100% Safe DOM creation — Zero innerHTML anywhere.
 */

'use strict';

// ============================================================================
// Constants & State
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
  interactionMode: 'chat',
  accentTheme: 'cobalt'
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
let activeMode = 'chat';

// Persistent Conversations & Saved Answers State
let activeConvId = null;
let currentConversation = null;
let conversationsList = [];
let savedAnswers = []; // [{ id, msgId, convTitle, text, createdAt }]
let activeDrawerTab = 'chats'; // 'chats' | 'saved'

// Live Execution & Streaming State
let isConvRunning = false;
let currentRunStartedAt = null;
let liveTimerInterval = null;
let liveStreamingText = '';
let liveSteps = [];
let pendingGate = null;
let pendingSecureInput = null;

// Edit Past Message State
let editingMessageState = null; // { messageId, originalText, selectedQuote }

// Screenshots (up to 5) & Highlighted Selection State
const MAX_SCREENSHOTS = 5;
let pendingScreenshots = []; // [{ id, visionDataUrl, thumbnailDataUrl, originalDataUrl, width, height }]
let pendingSelectionText = '';

// Lightbox, Area Crop, & Voice Dictation State
let activeLightboxSrc = '';
let isAreaCropping = false;
let speechRecognition = null;
let isRecordingVoice = false;

// Keep-alive Port
let bgPort = null;
let keepAliveInterval = null;

// ============================================================================
// DOM Elements Cache
// ============================================================================

const el = {
  appShell: document.getElementById('appShell'),
  openDrawerBtn: document.getElementById('openDrawerBtn'),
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
  newChatBtn: document.getElementById('newChatBtn'),
  exportChatBtn: document.getElementById('exportChatBtn'),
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

  composerDock: document.getElementById('composerDock'),
  editModeBanner: document.getElementById('editModeBanner'),
  editModeText: document.getElementById('editModeText'),
  cancelEditBtn: document.getElementById('cancelEditBtn'),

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
  cropScreenshotBtn: document.getElementById('cropScreenshotBtn'),
  voiceMicBtn: document.getElementById('voiceMicBtn'),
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
  accentSwatches: document.getElementById('accentSwatches'),
  visualHighlightToggle: document.getElementById('visualHighlightToggle'),
  quickAskToggle: document.getElementById('quickAskToggle'),
  sensitiveKeywordsInput: document.getElementById('sensitiveKeywordsInput'),

  // History & Saved Drawer
  historyDrawerBackdrop: document.getElementById('historyDrawerBackdrop'),
  historyDrawer: document.getElementById('historyDrawer'),
  drawerNewChatBtn: document.getElementById('drawerNewChatBtn'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),
  drawerTabChats: document.getElementById('drawerTabChats'),
  drawerTabSaved: document.getElementById('drawerTabSaved'),
  savedCountBadge: document.getElementById('savedCountBadge'),
  drawerSearchInput: document.getElementById('drawerSearchInput'),
  drawerListContainer: document.getElementById('drawerListContainer'),

  // Lightbox Modal
  imageLightboxModal: document.getElementById('imageLightboxModal'),
  lightboxImg: document.getElementById('lightboxImg'),
  lightboxDownloadBtn: document.getElementById('lightboxDownloadBtn'),
  closeLightboxBtn: document.getElementById('closeLightboxBtn'),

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
  edit: (size = 12) => makeSvg([
    { d: 'M12 20H21M16.5 3.5A2.12 2.12 0 0 1 19.5 6.5L7 19L3 20L4 16L16.5 3.5Z', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  refresh: (size = 13) => makeSvg([
    { d: 'M21 12A9 9 0 1 1 18.36 5.64L21 8M21 3V8H16', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  star: (size = 13, filled = false) => makeSvg([
    {
      d: 'M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z',
      stroke: 'currentColor',
      fill: filled ? 'currentColor' : 'none',
      'stroke-width': '1.9',
      'stroke-linejoin': 'round'
    }
  ], size),
  pin: (size = 13, filled = false) => makeSvg([
    {
      d: 'M12 17V22M5 17H19V15L17 13V7L18 5V3H6V5L7 7V13L5 15V17Z',
      stroke: 'currentColor',
      fill: filled ? 'currentColor' : 'none',
      'stroke-width': '1.8',
      'stroke-linejoin': 'round'
    }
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
  trash: (size = 13) => makeSvg([
    { d: 'M3 6H21M8 6V4H16V6M19 6L18 20H6L5 6', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  summary: (size = 17) => makeSvg([
    { d: 'M4 6H20M4 12H16M4 18H12', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }
  ], size),
  form: (size = 17) => makeSvg([
    { tag: 'rect', x: '3', y: '4', width: '18', height: '16', rx: '3', stroke: 'currentColor', 'stroke-width': '1.9' },
    { d: 'M7 9H17M7 13H13', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round' }
  ], size),
  crop: (size = 17) => makeSvg([
    { d: 'M6 2V16C6 17.1 6.9 18 8 18H22M18 22V8C18 6.9 17.1 6 16 6H2', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  download: (size = 11) => makeSvg([
    { d: 'M12 3V15M12 15L7 10M12 15L17 10M4 17V19C4 20.1 4.9 21 6 21H18C19.1 21 20 20.1 20 19V17', stroke: 'currentColor', 'stroke-width': '2.1', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  ], size),
  close: (size = 11) => makeSvg([
    { d: 'M18 6L6 18M6 6L18 18', stroke: 'currentColor', 'stroke-width': '2.3', 'stroke-linecap': 'round' }
  ], size)
};

// ============================================================================
// Safe Markdown-to-DOM Renderer (Zero innerHTML)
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

function renderSafeMarkdown(container, rawText, appendStreamingCaret = false) {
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

  if (appendStreamingCaret) {
    const caret = document.createElement('span');
    caret.className = 'stream-cursor';
    const lastBlock = container.lastElementChild || container;
    lastBlock.appendChild(caret);
  }
}

// ============================================================================
// Utilities & Toasts
// ============================================================================

function showToast(message, variant = 'default') {
  const pill = document.createElement('div');
  pill.className = `toast-pill ${variant}`;
  if (variant === 'success') pill.appendChild(Icons.check(14));
  const span = document.createElement('span');
  span.textContent = message;
  pill.appendChild(span);
  el.toastHost.appendChild(pill);

  setTimeout(() => {
    pill.classList.add('out');
    setTimeout(() => pill.remove(), 200);
  }, 2400);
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

function formatDurationArabic(ms) {
  const totalSec = Math.max(0.1, (Number(ms) || 0) / 1000);
  if (totalSec < 60) return `${totalSec.toFixed(1)} ث`;
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.round(totalSec % 60);
  return `${mins} د ${remSec} ث`;
}

function formatRelativeDateArabic(ts) {
  const diffMin = Math.round((Date.now() - (Number(ts) || Date.now())) / 60000);
  if (diffMin < 1) return 'الآن';
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `منذ ${diffHr} س`;
  const diffDay = Math.round(diffHr / 24);
  return `منذ ${diffDay} يوم`;
}

// ============================================================================
// Keep-Alive Port & Live SSE Streaming Events
// ============================================================================

function connectBackgroundPort() {
  try {
    bgPort = chrome.runtime.connect({ name: 'nova-sidepanel' });
  } catch (_) {
    return;
  }

  bgPort.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'CONVERSATIONS_UPDATED':
        refreshActiveConversation();
        break;

      case 'RUN_ERROR':
        if (msg.convId === activeConvId) {
          isConvRunning = false;
          showToast(msg.error || 'تعذر إكمال الطلب.', 'error');
          updateComposerAvailability();
          refreshActiveConversation();
        }
        break;
      case 'AGENT_STATUS':
        if (msg.convId && msg.convId !== activeConvId) return;
        isConvRunning = Boolean(msg.running);
        currentRunStartedAt = isConvRunning ? (msg.startedAt || Date.now()) : null;
        if (!isConvRunning) {
          liveStreamingText = '';
          pendingGate = null;
          pendingSecureInput = null;
          removeLiveStreamBubble();
        }
        renderLiveStepsBar();
        updateComposerAvailability();
        break;

      case 'STREAM_CHUNK':
        if (msg.convId !== activeConvId) return;
        liveStreamingText = msg.text || '';
        updateLiveStreamBubble(liveStreamingText);
        break;

      case 'AGENT_STEP':
        if (msg.convId !== activeConvId) return;
        if (msg.step) {
          liveSteps.push(msg.step);
          if (liveSteps.length > 20) liveSteps.shift();
          renderLiveStepsBar();
        }
        break;

      case 'SAFETY_GATE_REQUEST':
        if (msg.convId !== activeConvId) return;
        pendingGate = msg.gate || null;
        renderChatStream(true);
        break;

      case 'SECURE_INPUT_REQUEST':
        if (msg.convId !== activeConvId) return;
        pendingSecureInput = msg.request || null;
        renderChatStream(true);
        break;

      case 'SELECTION_UPDATED':
        if (msg.tabId === currentTabId) {
          setStagedSelection(msg.text || '');
        }
        break;
    }
  });

  bgPort.onDisconnect.addListener(() => {
    bgPort = null;
    setTimeout(() => { connectBackgroundPort(); refreshActiveConversation(); }, 800);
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
// Navigation, Mode Slider, & Accent Themes
// ============================================================================

function switchMainTab(tabName) {
  const indexMap = { chat: 0, profile: 1, settings: 2 };
  const idx = indexMap[tabName] ?? 0;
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

  el.modeSlider.style.transform = isAgent ? 'translateX(-100%)' : 'translateX(0%)';
  el.modeBtnChat.classList.toggle('active', !isAgent);
  el.modeBtnAgent.classList.toggle('active', isAgent);
  el.modeBtnChat.setAttribute('aria-checked', String(!isAgent));
  el.modeBtnAgent.setAttribute('aria-checked', String(isAgent));

  if (isAgent) {
    el.modeHintBadge.textContent = 'تعبئة ونقر تلقائي';
    el.modeHintBadge.classList.add('agent-active');
    el.chatInput.placeholder = 'اطلب تعبئة نموذج، النقر، أو الصق صورة (Cmd+V)...';
  } else {
    el.modeHintBadge.textContent = 'توفير التوكنز';
    el.modeHintBadge.classList.remove('agent-active');
    el.chatInput.placeholder = 'اسأل Nova أو الصق صورة (Cmd+V)...';
  }

  if (persist) {
    currentSettings.interactionMode = activeMode;
    novaStorage.set({ nova_settings: currentSettings }).catch(() => {});
  }
}

function applyAccentTheme(themeName, persist = false) {
  const valid = ['cobalt', 'emerald', 'violet', 'obsidian'].includes(themeName) ? themeName : 'cobalt';
  document.documentElement.dataset.accent = valid;
  el.accentSwatches.querySelectorAll('.accent-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.accentChoice === valid);
  });
  if (persist) {
    currentSettings.accentTheme = valid;
    novaStorage.set({ nova_settings: currentSettings }).catch(() => {});
  }
}

// ============================================================================
// Active Browser Tab Context (Conversation Stays Persistent Across All Tabs!)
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
    el.activeTabDomain.textContent = 'صفحة متصفح محمية';
    return;
  }

  try {
    const parsed = new URL(currentTabUrl);
    el.activeTabDomain.textContent = parsed.hostname.replace(/^www\./, '');
  } catch (_) {
    el.activeTabDomain.textContent = tab.title || 'التبويب النشط';
  }
}

async function syncActiveBrowserTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || typeof tab.id !== 'number') return;
    const changed = tab.id !== currentTabId;
    currentTabId = tab.id;
    updateHeaderTabInfo(tab);

    if (changed) {
      clearStagedSelection(false);

    }
  } catch (_) {}
}

// ============================================================================
// Gemini-Style Conversations & Saved Answers Drawer
// ============================================================================

function applyConversationPayload(res) {
  if (!res || !res.ok || !res.conversation) return;
  const prevTokens = currentConversation ? currentConversation.totalTokens : 0;

  activeConvId = res.activeConvId || res.conversation.id;
  conversationsList = Array.isArray(res.conversations) ? res.conversations : [];
  currentConversation = res.conversation;
  isConvRunning = Boolean(res.running);
  currentRunStartedAt = isConvRunning ? (res.startedAt || currentRunStartedAt || Date.now()) : null;
  liveStreamingText = res.streamingText || '';
  liveSteps = Array.isArray(res.steps) ? res.steps : [];
  pendingGate = res.pendingGate || null;
  pendingSecureInput = res.pendingSecureInput || null;

  updateTokenDisplay(
    currentConversation.totalTokens || 0,
    prevTokens,
    currentConversation.promptTokens || 0,
    currentConversation.candidateTokens || 0
  );
  renderLiveStepsBar();
  renderChatStream(true);
  if (isConvRunning && liveStreamingText) {
    updateLiveStreamBubble(liveStreamingText);
  }
  updateComposerAvailability();

  if (!el.historyDrawerBackdrop.classList.contains('hidden')) {
    renderDrawerList();
  }
}

async function refreshActiveConversation() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_ACTIVE_CONVERSATION' });
    applyConversationPayload(res);
  } catch (_) {}
}

async function createNewConversation() {
  cancelEditMessageMode();
  const res = await chrome.runtime.sendMessage({ type: 'CREATE_CONVERSATION' });
  applyConversationPayload(res);
  closeDrawer();
  switchMainTab('chat');
  el.chatInput.focus();
  showToast('بدأت محادثة جديدة');
}

async function switchConversation(convId) {
  cancelEditMessageMode();
  const res = await chrome.runtime.sendMessage({ type: 'SWITCH_CONVERSATION', convId });
  applyConversationPayload(res);
  closeDrawer();
  switchMainTab('chat');
}

function openDrawer(tab = 'chats') {
  activeDrawerTab = tab;
  el.drawerTabChats.classList.toggle('active', tab === 'chats');
  el.drawerTabSaved.classList.toggle('active', tab === 'saved');
  el.drawerSearchInput.value = '';
  renderDrawerList();
  el.historyDrawerBackdrop.classList.remove('hidden');
  setTimeout(() => el.drawerSearchInput.focus(), 60);
}

function closeDrawer() {
  el.historyDrawerBackdrop.classList.add('hidden');
}

async function loadSavedAnswers() {
  const data = await novaStorage.get(['nova_saved_items']);
  savedAnswers = Array.isArray(data.nova_saved_items) ? data.nova_saved_items : [];
  el.savedCountBadge.textContent = String(savedAnswers.length);
}

function isMessageStarred(msgId) {
  return savedAnswers.some((item) => item.msgId === msgId);
}

async function toggleStarMessage(msg) {
  const idx = savedAnswers.findIndex((item) => item.msgId === msg.id);
  if (idx >= 0) {
    savedAnswers.splice(idx, 1);
    await novaStorage.set({ nova_saved_items: savedAnswers });
    el.savedCountBadge.textContent = String(savedAnswers.length);
    showToast('أُزيل الرد من محفوظاتك');
    return false;
  }

  savedAnswers.unshift({
    id: `sav_${Date.now()}`,
    msgId: msg.id,
    convId: activeConvId,
    convTitle: (currentConversation && currentConversation.title) || 'محادثة Nova',
    text: msg.text || '',
    createdAt: Date.now()
  });
  await novaStorage.set({ nova_saved_items: savedAnswers });
  el.savedCountBadge.textContent = String(savedAnswers.length);
  showToast('تم حفظ الرد في محفوظاتك ⭐', 'success');
  return true;
}

function renderDrawerList() {
  el.drawerListContainer.textContent = '';
  const query = el.drawerSearchInput.value.trim().toLowerCase();

  if (activeDrawerTab === 'saved') {
    const filteredSaved = savedAnswers.filter(
      (s) => !query || s.text.toLowerCase().includes(query) || s.convTitle.toLowerCase().includes(query)
    );
    if (filteredSaved.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'drawer-empty';
      empty.textContent = query ? 'لا توجد نتائج مطابقة.' : 'اضغط نجمة (☆) أعلى أي رد من Nova لحفظه هنا والرجوع إليه لاحقاً.';
      el.drawerListContainer.appendChild(empty);
      return;
    }

    for (const item of filteredSaved) {
      const card = document.createElement('div');
      card.className = 'saved-card';

      const head = document.createElement('div');
      head.className = 'saved-card-head';

      const title = document.createElement('span');
      title.className = 'saved-card-title';
      title.textContent = item.convTitle;

      const acts = document.createElement('div');
      acts.style.display = 'inline-flex';
      acts.style.gap = '4px';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'conv-act-btn';
      copyBtn.title = 'نسخ';
      copyBtn.appendChild(Icons.copy(12));
      copyBtn.addEventListener('click', async () => {
        await copyTextSafely(item.text);
        showToast('تم نسخ الرد المحفوظ', 'success');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'conv-act-btn del';
      delBtn.title = 'حذف من المحفوظات';
      delBtn.appendChild(Icons.trash(12));
      delBtn.addEventListener('click', async () => {
        savedAnswers = savedAnswers.filter((s) => s.id !== item.id);
        await novaStorage.set({ nova_saved_items: savedAnswers });
        el.savedCountBadge.textContent = String(savedAnswers.length);
        renderDrawerList();
        renderChatStream(false);
      });

      acts.appendChild(copyBtn);
      acts.appendChild(delBtn);
      head.appendChild(title);
      head.appendChild(acts);

      const body = document.createElement('div');
      body.className = 'saved-card-body';
      body.textContent = item.text;

      card.appendChild(head);
      card.appendChild(body);
      el.drawerListContainer.appendChild(card);
    }
    return;
  }

  // Conversations List
  const filteredConvs = conversationsList.filter(
    (c) => !query || c.title.toLowerCase().includes(query) || (c.preview && c.preview.toLowerCase().includes(query))
  );

  if (filteredConvs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'drawer-empty';
    empty.textContent = 'لا توجد محادثات مطابقة.';
    el.drawerListContainer.appendChild(empty);
    return;
  }

  const pinned = filteredConvs.filter((c) => c.pinned);
  const recent = filteredConvs.filter((c) => !c.pinned);

  const appendGroup = (label, items) => {
    if (items.length === 0) return;
    const secLabel = document.createElement('div');
    secLabel.className = 'drawer-section-label';
    secLabel.textContent = label;
    el.drawerListContainer.appendChild(secLabel);

    for (const c of items) {
      const row = document.createElement('div');
      row.className = `conv-item${c.id === activeConvId ? ' active' : ''}${c.pinned ? ' pinned' : ''}`;

      const info = document.createElement('div');
      info.className = 'conv-item-info';

      const t = document.createElement('div');
      t.className = 'conv-item-title';
      t.textContent = c.title || 'محادثة جديدة';

      const meta = document.createElement('div');
      meta.className = 'conv-item-meta';
      meta.textContent = `${formatRelativeDateArabic(c.updatedAt)} • ${c.messageCount || 0} رسائل`;

      info.appendChild(t);
      info.appendChild(meta);

      const acts = document.createElement('div');
      acts.className = 'conv-item-actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `conv-act-btn${c.pinned ? ' pinned' : ''}`;
      pinBtn.title = c.pinned ? 'إلغاء تثبيت المحادثة' : 'تثبيت في الأعلى';
      pinBtn.appendChild(Icons.pin(12, c.pinned));
      pinBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await chrome.runtime.sendMessage({ type: 'TOGGLE_PIN_CONVERSATION', convId: c.id });
        if (!res?.ok) { showToast(res?.error || 'تعذر التثبيت.', 'error'); return; }
        applyConversationPayload(res);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'conv-act-btn del';
      delBtn.title = 'حذف المحادثة';
      delBtn.appendChild(Icons.trash(12));
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await chrome.runtime.sendMessage({ type: 'DELETE_CONVERSATION', convId: c.id });
        applyConversationPayload(res);
        showToast('تم حذف المحادثة');
      });

      acts.appendChild(pinBtn);
      acts.appendChild(delBtn);

      row.appendChild(info);
      row.appendChild(acts);
      row.addEventListener('click', () => switchConversation(c.id));
      el.drawerListContainer.appendChild(row);
    }
  };

  appendGroup('⭐ المثبّتة', pinned);
  appendGroup(pinned.length > 0 ? 'الأخيرة' : 'محادثاتك', recent);
}

function exportActiveConversationMarkdown() {
  const msgs = currentConversation && Array.isArray(currentConversation.messages)
    ? currentConversation.messages.filter((m) => m.role === 'user' || m.role === 'assistant')
    : [];
  if (msgs.length === 0) {
    showToast('المحادثة فارغة حالياً.', 'error');
    return;
  }

  const title = (currentConversation && currentConversation.title) || 'محادثة Nova';
  const lines = [`# ${title}`, `_تاريخ التصدير: ${new Date().toLocaleString('ar-SA')}_`, ''];

  for (const m of msgs) {
    if (m.role === 'user') {
      lines.push('### 👤 أنت:');
      if (m.selectedQuote) lines.push(`> ${m.selectedQuote.replace(/\n/g, '\n> ')}\n`);
      lines.push(m.text || '', '');
    } else {
      lines.push(`### ✨ Nova${m.durationMs ? ` (${formatDurationArabic(m.durationMs)})` : ''}:`);
      lines.push(m.text || '', '', '---', '');
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = title.replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '-').slice(0, 32) || 'chat';
  a.href = url;
  a.download = `nova-${safeName}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('تم تصدير المحادثة كملف Markdown', 'success');
}

// ============================================================================
// Token Display & Composer Availability
// ============================================================================

function updateTokenDisplay(totalTokens, prevTokens = 0, promptTokens = 0, candidateTokens = 0) {
  el.tokenCountValue.textContent = Number(totalTokens || 0).toLocaleString('en-US');
  el.tokenCounterPill.title =
    `إجمالي التوكنز في هذه المحادثة: ${Number(totalTokens || 0).toLocaleString('en-US')}\n` +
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
  el.sendMsgBtn.disabled = isConvRunning;
}

// ============================================================================
// Chat Stream, Live Streaming Bubble, Hover Edit/Copy, Regenerate, & Star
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
  sub.textContent = 'محادثتك مستمرة معك عبر كل المواقع — لخّص، قارن، قص المعادلات، أو عبّئ النماذج بأمان.';

  const cards = document.createElement('div');
  cards.className = 'welcome-cards';

  const starters = [
    {
      icon: Icons.summary(17),
      title: 'لخّص الصفحة الحالية',
      desc: 'بثّ لحظي سريع وموفّر للتوكنز في نقاط واضحة',
      prompt: 'لخّص الصفحة الحالية في نقاط منظمة ومختصرة.',
      mode: 'chat'
    },
    {
      icon: Icons.crop(17),
      title: 'قص معادلة أو جدول وحلّله',
      desc: 'حدّد بالماوس مربعاً حول الجزء المطلوب فقط بدقة عالية',
      action: 'crop'
    },
    {
      icon: Icons.form(17),
      title: 'عبّئ النموذج ببياناتي',
      desc: 'تعبئة ذكية + نموذج محلي آمن لكلمات المرور',
      prompt: 'افحص النموذج في هذه الصفحة وعبّئه باستخدام بيانات ملفي الشخصي، واستخدم الإدخال الآمن لأي كلمة مرور أو حقل ناقص.',
      mode: 'agent'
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
      if (item.action === 'crop') {
        startAreaCropCapture();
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

function enterEditMessageMode(msg) {
  editingMessageState = {
    messageId: msg.id,
    selectedQuote: msg.selectedQuote || null,
    imagePreviews: Array.isArray(msg.imagePreviews) ? msg.imagePreviews : null
  };
  el.editModeBanner.classList.remove('hidden');
  el.chatInput.value = msg.text || '';
  if (msg.selectedQuote) {
    setStagedSelection(msg.selectedQuote);
  }
  autoResizeTextarea();
  el.chatInput.focus();
  el.chatInput.setSelectionRange(el.chatInput.value.length, el.chatInput.value.length);
}

function cancelEditMessageMode() {
  editingMessageState = null;
  el.editModeBanner.classList.add('hidden');
}

async function regenerateFromAssistantMessage(assistantMsg) {
  if (isConvRunning || !currentConversation || !Array.isArray(currentConversation.messages)) return;
  const msgs = currentConversation.messages;
  const aIdx = msgs.findIndex((m) => m.id === assistantMsg.id);
  if (aIdx <= 0) return;

  let prevUserMsg = null;
  for (let i = aIdx - 1; i >= 0; i--) {
    if (msgs[i] && msgs[i].role === 'user') {
      prevUserMsg = msgs[i];
      break;
    }
  }
  if (!prevUserMsg) return;
  if (prevUserMsg.mode === 'agent' && !window.confirm('قد تعيد هذه الخطوة تنفيذ إجراءات على التبويب الحالي. هل تتابع؟')) return;

  liveSteps = [{ text: 'جاري إعادة توليد الرد...', stepType: 'info' }];
  isConvRunning = true;
  currentRunStartedAt = Date.now();
  renderLiveStepsBar();
  updateComposerAvailability();

  await chrome.runtime.sendMessage({
    type: 'SEND_CHAT_MESSAGE',
    convId: activeConvId,
    tabId: currentTabId,
    text: prevUserMsg.text || '',
    selectedText: prevUserMsg.selectedQuote || null,
    images: prevUserMsg.imagePreviews || [],
    imageThumbnails: prevUserMsg.imagePreviews || [],
    mode: prevUserMsg.mode || activeMode,
    editFromMessageId: prevUserMsg.id
  });
}

function buildMessageElement(msg, isLatestAssistant = false) {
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
        img.alt = `صورة مرفقة ${i + 1}`;
        img.title = 'اضغط لتكبير الصورة';
        img.addEventListener('click', () => openImageLightbox(src));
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

    // Hover Action Bar: Copy + Edit & Resend
    const hoverBar = document.createElement('div');
    hoverBar.className = 'msg-user-hover-bar';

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
        done.textContent = 'تم';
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
      hoverBar.appendChild(userCopyBtn);
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'msg-user-copy-btn';
    editBtn.title = 'تعديل الرسالة وإعادة الإرسال';
    editBtn.setAttribute('aria-label', 'تعديل الرسالة وإعادة الإرسال');
    editBtn.appendChild(Icons.edit(11));
    editBtn.addEventListener('click', () => enterEditMessageMode(msg));
    hoverBar.appendChild(editBtn);

    wrap.appendChild(hoverBar);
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

  const actionsCluster = document.createElement('div');
  actionsCluster.className = 'msg-assistant-actions';

  // Star / Save button
  const starredNow = isMessageStarred(msg.id);
  const starBtn = document.createElement('button');
  starBtn.type = 'button';
  starBtn.className = `msg-icon-action${starredNow ? ' starred' : ''}`;
  starBtn.title = starredNow ? 'إزالة من المحفوظات' : 'حفظ في مفضّلتي ⭐';
  starBtn.appendChild(Icons.star(13, starredNow));
  starBtn.addEventListener('click', async () => {
    const nowStarred = await toggleStarMessage(msg);
    starBtn.classList.toggle('starred', nowStarred);
    starBtn.textContent = '';
    starBtn.appendChild(Icons.star(13, nowStarred));
    starBtn.title = nowStarred ? 'إزالة من المحفوظات' : 'حفظ في مفضّلتي ⭐';
  });
  actionsCluster.appendChild(starBtn);

  // Regenerate button on latest assistant reply
  if (isLatestAssistant) {
    const regenBtn = document.createElement('button');
    regenBtn.type = 'button';
    regenBtn.className = 'msg-icon-action';
    regenBtn.title = 'إعادة توليد الرد';
    regenBtn.appendChild(Icons.refresh(13));
    regenBtn.addEventListener('click', () => regenerateFromAssistantMessage(msg));
    actionsCluster.appendChild(regenBtn);
  }

  // Copy reply button
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'msg-copy-btn';
  copyBtn.appendChild(Icons.copy(12));
  const copyTxt = document.createElement('span');
  copyTxt.textContent = 'نسخ';
  copyBtn.appendChild(copyTxt);

  copyBtn.addEventListener('click', async () => {
    const ok = await copyTextSafely(msg.text || '');
    if (!ok) return;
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
  });
  actionsCluster.appendChild(copyBtn);

  head.appendChild(brand);
  head.appendChild(actionsCluster);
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

// Live Streaming Assistant Card Updater (Zero flicker — updates body in place!)
function updateLiveStreamBubble(partialText) {
  let streamRow = document.getElementById('liveStreamingRow');
  if (!partialText) {
    if (streamRow) streamRow.remove();
    return;
  }

  // Remove empty welcome state if present
  const welcome = el.chatStream.querySelector('.welcome-state');
  if (welcome) welcome.remove();

  let bodyEl;
  if (!streamRow) {
    streamRow = document.createElement('div');
    streamRow.id = 'liveStreamingRow';
    streamRow.className = 'msg-row assistant';

    const card = document.createElement('div');
    card.className = 'msg-card-assistant streaming-card';

    const head = document.createElement('div');
    head.className = 'msg-assistant-head';
    const brand = document.createElement('div');
    brand.className = 'msg-assistant-brand';
    const dot = document.createElement('span');
    dot.className = 'msg-assistant-dot';
    dot.appendChild(Icons.sparkle(11));
    const lbl = document.createElement('span');
    lbl.textContent = 'Nova يكتب الآن...';
    brand.appendChild(dot);
    brand.appendChild(lbl);
    head.appendChild(brand);

    bodyEl = document.createElement('div');
    bodyEl.className = 'md-body';
    bodyEl.id = 'liveStreamingBody';

    card.appendChild(head);
    card.appendChild(bodyEl);
    streamRow.appendChild(card);
    el.chatStream.appendChild(streamRow);
  } else {
    bodyEl = document.getElementById('liveStreamingBody');
  }

  if (bodyEl) {
    const nearBottom = el.chatStream.scrollHeight - el.chatStream.scrollTop - el.chatStream.clientHeight < 120;
    renderSafeMarkdown(bodyEl, partialText, true);
    if (nearBottom) {
      el.chatStream.scrollTop = el.chatStream.scrollHeight;
    }
  }
}

function removeLiveStreamBubble() {
  const existing = document.getElementById('liveStreamingRow');
  if (existing) existing.remove();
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
  title.textContent = 'هل توافق على الإجراء؟';

  const desc = document.createElement('p');
  desc.className = 'action-card-desc';
  desc.textContent = 'راجع الإجراء والوجهة والبيانات المعروضة قبل الموافقة.';
  if (gate.requestCapturePermission) {
    desc.textContent = 'يتطلب Chrome إذن الوصول إلى جميع المواقع لالتقاط التبويب عند غياب إذن activeTab. سيُطلب الإذن مؤقتاً ويُزال بعد انتهاء الطلب.';
  }

  const preview = document.createElement('div');
  preview.className = 'safety-target-preview';

  const tName = document.createElement('div');
  tName.className = 'safety-target-name';
  tName.textContent = gate.elementInfo.displayName || 'إجراء';

  const tMeta = document.createElement('div');
  tMeta.className = 'safety-target-meta';
  const reasonText = Array.isArray(gate.reasons) && gate.reasons.length ? gate.reasons.join(' • ') : 'إجراء حساس';
  tMeta.textContent = `السبب: ${reasonText} (${gate.elementInfo.tag || 'button'})`;

  preview.appendChild(tName);
  preview.appendChild(tMeta);
  if (Array.isArray(gate.elementInfo.details)) {
    const list = document.createElement('ul');
    for (const detail of gate.elementInfo.details) {
      const item = document.createElement('li');
      item.textContent = String(detail);
      list.appendChild(item);
    }
    preview.appendChild(list);
  }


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
    const result = await chrome.runtime.sendMessage({
      type: 'RESOLVE_SAFETY_GATE',
      convId: gate.convId,
      gateId: gate.gateId,
      approved
    }).catch(() => null);
    renderChatStream(true);
    return result;
  };

  approveBtn.addEventListener('click', async () => {
    if (gate.requestCapturePermission) {
      try {
        const granted = await chrome.permissions.request({ origins: ['<all_urls>'] });
        if (!granted) { await resolveGate(false); return; }
        await chrome.storage.local.set({ novaTemporaryCapturePermission: true });
        const response = await resolveGate(true);
        if (!response?.ok) {
          await chrome.permissions.remove({ origins: ['<all_urls>'] });
          await chrome.storage.local.remove('novaTemporaryCapturePermission');
        }
      } catch (_) {
        try { await chrome.permissions.remove({ origins: ['<all_urls>'] }); } catch (__) {}
        await resolveGate(false);
      }
      return;
    }
    await resolveGate(true);
  });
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
      convId: activeConvId,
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

  const messages = currentConversation && Array.isArray(currentConversation.messages)
    ? currentConversation.messages
    : [];

  if (messages.length === 0 && !pendingGate && !pendingSecureInput && !liveStreamingText) {
    el.chatStream.appendChild(renderWelcomeState());
    return;
  }

  let lastAssistantId = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].role === 'assistant') {
      lastAssistantId = messages[i].id;
      break;
    }
  }

  for (const msg of messages) {
    el.chatStream.appendChild(buildMessageElement(msg, msg.id === lastAssistantId));
  }

  if (pendingGate) {
    el.chatStream.appendChild(buildSafetyGateCard(pendingGate));
  }

  if (pendingSecureInput) {
    el.chatStream.appendChild(buildSecureInputCard(pendingSecureInput));
  }

  if (isConvRunning && liveStreamingText) {
    updateLiveStreamBubble(liveStreamingText);
  }

  if (scrollToBottom) {
    requestAnimationFrame(() => {
      el.chatStream.scrollTop = el.chatStream.scrollHeight;
    });
  }
}

function updateLiveTimerTick() {
  if (!isConvRunning || !currentRunStartedAt) {
    clearInterval(liveTimerInterval);
    liveTimerInterval = null;
    return;
  }
  const elapsed = Math.max(0, Date.now() - currentRunStartedAt);
  el.liveTimerPill.textContent = `⏱ ${formatDurationArabic(elapsed)}`;
}

function renderLiveStepsBar() {
  if (!isConvRunning) {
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
  el.liveStepText.textContent = liveStreamingText
    ? 'جاري كتابة الرد مباشرة...'
    : (latest ? latest.text : 'جاري التفكير والتحليل...');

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
// Zero-Knowledge Local Secure Input Modal
// ============================================================================

let activeSecureModalRequest = null;

function openSecureInputModal(request) {
  activeSecureModalRequest = request;
  el.secureModalTitle.textContent = request.title || 'بيانات مطلوبة';
  el.secureModalDesc.textContent = `${request.description || ''} الموقع المصرح ${request.origin || ''}`;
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

function closeSecureInputModal(cancel = true) {
  const request = activeSecureModalRequest;
  el.secureModalFields.querySelectorAll('input').forEach(inp => { inp.value = ''; });
  el.secureModalFields.textContent = '';
  el.secureInputModal.classList.add('hidden');
  activeSecureModalRequest = null;
  if (cancel && request) {
    pendingSecureInput = null;
    chrome.runtime.sendMessage({ type: 'RESOLVE_SECURE_INPUT', convId: request.convId,
      requestId: request.requestId, submitted: false }).catch(() => {});
    renderChatStream(true);
  }
}

async function submitSecureInputModal(e) {
  if (e) e.preventDefault();
  const request = activeSecureModalRequest;
  if (!request) return;
  const inputs = Array.from(el.secureModalFields.querySelectorAll('input'));
  const missing = inputs.find(inp => inp.required && !inp.value.trim());
  if (missing) { missing.focus(); showToast('يرجى تعبئة الحقول المطلوبة.', 'error'); return; }
  const values = inputs.map(inp => inp.value);
  el.confirmSecureTopBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'SUBMIT_SECURE_FIELDS',
      convId: request.convId, requestId: request.requestId, values });
    if (!res?.ok) {
      showToast(res?.error || 'تعذرت التعبئة.', 'error');
      closeSecureInputModal(true);
      return;
    }
    pendingSecureInput = null;
    closeSecureInputModal(false);
    showToast('تمت تعبئة الحقول محلياً.', 'success');
    renderChatStream(true);
  } catch (_) {
    showToast('تعذر الاتصال بالصفحة. أعد الطلب.', 'error');
    closeSecureInputModal(true);
  } finally {
    values.fill('');
    el.confirmSecureTopBtn.disabled = false;
  }
}

// ============================================================================
// Images: Full Capture, Area Crop, Paste (Cmd+V), Drag & Drop, & Lightbox Zoom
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

function cropImageDataUrl(fullDataUrl, rect) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scaleX = img.width / Math.max(1, rect.viewportWidth);
      const scaleY = img.height / Math.max(1, rect.viewportHeight);
      const sx = Math.max(0, Math.round(rect.x * scaleX));
      const sy = Math.max(0, Math.round(rect.y * scaleY));
      const sw = Math.min(img.width - sx, Math.max(16, Math.round(rect.width * scaleX)));
      const sh = Math.min(img.height - sy, Math.max(16, Math.round(rect.height * scaleY)));

      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('تعذّر قص الصورة.'));
    img.src = fullDataUrl;
  });
}

async function stageImageDataUrl(rawDataUrl, sourceLabel = 'الصورة') {
  if (pendingScreenshots.length >= MAX_SCREENSHOTS) {
    showToast(`وصلت للحد الأقصى (${MAX_SCREENSHOTS} صور للرسالة الواحدة).`, 'error');
    return;
  }

  const maxVisionWidth = pendingScreenshots.length < 2 ? 1280 : 1024;
  const visionQuality = pendingScreenshots.length < 2 ? 0.84 : 0.76;
  const [vision, thumb] = await Promise.all([
    compressImageDataUrl(rawDataUrl, maxVisionWidth, visionQuality),
    compressImageDataUrl(rawDataUrl, 340, 0.65)
  ]);

  if (pendingScreenshots.length >= MAX_SCREENSHOTS) return;
  pendingScreenshots.push({
    id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    originalDataUrl: rawDataUrl,
    visionDataUrl: vision.dataUrl,
    thumbnailDataUrl: thumb.dataUrl,
    width: vision.width,
    height: vision.height
  });

  renderScreenshotGallery();
  el.chatInput.focus();
  showToast(`تم إرفاق ${sourceLabel} (${pendingScreenshots.length} / ${MAX_SCREENSHOTS})`, 'success');
}

function stageImageFile(file) {
  if (!file || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return;
  if (file.size > 15 * 1024 * 1024) { showToast('الصورة أكبر من 15 ميغابايت.', 'error'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      stageImageDataUrl(reader.result, 'الصورة');
    }
  };
  reader.readAsDataURL(file);
}

function openImageLightbox(src) {
  if (!src) return;
  activeLightboxSrc = src;
  el.lightboxImg.src = src;
  el.imageLightboxModal.classList.remove('hidden');
}

function closeImageLightbox() {
  el.imageLightboxModal.classList.add('hidden');
  el.lightboxImg.removeAttribute('src');
  activeLightboxSrc = '';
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
    img.alt = `صورة ${index + 1}`;
    img.title = 'اضغط لتكبير الصورة';
    img.addEventListener('click', () => openImageLightbox(shot.originalDataUrl || shot.visionDataUrl));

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
    dlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadDataUrl(shot.originalDataUrl || shot.visionDataUrl, index + 1);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'shot-mini-btn del';
    delBtn.title = `حذف الصورة #${index + 1}`;
    delBtn.appendChild(Icons.close(11));
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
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
    await stageImageDataUrl(res.dataUrl, 'لقطة الشاشة');
  } catch (_) {
    showToast('تعذّر التقاط لقطة الشاشة لهذه الصفحة.', 'error');
  }
}

async function startAreaCropCapture() {
  if (typeof currentTabId !== 'number') return;
  if (isAreaCropping) {
    chrome.tabs.sendMessage(currentTabId, { type: 'CANCEL_AREA_CROP' }).catch(() => {});
    isAreaCropping = false;
    return;
  }
  if (pendingScreenshots.length >= MAX_SCREENSHOTS) {
    showToast(`وصلت للحد الأقصى (${MAX_SCREENSHOTS} صور للرسالة الواحدة).`, 'error');
    return;
  }

  isAreaCropping = true;
  showToast('اسحب بالماوس داخل الصفحة لتحديد الجزء المطلوب ✂️');
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'START_AREA_CROP',
      tabId: currentTabId
    });
    if (!res || res.cancelled) return;
    if (!res.ok || !res.dataUrl || !res.rect) {
      showToast((res && res.error) || 'تعذّر قص الجزء المحدد.', 'error');
      return;
    }
    const croppedPng = await cropImageDataUrl(res.dataUrl, res.rect);
    await stageImageDataUrl(croppedPng, 'الجزء المقصوص');
  } catch (_) {
    showToast('تعذّر قص الجزء المحدد من الصفحة.', 'error');
  } finally {
    isAreaCropping = false;
  }
}

function clearStagedScreenshot() {
  pendingScreenshots = [];
  renderScreenshotGallery();
}

function downloadDataUrl(dataUrl, indexNum = 1) {
  if (!dataUrl) return;
  const link = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  link.href = dataUrl;
  link.download = `nova-screenshot-${indexNum}-${stamp}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast('تم حفظ الصورة على جهازك', 'success');
}

// ============================================================================
// Arabic Voice-to-Text Dictation (Web Speech API — Zero Tokens!)
// ============================================================================

async function toggleVoiceDictation() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showToast('متصفحك لا يدعم الإملاء الصوتي المدمج.', 'error');
    return;
  }

  if (isRecordingVoice && speechRecognition) {
    speechRecognition.stop();
    return;
  }

  if (!sessionStorage.getItem('nova_speech_ack')) {
    if (!window.confirm('قد يرسل المتصفح الصوت إلى خدمة التعرف على الكلام. هل توافق؟')) return;
    sessionStorage.setItem('nova_speech_ack', '1');
  }
  // Ensure microphone permission is granted to extension origin
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
  } catch (_) {
    // Chrome Side Panel cannot render native permission bubble until granted once in a standard tab
    chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html?requestMic=1') });
    showToast('اسمح بالمايكروفون من التبويب الذي فُتح لمرة واحدة فقط.');
    return;
  }

  const rec = new SpeechRec();
  rec.lang = 'ar-SA';
  rec.interimResults = true;
  rec.continuous = false;
  speechRecognition = rec;

  const baseBefore = el.chatInput.value ? `${el.chatInput.value.trim()} ` : '';

  rec.onstart = () => {
    isRecordingVoice = true;
    el.voiceMicBtn.classList.add('recording');
    showToast('🎙️ تكلّم الآن...');
  };

  rec.onresult = (event) => {
    let transcript = '';
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    el.chatInput.value = `${baseBefore}${transcript}`.trimStart();
    autoResizeTextarea();
  };

  rec.onerror = (event) => {
    if (event && event.error === 'not-allowed') {
      chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html?requestMic=1') });
    }
  };

  rec.onend = () => {
    isRecordingVoice = false;
    el.voiceMicBtn.classList.remove('recording');
    el.chatInput.focus();
  };

  rec.start();
}

function handleOneTimeMicGrantTabIfNeeded() {
  if (!location.search.includes('requestMic=1')) return false;
  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      stream.getTracks().forEach((t) => t.stop());
      showToast('تم تفعيل المايكروفون بنجاح! يمكنك إغلاق هذا التبويب والعودة للوحة Nova.', 'success');
      setTimeout(() => window.close(), 1200);
    })
    .catch(() => {
      showToast('يرجى السماح بالمايكروفون من شريط عنوان المتصفح بالأعلى.', 'error');
    });
  return true;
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
    if (res && res.ok && res.text) setStagedSelection(res.text);
  } catch (_) {}
}

// ============================================================================
// Send Chat Message & Quick Prompts
// ============================================================================

async function sendMessage(overrideText = null) {
  if (isConvRunning) return;

  const text = (overrideText !== null ? overrideText : el.chatInput.value).trim();
  const hasImage = pendingScreenshots.length > 0 || Boolean(editingMessageState && editingMessageState.imagePreviews);
  const hasSelection = Boolean(pendingSelectionText && pendingSelectionText.length > 2);

  if (!text && !hasImage && !hasSelection) return;

  if (!currentSettings.apiKey || !currentSettings.apiKey.trim()) {
    showToast('أضف مفتاح Gemini API أولاً في الإعدادات.', 'error');
    switchMainTab('settings');
    el.apiKeyInput.focus();
    return;
  }

  const images = pendingScreenshots.length > 0
    ? pendingScreenshots.map((s) => s.visionDataUrl)
    : (editingMessageState && editingMessageState.imagePreviews ? editingMessageState.imagePreviews : []);

  const imageThumbnails = pendingScreenshots.length > 0
    ? pendingScreenshots.map((s) => s.thumbnailDataUrl)
    : (editingMessageState && editingMessageState.imagePreviews ? editingMessageState.imagePreviews : []);

  const selectedText = hasSelection ? pendingSelectionText : null;
  const editFromMessageId = editingMessageState ? editingMessageState.messageId : null;

  if (overrideText === null) {
    el.chatInput.value = '';
    autoResizeTextarea();
  }
  cancelEditMessageMode();
  clearStagedScreenshot();
  clearStagedSelection(true);

  liveSteps = [{ text: 'جاري الإرسال إلى Nova...', stepType: 'info' }];
  liveStreamingText = '';
  isConvRunning = true;
  currentRunStartedAt = Date.now();
  renderLiveStepsBar();
  updateComposerAvailability();

  let res;
  try {
    res = await chrome.runtime.sendMessage({
    type: 'SEND_CHAT_MESSAGE',
    convId: activeConvId,
    tabId: currentTabId,
    text,
    selectedText,
    images,
    imageThumbnails,
    mode: activeMode,
    editFromMessageId
  });

  } catch (_) {
    res = { ok: false, error: 'تعذر الاتصال بالخلفية.' };
  }
  if (!res || !res.ok) {
    if (overrideText === null) { el.chatInput.value = text; autoResizeTextarea(); }
    isConvRunning = false;
    renderLiveStepsBar();
    updateComposerAvailability();
    showToast(res?.error || 'تعذر الإرسال.', 'error');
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
        await novaStorage.set({ nova_quick_prompts: customQuickPrompts });
        renderQuickPrompts();
        showToast('تم حذف الأمر السريع');
      });
      chip.appendChild(delBtn);
    }

    el.quickPromptsList.appendChild(chip);
  }
}

// ============================================================================
// Profile Management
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
  const data = await novaStorage.get(['nova_profile']);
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

  await novaStorage.set({ nova_profile: profile });
  showToast('تم حفظ ملفك الشخصي محلياً بنجاح', 'success');
}

// ============================================================================
// Settings & Plan-Verified Model Discovery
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

  const hasPreferred = preferredModel === 'custom' || fetchedModelsCache.some((m) => m.id === preferredModel);
  if (hasPreferred && preferredModel) {
    el.modelSelect.value = preferredModel;
  } else if (fetchedModelsCache.some((m) => m.id === 'gemini-2.5-flash')) {
    el.modelSelect.value = 'gemini-2.5-flash';
  } else {
    el.modelSelect.value = fetchedModelsCache[0].id;
  }

  el.modelsCountPill.textContent = `${fetchedModelsCache.length} متاح في القائمة`;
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
  await novaStorage.set({ nova_settings: currentSettings });
  updateModelBadge();
  renderHeaderModelPopover();
  closeHeaderModelPopover();
  showToast(`تم التبديل إلى ${displayLabel || modelId}`, 'success');
}

function renderHeaderModelPopover() {
  el.headerModelList.textContent = '';
  const list = fetchedModelsCache.slice(0, 10);
  el.popoverModelCount.textContent = `${list.length} موديل`;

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

  if (currentSettings.customModel && currentSettings.customModel.trim()) {
    const isCustomActive = activeId === 'custom';
    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = `model-pop-item${isCustomActive ? ' active' : ''}`;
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

let modelFetchSequence = 0;
async function fetchModelsForKey(apiKey, { silent = false } = {}) {
  const sequence = ++modelFetchSequence;
  const key = String(apiKey || '').trim();
  if (!key) {
    hideModelsSection();
    return { ok: false, error: 'أدخل مفتاح API أولاً.' };
  }

  el.refreshModelsBtn.classList.add('spinning');
  if (!silent) {
    el.testStatusMsg.className = 'test-status-msg loading';
    el.testStatusMsg.textContent = 'جاري فحص الموديلات المعروضة للمفتاح...';
  }

  try {
    const res = await chrome.runtime.sendMessage({ type: 'FETCH_MODELS', apiKey: key });
    if (sequence !== modelFetchSequence || el.apiKeyInput.value.trim() !== key) {
      return { ok: false, error: 'تغير المفتاح أثناء الطلب.' };
    }
    if (res && res.ok && Array.isArray(res.models) && res.models.length > 0) {
      lastFetchedKey = key;
      const desired = el.modelSelect.value || currentSettings.modelPreset || 'gemini-2.5-flash';
      populateModelsDropdown(res.models, desired);
      if (!silent) {
        el.testStatusMsg.className = 'test-status-msg ok';
        el.testStatusMsg.textContent = `✓ تم جلب ${res.models.length} موديل`;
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
    if (sequence !== modelFetchSequence) return { ok: false, error: 'تغير الطلب.' };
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
  const data = await novaStorage.get(['nova_settings', 'nova_quick_prompts']);
  currentSettings = { ...DEFAULT_SETTINGS, ...(data.nova_settings || {}) };
  customQuickPrompts = Array.isArray(data.nova_quick_prompts) ? data.nova_quick_prompts : [];

  el.apiKeyInput.value = currentSettings.apiKey || '';
  el.customModelInput.value = currentSettings.customModel || '';
  el.visualHighlightToggle.checked = currentSettings.visualHighlight !== false;
  el.quickAskToggle.checked = currentSettings.quickAskEnabled !== false;
  el.sensitiveKeywordsInput.value = currentSettings.customSensitiveKeywords || '';

  applyAccentTheme(currentSettings.accentTheme || 'cobalt', false);

  if (currentSettings.apiKey && currentSettings.apiKey.trim()) {
    lastFetchedKey = currentSettings.apiKey.trim();
    if (
      Array.isArray(currentSettings.availableModels) &&
      currentSettings.availableModels.length > 0 &&
      currentSettings.availableModels.length <= 10
    ) {
      populateModelsDropdown(currentSettings.availableModels, currentSettings.modelPreset);
    } else {
      fetchModelsForKey(currentSettings.apiKey.trim(), { silent: true }).then((res) => {
        if (res && res.ok) {
          currentSettings.availableModels = res.models.slice(0, 10);
          currentSettings.modelsVerifiedForPlan = false;
          const stillValid = currentSettings.modelPreset === 'custom' ||
            currentSettings.availableModels.some((m) => m.id === currentSettings.modelPreset);
          if (!stillValid) {
            currentSettings.modelPreset = el.modelSelect.value || currentSettings.availableModels[0].id;
          }
          novaStorage.set({ nova_settings: currentSettings }).catch(() => {});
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

  if (key && (fetchedModelsCache.length === 0 || key !== lastFetchedKey)) {
    await fetchModelsForKey(key, { silent: false });
  }
  if (!key) hideModelsSection();

  currentSettings = {
    ...currentSettings,
    apiKey: key,
    modelPreset: key && el.modelSelect.value ? el.modelSelect.value : 'gemini-2.5-flash',
    customModel: el.customModelInput.value.trim(),
    availableModels: key ? fetchedModelsCache : [],
    modelsVerifiedForPlan: false,
    visualHighlight: el.visualHighlightToggle.checked,
    quickAskEnabled: el.quickAskToggle.checked,
    customSensitiveKeywords: el.sensitiveKeywordsInput.value.trim(),
    interactionMode: activeMode,
    accentTheme: document.documentElement.dataset.accent || 'cobalt'
  };

  await novaStorage.set({ nova_settings: currentSettings });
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
    const res = await chrome.runtime.sendMessage({ type: 'TEST_API_KEY', apiKey, model });
    if (res && res.ok) {
      el.testStatusMsg.className = 'test-status-msg ok';
      el.testStatusMsg.textContent = `✓ متصل (${modelsRes.models.length} موديل متاح في القائمة)`;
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
// Event Wiring
// ============================================================================

function autoResizeTextarea() {
  el.chatInput.style.height = 'auto';
  el.chatInput.style.height = `${Math.min(el.chatInput.scrollHeight, 120)}px`;
}

function bindEvents() {
  document.getElementById('grantSiteBtn').addEventListener('click', async () => {
    try {
      const url = new URL(currentTabUrl);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('صفحة غير مدعومة.');
      const pattern = url.protocol + '//' + url.hostname + '/*';
      const granted = await chrome.permissions.request({ origins: [pattern] });
      if (!granted) { showToast('لم يُمنح إذن الموقع.', 'error'); return; }
      const res = await chrome.runtime.sendMessage({ type: 'REGISTER_SITE', tabId: currentTabId });
      if (!res?.ok) throw new Error(res?.error || 'تعذر تفعيل الموقع.');
      showToast('تم تفعيل الوصول لهذا الموقع.', 'success');
    } catch (err) { showToast(err.message || 'تعذر منح الإذن.', 'error'); }
  });

  // Header Model Switcher
  el.headerModelPill.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleHeaderModelPopover();
  });

  document.addEventListener('click', (e) => {
    if (!el.headerModelPicker.contains(e.target)) {
      closeHeaderModelPopover();
    }
  });

  // Gemini-Style Drawer & New Chat & Export & Clear
  el.openDrawerBtn.addEventListener('click', () => openDrawer('chats'));
  el.closeDrawerBtn.addEventListener('click', closeDrawer);
  el.historyDrawerBackdrop.addEventListener('mousedown', (e) => {
    if (e.target === el.historyDrawerBackdrop) closeDrawer();
  });
  el.drawerNewChatBtn.addEventListener('click', createNewConversation);
  el.newChatBtn.addEventListener('click', createNewConversation);
  el.exportChatBtn.addEventListener('click', exportActiveConversationMarkdown);

  el.drawerTabChats.addEventListener('click', () => {
    activeDrawerTab = 'chats';
    el.drawerTabChats.classList.add('active');
    el.drawerTabSaved.classList.remove('active');
    renderDrawerList();
  });

  el.drawerTabSaved.addEventListener('click', () => {
    activeDrawerTab = 'saved';
    el.drawerTabSaved.classList.add('active');
    el.drawerTabChats.classList.remove('active');
    renderDrawerList();
  });

  el.drawerSearchInput.addEventListener('input', renderDrawerList);

  el.clearChatBtn.addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({
      type: 'CLEAR_CONVERSATION',
      convId: activeConvId
    });
    clearStagedScreenshot();
    cancelEditMessageMode();
    pendingGate = null;
    pendingSecureInput = null;
    liveSteps = [];
    liveStreamingText = '';
    isConvRunning = false;
    applyConversationPayload(res);
    showToast('تم تفريغ المحادثة الحالية');
  });

  // Navigation tabs
  el.navTabs.forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });

  el.dismissUpdateBtn.addEventListener('click', () => {
    el.githubUpdateBanner.classList.add('hidden');
  });
  document.getElementById('refreshNovaBtn').addEventListener('click', refreshNovaFromGitHub);
  el.updateDownloadLink.addEventListener('click', refreshNovaFromGitHub);
  const setupModal = document.getElementById('updaterSetupModal');
  const browserSelect = document.getElementById('updaterBrowser');
  browserSelect.addEventListener('change', updateSetupCommand);
  document.getElementById('closeUpdaterSetupBtn').addEventListener('click', () => {
    setupModal.classList.add('hidden');
    document.getElementById('refreshNovaBtn').focus();
  });
  document.getElementById('copyUpdaterCommandBtn').addEventListener('click', async () => {
    const command = document.getElementById('updaterSetupCommand');
    if (await copyTextSafely(command.value)) showToast('تم نسخ أمر التثبيت', 'success');
    else { command.focus(); command.select(); }
  });

  el.goToSettingsBtn.addEventListener('click', () => {
    switchMainTab('settings');
    setTimeout(() => el.apiKeyInput.focus(), 100);
  });

  // Mode Switcher
  el.modeBtnChat.addEventListener('click', () => setInteractionMode('chat', true));
  el.modeBtnAgent.addEventListener('click', () => setInteractionMode('agent', true));

  // Edit Mode Cancel
  el.cancelEditBtn.addEventListener('click', () => {
    cancelEditMessageMode();
    el.chatInput.value = '';
    autoResizeTextarea();
  });

  // Chat Composer + Paste Images (Cmd+V / Ctrl+V) + Drag & Drop Images
  el.chatInput.addEventListener('input', autoResizeTextarea);
  el.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  el.sendMsgBtn.addEventListener('click', () => sendMessage());

  document.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) stageImageFile(file);
      }
    }
  });

  el.panels.chat.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.composerDock.classList.add('drag-over');
  });

  el.panels.chat.addEventListener('dragleave', (e) => {
    if (!el.panels.chat.contains(e.relatedTarget)) {
      el.composerDock.classList.remove('drag-over');
    }
  });

  el.panels.chat.addEventListener('drop', (e) => {
    e.preventDefault();
    el.composerDock.classList.remove('drag-over');
    const files = e.dataTransfer && e.dataTransfer.files;
    if (!files || files.length === 0) return;
    Array.from(files).slice(0, MAX_SCREENSHOTS).forEach(stageImageFile);
  });

  // Stop Agent immediately
  el.stopAgentBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'STOP_AGENT', convId: activeConvId });
    isConvRunning = false;
    liveStreamingText = '';
    pendingGate = null;
    pendingSecureInput = null;
    removeLiveStreamBubble();
    closeSecureInputModal(true);
    renderLiveStepsBar();
    updateComposerAvailability();
  });

  // Highlighted selection controls
  el.removeSelectionBtn.addEventListener('click', () => clearStagedSelection(true));
  el.selectionActionChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const prompt = chip.dataset.selPrompt;
      if (prompt && pendingSelectionText) sendMessage(prompt);
    });
  });

  // Screenshot, Crop, Voice Mic, & Lightbox
  el.captureScreenshotBtn.addEventListener('click', captureTabScreenshot);
  el.cropScreenshotBtn.addEventListener('click', startAreaCropCapture);
  el.voiceMicBtn.addEventListener('click', toggleVoiceDictation);
  el.clearAllScreenshotsBtn.addEventListener('click', clearStagedScreenshot);

  el.closeLightboxBtn.addEventListener('click', closeImageLightbox);
  el.imageLightboxModal.addEventListener('mousedown', (e) => {
    if (e.target === el.imageLightboxModal) closeImageLightbox();
  });
  el.lightboxDownloadBtn.addEventListener('click', () => {
    if (activeLightboxSrc) downloadDataUrl(activeLightboxSrc, 1);
  });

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
    await novaStorage.set({ nova_quick_prompts: customQuickPrompts });
    renderQuickPrompts();
    el.quickPromptModal.classList.add('hidden');
    showToast('تمت إضافة الأمر السريع', 'success');
  });

  // Profile form
  el.addCustomFieldBtn.addEventListener('click', () => addCustomFieldRow('', ''));
  el.profileForm.addEventListener('submit', saveProfile);

  // Settings form & Accent Themes
  el.accentSwatches.querySelectorAll('.accent-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyAccentTheme(btn.dataset.accentChoice, true);
    });
  });

  el.apiKeyInput.addEventListener('input', () => {
    ++modelFetchSequence;
    clearTimeout(keyFetchDebounceTimer);
    lastFetchedKey = '';
    hideModelsSection();
    el.testStatusMsg.textContent = '';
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

  // Global Escape key closes any open overlay cleanly
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.getElementById('updaterSetupModal').classList.add('hidden');
      closeHeaderModelPopover();
      if (isAreaCropping && typeof currentTabId === 'number') {
        chrome.tabs.sendMessage(currentTabId, { type: 'CANCEL_AREA_CROP' }).catch(() => {});
        isAreaCropping = false;
      } else if (!el.imageLightboxModal.classList.contains('hidden')) {
        closeImageLightbox();
      } else if (!el.historyDrawerBackdrop.classList.contains('hidden')) {
        closeDrawer();
      } else if (!el.secureInputModal.classList.contains('hidden')) {
        closeSecureInputModal(true);
      } else if (!el.quickPromptModal.classList.contains('hidden')) {
        el.quickPromptModal.classList.add('hidden');
      } else if (editingMessageState) {
        cancelEditMessageMode();
      }
    }
  });

  // Keep active tab domain badge updated WITHOUT resetting the ongoing conversation!
  chrome.tabs.onActivated.addListener(() => {
    syncActiveBrowserTab();
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tabId === currentTabId && (changeInfo.url || changeInfo.status === 'complete')) {
      updateHeaderTabInfo(tab);
    }
  });
}

// ============================================================================
// GitHub Update Checker & Bootstrap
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
    const localVer = chrome.runtime.getManifest().version || '2.0.0';
    const res = await fetch(`${GITHUB_MANIFEST_RAW}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const remoteManifest = await res.json();
    if (remoteManifest && remoteManifest.version && isNewerSemver(remoteManifest.version, localVer)) {
      el.updateBannerTitle.textContent = `تحديث جديد متاح لـ Nova (v${remoteManifest.version})`;
      el.githubUpdateBanner.classList.remove('hidden');
    }
  } catch (_) {}
}

const NOVA_UPDATER_HOST = 'com.nova_extension.updater';
let novaUpdateInProgress = false;

// Unpacked extensions can read their own files. Reload only after a change
// remains stable across two checks and any active conversation has finished.
const DEV_RELOAD_FILES = [
  'manifest.json', 'background.js', 'content.js', 'storage.js',
  'sidepanel.html', 'sidepanel.css', 'sidepanel.js',
  'icons/icon16.png', 'icons/icon48.png', 'icons/icon128.png'
];

async function startLocalDevelopmentReload() {
  try {
    if ((await chrome.management.getSelf()).installType !== 'development' || !chrome.storage.session) return;
    const key = 'nova_dev_file_fingerprint';
    let candidate = '';
    let checking = false;
    const check = async () => {
      if (checking || novaUpdateInProgress) return;
      checking = true;
      try {
        const stamp = Date.now();
        const hashes = await Promise.all(DEV_RELOAD_FILES.map(async (name) => {
          const response = await fetch(chrome.runtime.getURL(name) + '?dev=' + stamp, { cache: 'no-store' });
          if (!response.ok) throw new Error('Local file unavailable');
          const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
          return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
        }));
        const fingerprint = hashes.join(':');
        const saved = (await chrome.storage.session.get(key))[key];
        if (!saved) {
          await chrome.storage.session.set({ [key]: fingerprint });
          return;
        }
        if (saved === fingerprint) { candidate = ''; return; }
        if (candidate !== fingerprint) { candidate = fingerprint; return; }
        if (isConvRunning || pendingGate || pendingSecureInput) return;
        const status = await chrome.runtime.sendMessage({ type: 'GET_DEV_RELOAD_STATUS' });
        if (!status?.ok || status.busy) return;
        await chrome.storage.session.set({ [key]: fingerprint });
        const previous = saved.split(':');
        const changed = DEV_RELOAD_FILES.filter((_, index) => previous[index] !== hashes[index]);
        if (changed.every((name) => ['sidepanel.html', 'sidepanel.css', 'sidepanel.js'].includes(name))) {
          location.reload();
        } else {
          chrome.runtime.reload();
        }
      } catch (_) {
        // A file may be temporarily unavailable while an editor saves it.
      } finally {
        checking = false;
      }
    };
    await check();
    setInterval(check, 5000);
  } catch (_) {}
}

function updateSetupCommand() {
  const browser = document.getElementById('updaterBrowser').value;
  document.getElementById('updaterSetupCommand').value =
    `python3 nova_updater.py install --browser ${browser} --extension-id ${chrome.runtime.id}`;
}

function showUpdaterSetup(permissionHelp = false) {
  updateSetupCommand();
  document.getElementById('updaterSetupDesc').textContent = permissionHelp
    ? 'رفض النظام وصول Chrome إلى مجلد الإضافة. على macOS افتح إعدادات النظام، ثم الخصوصية والأمان، ثم الملفات والمجلدات، واسمح للمتصفح بالوصول إلى التنزيلات إذا كانت الإضافة هناك.'
    : 'يتطلب تحديث الإضافة المحمّلة يدويًا تثبيت مساعد محلي مرة واحدة على macOS أو Linux. افتح الطرفية داخل مجلد Nova المثبت وشغّل الأمر التالي.';
  document.getElementById('updaterInstallControls').classList.toggle('hidden', permissionHelp);
  document.getElementById('updaterSetupHint').textContent = permissionHelp
    ? 'بعد تعديل الإذن قد يلزم إعادة تشغيل المتصفح. يمكنك أيضًا تثبيت الإضافة من مجلد آخر وإعادة تسجيل المساعد.'
    : 'بعد التثبيت اضغط زر التحديث في رأس اللوحة. يجب أن يكون هذا هو مجلد الإضافة المحمّل في المتصفح.';
  document.getElementById('updaterSetupModal').classList.remove('hidden');
  document.getElementById('closeUpdaterSetupBtn').focus();
}

async function refreshNovaFromGitHub() {
  if (novaUpdateInProgress) return;
  const button = document.getElementById('refreshNovaBtn');
  novaUpdateInProgress = true;
  button.disabled = true;
  button.classList.add('spinning');
  el.updateDownloadLink.disabled = true;
  const send = (message) => chrome.runtime.sendNativeMessage(NOVA_UPDATER_HOST, message);
  try {
    let result;
    try {
      result = await send({ op: 'check' });
    } catch (_) {
      showUpdaterSetup();
      return;
    }
    if (!result?.ok) {
      if (/Operation not permitted|Permission denied|Errno 1|Errno 13/i.test(result?.error || '')) {
        showUpdaterSetup(true);
        return;
      }
      throw new Error(result?.error || 'تعذر فحص التحديث.');
    }
    if (!result.available) {
      showToast('لديك أحدث نسخة من GitHub', 'success');
      el.githubUpdateBanner.classList.add('hidden');
      return;
    }
    if (isConvRunning && !window.confirm('سيعيد التحديث تشغيل الإضافة وقد يوقف الطلب الجاري. هل تتابع؟')) return;
    const permissions = Array.isArray(result.permissionChanges) && result.permissionChanges.length > 0;
    if (permissions && !window.confirm('يتضمن التحديث تغييرات في صلاحيات الإضافة. راجع إصدار GitHub قبل الموافقة. هل تتابع؟')) return;
    const updated = await send({ op: 'update', sha: result.sha, allowPermissionChanges: permissions });
    if (!updated?.ok) {
      if (/Operation not permitted|Permission denied|Errno 1|Errno 13/i.test(updated?.error || '')) {
        showUpdaterSetup(true);
        return;
      }
      throw new Error(updated?.error || 'تعذر تثبيت التحديث.');
    }
    if (updated.updated) {
      showToast('تم التحديث. ستُعاد تهيئة Nova الآن.', 'success');
      setTimeout(() => chrome.runtime.reload(), 600);
    } else {
      showToast('لديك أحدث نسخة من GitHub', 'success');
    }
  } catch (error) {
    showToast(error.message || 'تعذر تحديث Nova.', 'error');
  } finally {
    novaUpdateInProgress = false;
    button.disabled = false;
    button.classList.remove('spinning');
    el.updateDownloadLink.disabled = false;
  }
}

async function init() {
  if (handleOneTimeMicGrantTabIfNeeded()) return;
  bindEvents();
  startLocalDevelopmentReload();
  connectBackgroundPort();
  await Promise.all([loadSettingsAndPrompts(), loadProfile(), loadSavedAnswers()]);
  await Promise.all([syncActiveBrowserTab(), refreshActiveConversation()]);
  checkForGitHubUpdate();
}

init();
