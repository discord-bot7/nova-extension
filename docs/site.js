/**
 * Nova Landing Site — Interactive Theme Switcher, Live Streaming Mockup,
 * Web Audio Chime Preview, Dynamic GitHub Changelog & Lightbox
 */

'use strict';

const REPO_SLUG = 'discord-bot7/nova-extension';
const FALLBACK_RELEASES = [
  {
    version: '2.5.0',
    date: '2027-01-01',
    title: 'سجل التحديثات المصوّر التلقائي (What\'s New)',
    image: 'images/updates/v2.5.0-changelog.svg',
    added: [
      'نافذة "ما الجديد" تظهر تلقائياً بعد كل تحديث مع صور توضيحية.',
      'زر رقم الإصدار في الهيدر والإعدادات لعرض السجل الكامل في أي وقت.',
      'معاينة تفاصيل وصور التحديث القادم من GitHub قبل التحميل.'
    ]
  },
  {
    version: '2.4.3',
    date: '2027-01-01',
    title: 'إصلاح التفاف فقاعات رسائل المستخدم',
    image: 'images/updates/v2.4.3-bubbles.svg',
    fixed: [
      'إصلاح تكسّر الكلمات القصيرة داخل فقاعات رسائلك (الو / كيف حالك).',
      'إصلاح نفس مشكلة العرض داخل نافذة السؤال السريع العائمة.'
    ]
  },
  {
    version: '2.4.2',
    date: '2027-01-01',
    title: 'حماية الحذف، قفل المثبّتة، ونغمة الإتمام',
    image: 'images/updates/v2.4.2-safety-sound.svg',
    added: [
      'نافذة تأكيد أنيقة قبل أي حذف دائم لتفادي الحذف بالخطأ.',
      'قفل (🔒 محمي) يمنع حذف المحادثات المثبّتة إلا بعد فك التثبيت.',
      'نغمة تنبيه هادئة عند انتهاء Nova من المهمة مع زر تجربة.'
    ]
  },
  {
    version: '2.4.1',
    date: '2027-01-01',
    title: 'هيدر أنيق من سطرين بدون تداخل',
    image: 'images/updates/v2.4.1-header.svg',
    fixed: [
      'إزالة التداخل بين زر الموديل وعدّاد التوكنز والأزرار المتوسّعة عند الهوفر.'
    ]
  }
];

// ---------------------------------------------------------------------------
// 1. Live Accent Theme Switcher (Matches Extension 4 White Themes)
// ---------------------------------------------------------------------------

function applyTheme(name) {
  const valid = ['cobalt', 'emerald', 'violet', 'obsidian'].includes(name) ? name : 'cobalt';
  document.documentElement.dataset.accent = valid;
  document.querySelectorAll('[data-theme]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === valid);
  });
  try {
    localStorage.setItem('nova_site_theme', valid);
  } catch (_) {}
}

try {
  const saved = localStorage.getItem('nova_site_theme');
  if (saved) applyTheme(saved);
} catch (_) {}

document.querySelectorAll('[data-theme]').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
});

// ---------------------------------------------------------------------------
// 2. Sticky Navbar Shadow + Scroll Reveal Observer
// ---------------------------------------------------------------------------

const nav = document.getElementById('siteNav');
window.addEventListener('scroll', () => {
  if (nav) nav.classList.toggle('scrolled', window.scrollY > 12);
}, { passive: true });

const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.reveal').forEach((node) => observer.observe(node));

// ---------------------------------------------------------------------------
// 3. Interactive Side Panel Streaming Mockup
// ---------------------------------------------------------------------------

const STREAM_DEMO_TEXT = 'أهلاً بك! لخّصت الصفحة في 3 نقاط سريعة وعبّأت الاسم والبريد الإلكتروني بنجاح. تبقّى حقل كلمة المرور — فتحت لك نموذج الإدخال المحلي الآمن.';
const streamTarget = document.getElementById('mockStreamText');
let streamTimer = null;

function playMockStream() {
  if (!streamTarget) return;
  clearInterval(streamTimer);
  streamTarget.textContent = '';
  const words = STREAM_DEMO_TEXT.split(' ');
  let i = 0;
  streamTimer = setInterval(() => {
    if (i >= words.length) {
      clearInterval(streamTimer);
      return;
    }
    streamTarget.textContent += (i === 0 ? '' : ' ') + words[i];
    i++;
  }, 55);
}

playMockStream();
const replayBtn = document.getElementById('mockReplayBtn');
if (replayBtn) replayBtn.addEventListener('click', playMockStream);

document.querySelectorAll('#mockModeSwitch .m-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mockModeSwitch .m-opt').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const ph = document.getElementById('mockPlaceholder');
    if (ph) {
      ph.textContent = btn.dataset.mode === 'agent'
        ? 'اطلب تعبئة نموذج أو النقر أو قص شاشة...'
        : 'اسأل Nova أو الصق صورة (Cmd+V)...';
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Play Real Nova Completion Chime (Web Audio API)
// ---------------------------------------------------------------------------

let audioCtx = null;
function playNovaChime() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

  const playNote = (freq, offset, dur, gainPeak) => {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    const t0 = audioCtx.currentTime + offset;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };
  playNote(659.25, 0, 0.24, 0.07);
  playNote(987.77, 0.095, 0.34, 0.065);
}

