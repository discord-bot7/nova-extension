'use strict';

const REPO_SLUG = 'discord-bot7/nova-extension';

// Dark / Light toggle (Matches Rafiq palette)
const themeBtn = document.getElementById('themeToggle');
try {
  if (localStorage.getItem('rafiq_site_theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
} catch (_) {}
if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    const dark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('rafiq_site_theme', dark ? 'dark' : 'light'); } catch (_) {}
  });
}

// Interactive Features Showcase (ONLY our project's real features!)
const FEATURES = [
  {
    icon: '💬',
    title: 'محادثات مستمرة عبر كل المواقع',
    desc: 'تبقى محادثتك نشطة حتى لو بدّلت التبويب أو الموقع، مع قائمة جانبية للبحث والتثبيت.',
    ask: 'لخّص الصفحة الحالية وكمّل على نفس سياقنا السابق.',
    replyTitle: '✦ رفيق • بث مباشر (0.9 ث)',
    replyBody: 'أهلاً بك! تابعت معك من آخر موقع:\n• الفكرة الرئيسية في 3 نقاط سريعة.\n• فواصل تلقائية توضّح تغيّر الموقع.'
  },
  {
    icon: '⚡',
    title: 'بثّ مباشر + تبديل تلقائي للموديل',
    desc: 'الرد يظهر كلمة بكلمة عبر SSE مع فحص تلقائي لأفضل 10 موديلات شغّالة بباقتك وتجاوز فوري لـ 429.',
    ask: 'اشرح هذا الموضوع بشكل سريع ومباشر.',
    replyTitle: '✦ رفيق • Gemini 2.5 Flash',
    replyBody: 'الرد يتدفّق أمامك لحظياً بدون انتظار، وإذا زاد الضغط على الموديل ينتقل رفيق تلقائياً لموديل شغّال آخر في باقتك.'
  },
  {
    icon: '✂️',
    title: 'قصّ الشاشة والرؤية البصرية (5 صور)',
    desc: 'حدد مربعاً بالماوس حول معادلة أو جدول فقط، أو الصق الصور بـ Cmd+V مع تكبير Lightbox.',
    ask: 'حلّل الجدول والمعادلة في الجزء الذي قصصته.',
    replyTitle: '✦ رفيق • رؤية بصرية RTL',
    replyBody: 'قرأت الجدول من اليمين إلى اليسار ودقّقت الأرقام الهندية والإشارات، والنتيجة النهائية مرتبة بالخطوات.'
  },
  {
    icon: '🖱️',
    title: 'تحكم تلقائي بالصفحات وتعبئة النماذج',
    desc: 'مسح ذكي للعناصر، تعبئة النماذج ببياناتك المحلية، وبوابة أمان قبل النقر على أي زر حساس.',
    ask: 'عبّئ هذا النموذج ببياناتي ولا ترسله قبل موافقتي.',
    replyTitle: '✦ رفيق • بوابة الأمان',
    replyBody: '✓ تمت تعبئة الاسم والبريد.\n⚠️ توقفت قبل النقر على زر «إرسال» بانتظار موافقتك الصريحة.'
  },
  {
    icon: '🪟',
    title: 'السؤال السريع العائم (Quick Ask)',
    desc: 'ظلّل أي نص ليظهر شعار رفيق العائم وتفتح نافذة أنيقة معزولة داخل Shadow DOM.',
    ask: 'ترجم هذا النص المحدد وصُغ رداً احترافياً.',
    replyTitle: '✦ رفيق • سؤال سريع',
    replyBody: 'ترجمة طبيعية ودقيقة جاهزة للنسخ بضغطة زر دون مغادرة الصفحة أو فتح اللوحة الجانبية.'
  }
];

function renderFeatureShowcase() {
  const choices = document.getElementById('choices');
  const example = document.getElementById('example');
  if (!choices || !example) return;

  const show = (idx) => {
    const f = FEATURES[idx];
    choices.querySelectorAll('.choice').forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === idx));
    });
    example.textContent = '';

    const ask = document.createElement('div');
    ask.className = 'ask';
    ask.textContent = f.ask;

    const reply = document.createElement('div');
    reply.className = 'reply';
    const strong = document.createElement('strong');
    strong.textContent = f.replyTitle;
    const p = document.createElement('p');
    p.textContent = f.replyBody;
    reply.appendChild(strong);
    reply.appendChild(p);

    const foot = document.createElement('div');
    foot.className = 'mock-bottom';
    const lbl = document.createElement('span');
    lbl.textContent = '📸  ✂️  🎙️  •  دردشة فقط / تحكم بالصفحة';
    foot.appendChild(lbl);

    example.appendChild(ask);
    example.appendChild(reply);
    example.appendChild(foot);
  };

  FEATURES.forEach((f, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice';
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');

    const icon = document.createElement('b');
    icon.textContent = f.icon;

    const title = document.createElement('strong');
    title.textContent = f.title;

    const p = document.createElement('p');
    p.textContent = f.desc;

    btn.appendChild(icon);
    btn.appendChild(title);
    btn.appendChild(p);
    btn.addEventListener('click', () => show(idx));
    choices.appendChild(btn);
  });

  show(0);
}