const demoChimeBtn = document.getElementById('playDemoChimeBtn');
if (demoChimeBtn) {
  demoChimeBtn.addEventListener('click', playNovaChime);
}

// ---------------------------------------------------------------------------
// 5. Render Releases Grid (Live from changelog.json with Fallback)
// ---------------------------------------------------------------------------

function normalizeImgPath(img) {
  if (!img) return '';
  return img.replace(/^docs\//, '');
}

function renderReleases(list) {
  const grid = document.getElementById('releasesGrid');
  if (!grid) return;
  grid.textContent = '';

  list.slice(0, 4).forEach((rel) => {
    const card = document.createElement('article');
    card.className = 'rel-card';

    const head = document.createElement('div');
    head.className = 'rel-head';
    const ver = document.createElement('span');
    ver.className = 'rel-ver';
    ver.textContent = `v${rel.version}`;
    const dt = document.createElement('span');
    dt.className = 'rel-date';
    dt.textContent = rel.date || '';
    head.appendChild(ver);
    head.appendChild(dt);

    const h3 = document.createElement('h3');
    h3.textContent = rel.title || `تحديث v${rel.version}`;

    card.appendChild(head);
    card.appendChild(h3);

    if (rel.image) {
      const img = document.createElement('img');
      img.className = 'rel-img';
      img.src = normalizeImgPath(rel.image);
      img.alt = rel.title || `Nova v${rel.version}`;
      img.loading = 'lazy';
      img.addEventListener('click', () => openLightbox(img.src));
      card.appendChild(img);
    }

    const bullets = [...(rel.added || []), ...(rel.fixed || []), ...(rel.changed || [])].slice(0, 3);
    if (bullets.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'rel-list';
      bullets.forEach((txt) => {
        const li = document.createElement('li');
        li.textContent = txt;
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }

    const link = document.createElement('a');
    link.className = 'rel-link';
    link.href = `https://github.com/${REPO_SLUG}/releases/tag/v${rel.version}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'عرض تفاصيل الإصدار على GitHub ←';
    card.appendChild(link);

    grid.appendChild(card);
  });
}

function updateDownloadLinks(version) {
  const cleanVer = String(version || '').replace(/^v/i, '');
  if (!cleanVer) return;
  const zipUrl = `https://github.com/${REPO_SLUG}/archive/refs/tags/v${cleanVer}.zip`;
  ['navDownloadBtn', 'heroDownloadBtn', 'footerDownloadBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = zipUrl;
  });
  const navBadge = document.getElementById('navVersionBadge');
  if (navBadge) navBadge.textContent = `v${cleanVer}`;
  const mockBadge = document.getElementById('mockVersionPill');
  if (mockBadge) mockBadge.textContent = `v${cleanVer}`;
  const heroLbl = document.getElementById('heroReleaseLabel');
  if (heroLbl) heroLbl.textContent = `الإصدار v${cleanVer} متاح الآن • سجل تحديثات مصوّر تلقائي`;
}

renderReleases(FALLBACK_RELEASES);

fetch(`https://raw.githubusercontent.com/${REPO_SLUG}/main/changelog.json?t=${Date.now()}`, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    if (data && Array.isArray(data.releases) && data.releases.length > 0) {
      updateDownloadLinks(data.releases[0].version);
      renderReleases(data.releases);
    }
  })
  .catch(() => {});

// ---------------------------------------------------------------------------
// 6. Copy Git Clone Command & Image Lightbox
// ---------------------------------------------------------------------------

const copyBtn = document.getElementById('copyCloneBtn');
if (copyBtn) {
  copyBtn.addEventListener('click', async () => {
    const cmd = document.getElementById('cloneCmdText').textContent.trim();
    try {
      await navigator.clipboard.writeText(cmd);
      copyBtn.textContent = 'تم النسخ ✓';
      setTimeout(() => { copyBtn.textContent = 'نسخ'; }, 1600);
    } catch (_) {}
  });
}

const lightbox = document.getElementById('siteLightbox');
const lightboxImg = document.getElementById('siteLightboxImg');
const lightboxClose = document.getElementById('siteLightboxClose');

function openLightbox(src) {
  if (!lightbox || !lightboxImg) return;
  lightboxImg.src = src;
  lightbox.classList.remove('hidden');
}

function closeLightbox() {
  if (!lightbox) return;
  lightbox.classList.add('hidden');
  lightboxImg.removeAttribute('src');
}

document.querySelectorAll('.step-card img').forEach((img) => {
  img.addEventListener('click', () => openLightbox(img.src));
});

if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
if (lightbox) {
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeLightbox();
});