renderFeatureShowcase();

// Real Web Audio Chime preview
let audioCtx = null;
const chimeBtn = document.getElementById('playDemoChimeBtn');
if (chimeBtn) {
  chimeBtn.addEventListener('click', () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const note = (freq, off, dur, peak) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      const t = audioCtx.currentTime + off;
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    };
    note(659.25, 0, 0.24, 0.07);
    note(987.77, 0.095, 0.34, 0.065);
  });
}

// Copy chrome://extensions
const copyBtn = document.getElementById('copy');
if (copyBtn) {
  copyBtn.addEventListener('click', async () => {
    const status = document.getElementById('copyStatus');
    try {
      await navigator.clipboard.writeText('chrome://extensions');
      if (status) status.textContent = 'تم نسخ الرابط ✓';
      setTimeout(() => { if (status) status.textContent = ''; }, 1800);
    } catch (_) {}
  });
}

// Lightbox dialog
const viewer = document.getElementById('viewer');
const viewerImg = document.getElementById('viewerImg');
const closeViewer = document.getElementById('closeViewer');
function openViewer(src) {
  if (!viewer || !viewerImg) return;
  viewerImg.src = src;
  viewer.showModal();
}
document.querySelectorAll('.guideimg').forEach((btn) => {
  btn.addEventListener('click', () => openViewer(btn.dataset.img));
});
if (closeViewer) closeViewer.addEventListener('click', () => viewer.close());
if (viewer) viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });

// Releases timeline (live from our changelog.json with clean fallback)
const FALLBACK_RELEASES = [
  {
    version: '3.0.0',
    date: '2027-01-02',
    title: 'تحويل التصميم الكامل إلى هوية «رفيق» البصرية',
    image: 'images/updates/v3.0.0-rafiq-design.svg',
    added: ['هوية وأيقونة «رفيق» الزمردية الجديدة مع وضع داكن متكامل.', 'الحفاظ 100% على جميع المزايا والوظائف البرمجية الحالية.']
  },
  {
    version: '2.5.0',
    date: '2027-01-01',
    title: 'سجل التحديثات المصوّر التلقائي',
    image: 'images/updates/v2.5.0-changelog.svg',
    added: ['نافذة «ما الجديد» التلقائية مع صور توضيحية لكل إصدار.']
  },
  {
    version: '2.4.3',
    date: '2027-01-01',
    title: 'إصلاح التفاف فقاعات رسائل المستخدم',
    image: 'images/updates/v2.4.3-bubbles.svg',
    fixed: ['إصلاح ضغط الكلمات القصيرة داخل فقاعات الرسائل.']
  },
  {
    version: '2.4.2',
    date: '2027-01-01',
    title: 'حماية الحذف، قفل المثبّتة، ونغمة الإتمام',
    image: 'images/updates/v2.4.2-safety-sound.svg',
    added: ['تأكيد قبل الحذف وقفل 🔒 للمحادثات المثبّتة ونغمة هادئة عند الإتمام.']
  }
];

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
    head.appendChild(ver); head.appendChild(dt);

    const h3 = document.createElement('h3');
    h3.textContent = rel.title || `تحديث v${rel.version}`;
    card.appendChild(head); card.appendChild(h3);

    if (rel.image) {
      const img = document.createElement('img');
      img.className = 'rel-img';
      img.src = rel.image.replace(/^docs\//, '');
      img.alt = rel.title || '';
      img.loading = 'lazy';
      img.addEventListener('click', () => openViewer(img.src));
      card.appendChild(img);
    }

    const bullets = [...(rel.added || []), ...(rel.fixed || []), ...(rel.changed || [])].slice(0, 3);
    if (bullets.length) {
      const ul = document.createElement('ul');
      ul.className = 'rel-list';
      bullets.forEach((t) => {
        const li = document.createElement('li');
        li.textContent = t;
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }

    const a = document.createElement('a');
    a.className = 'rel-link';
    a.href = `https://github.com/${REPO_SLUG}/releases/tag/v${rel.version}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'عرض تفاصيل الإصدار على GitHub ←';
    card.appendChild(a);
    grid.appendChild(card);
  });
}

function updateVersionLinks(ver) {
  const clean = String(ver || '').replace(/^v/i, '');
  if (!clean) return;
  const zip = `https://github.com/${REPO_SLUG}/archive/refs/tags/v${clean}.zip`;
  ['heroDownloadBtn', 'installDownloadBtn', 'footerDownloadBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = zip;
  });
  ['navVersionBadge', 'footerVersion'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = clean;
  });
  const zn = document.getElementById('installZipName');
  if (zn) zn.textContent = `Rafiq-v${clean}.zip`;
}

renderReleases(FALLBACK_RELEASES);
fetch(`https://raw.githubusercontent.com/${REPO_SLUG}/main/changelog.json?t=${Date.now()}`, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    if (data && Array.isArray(data.releases) && data.releases.length) {
      updateVersionLinks(data.releases[0].version);
      renderReleases(data.releases);
    }
  })
  .catch(() => {});
