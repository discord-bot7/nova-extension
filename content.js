/**
 * Nova — Content Script
 * 1. Page content extraction & visible interactive element scanning (with password masking)
 * 2. React / Vue / Angular compatible form manipulation + Zero-Knowledge Local Secure Fill
 * 3. Live Visual Highlights & Safety Gate pulsing indicator (isolated Shadow DOM overlay)
 * 4. Floating Nova Badge & Spotlight-style Quick Ask modal (isolated closed Shadow DOM, White Theme)
 *
 * Security: Zero innerHTML usage with untrusted content or model output.
 */

'use strict';

if (!window.__NOVA_CONTENT_INITIALIZED__) {
  window.__NOVA_CONTENT_INITIALIZED__ = true;

  // =========================================================================
  // Shared Safe DOM & SVG Helpers (Zero innerHTML)
  // =========================================================================

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvg(paths, size = 16, viewBox = '0 0 24 24', fill = 'none') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('fill', fill);
    svg.setAttribute('aria-hidden', 'true');
    for (const def of paths) {
      const el = document.createElementNS(SVG_NS, def.tag || 'path');
      for (const [k, v] of Object.entries(def)) {
        if (k === 'tag') continue;
        el.setAttribute(k, String(v));
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function createSparkleIcon(size = 18) {
    return createSvg(
      [
        {
          d: 'M12 2.5L14.3 9.7L21.5 12L14.3 14.3L12 21.5L9.7 14.3L2.5 12L9.7 9.7L12 2.5Z',
          fill: 'currentColor'
        },
        {
          d: 'M18.8 3.2L19.5 5.2L21.5 5.9L19.5 6.6L18.8 8.6L18.1 6.6L16.1 5.9L18.1 5.2L18.8 3.2Z',
          fill: 'currentColor',
          opacity: '0.85'
        }
      ],
      size,
      '0 0 24 24',
      'none'
    );
  }

  function createCloseIcon(size = 16) {
    return createSvg(
      [
        { d: 'M18 6L6 18', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' },
        { d: 'M6 6L18 18', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }
      ],
      size
    );
  }

  function createSendIcon(size = 15) {
    return createSvg(
      [
        {
          d: 'M22 2L11 13M22 2L15 22L11 13L2 9L22 2Z',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }
      ],
      size
    );
  }

  function createCopyIcon(size = 14) {
    return createSvg(
      [
        { tag: 'rect', x: '9', y: '9', width: '13', height: '13', rx: '2', stroke: 'currentColor', 'stroke-width': '2' },
        {
          d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round'
        }
      ],
      size
    );
  }

  function createCheckIcon(size = 14) {
    return createSvg(
      [
        {
          d: 'M20 6L9 17L4 12',
          stroke: 'currentColor',
          'stroke-width': '2.3',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }
      ],
      size
    );
  }

  /**
   * Safe Markdown-to-DOM renderer (Zero innerHTML — XSS proof)
   */
  function appendInlineFormatted(container, text) {
    const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
    let lastIndex = 0;
    let match;
    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const token = match[0];
      if (token.startsWith('`') && token.endsWith('`')) {
        const code = document.createElement('code');
        code.className = 'qa-inline-code';
        code.textContent = token.slice(1, -1);
        container.appendChild(code);
      } else if (token.startsWith('**') && token.endsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        container.appendChild(strong);
      }
      lastIndex = tokenRegex.lastIndex;
    }
    if (lastIndex < text.length) {
      container.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function renderSafeMarkdown(container, markdownText) {
    container.textContent = '';
    const lines = String(markdownText || '').replace(/\r\n/g, '\n').split('\n');
    let i = 0;
    let inCode = false;
    let codeLines = [];

    const flushCode = () => {
      const pre = document.createElement('pre');
      pre.className = 'qa-code-block';
      const code = document.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.appendChild(code);
      container.appendChild(pre);
      codeLines = [];
    };

    while (i < lines.length) {
      const line = lines[i];
      if (line.trim().startsWith('```')) {
        if (!inCode) {
          inCode = true;
          codeLines = [];
        } else {
          inCode = false;
          flushCode();
        }
        i++;
        continue;
      }

      if (inCode) {
        codeLines.push(line);
        i++;
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      // Unordered list block
      if (/^\s*[-*•]\s+/.test(line)) {
        const ul = document.createElement('ul');
        ul.className = 'qa-list';
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          const li = document.createElement('li');
          appendInlineFormatted(li, lines[i].replace(/^\s*[-*•]\s+/, ''));
          ul.appendChild(li);
          i++;
        }
        container.appendChild(ul);
        continue;
      }

      // Ordered list block
      if (/^\s*\d+[.)]\s+/.test(line)) {
        const ol = document.createElement('ol');
        ol.className = 'qa-list';
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          const li = document.createElement('li');
          appendInlineFormatted(li, lines[i].replace(/^\s*\d+[.)]\s+/, ''));
          ol.appendChild(li);
          i++;
        }
        container.appendChild(ol);
        continue;
      }

      // Headings
      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const h = document.createElement('div');
        h.className = 'qa-heading';
        appendInlineFormatted(h, headingMatch[2]);
        container.appendChild(h);
        i++;
        continue;
      }

      const p = document.createElement('p');
      p.className = 'qa-paragraph';
      appendInlineFormatted(p, line);
      container.appendChild(p);
      i++;
    }

    if (inCode && codeLines.length > 0) {
      flushCode();
    }
  }

  // =========================================================================
  // 1. Page Content & Captcha / Cross-Origin Iframe Detection
  // =========================================================================

  function detectSecurityObstacles() {
    let hasCaptcha = false;
    let crossOriginIframes = 0;

    if (
      document.querySelector(
        '.g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey], #captcha, [id*="captcha" i], [class*="captcha" i]'
      )
    ) {
      hasCaptcha = true;
    }

    const iframes = document.querySelectorAll('iframe');
    for (const frame of iframes) {
      const src = (frame.getAttribute('src') || '').toLowerCase();
      if (
        src.includes('recaptcha') ||
        src.includes('hcaptcha') ||
        src.includes('turnstile') ||
        src.includes('challenges.cloudflare.com') ||
        src.includes('arkoselabs')
      ) {
        hasCaptcha = true;
      }
      try {
        // Accessing contentDocument throws SecurityError for cross-origin iframes
        const doc = frame.contentDocument;
        if (!doc) crossOriginIframes++;
      } catch (_) {
        crossOriginIframes++;
      }
    }

    return { hasCaptcha, crossOriginIframes };
  }

  // =========================================================================
  // Math-Aware DOM Serializer (Preserves Fractions, Exponents, Roots, LaTeX)
  // =========================================================================

  function tagLiveVisualFractions(rootEl, selection) {
    const tagged = [];
    if (!rootEl || rootEl.nodeType !== 1) return tagged;

    const candidates = rootEl.querySelectorAll('span, div, td, mjx-frac, .frac, .fraction, .mfrac');
    for (const el of candidates) {
      // Fast pre-filter BEFORE any getComputedStyle / getBoundingClientRect to avoid layout thrashing!
      const rawChildCount = el.children.length;
      if (rawChildCount < 2 || rawChildCount > 3) continue;
      const quickLen = (el.textContent || '').trim().length;
      if (quickLen === 0 || quickLen > 55) continue;
      if (selection && !selection.containsNode(el, true)) continue;
      if (el.closest('nova-ui-host, math, .katex, mjx-container')) continue;

      const visibleChildren = Array.from(el.children).filter((c) => {
        const s = window.getComputedStyle(c);
        return s.display !== 'none' && s.visibility !== 'hidden';
      });

      let numEl = null;
      let denEl = null;
      let hasMiddleBar = false;

      if (visibleChildren.length === 2) {
        numEl = visibleChildren[0];
        denEl = visibleChildren[1];
      } else if (visibleChildren.length === 3) {
        // Common pattern: [numerator, thin empty horizontal line element, denominator]
        const midText = (visibleChildren[1].textContent || '').trim();
        const midRect = visibleChildren[1].getBoundingClientRect();
        if (!midText && midRect.height <= 6 && midRect.width >= 6) {
          numEl = visibleChildren[0];
          denEl = visibleChildren[2];
          hasMiddleBar = true;
        }
      }

      if (!numEl || !denEl) continue;

      const cls = String(el.className || '');
      const hasFracClass = /\b(m?frac|fraction)\b/i.test(cls);

      const r1 = numEl.getBoundingClientRect();
      const r2 = denEl.getBoundingClientRect();
      if (r1.width < 4 || r2.width < 4 || r1.height < 4 || r2.height < 4) continue;

      // Visually stacked vertically (numerator above denominator) with overlapping horizontal center
      const stackedVertically = r1.bottom <= r2.top + 8;
      const horizAligned = Math.abs((r1.left + r1.right) / 2 - (r2.left + r2.right) / 2) <= Math.max(r1.width, r2.width) * 0.8;
      if (!stackedVertically || !horizAligned) continue;

      const s1 = window.getComputedStyle(numEl);
      const s2 = window.getComputedStyle(denEl);
      const hasDividerLine =
        hasMiddleBar ||
        parseFloat(s1.borderBottomWidth) >= 0.8 ||
        parseFloat(s2.borderTopWidth) >= 0.8 ||
        (s1.textDecorationLine && s1.textDecorationLine.includes('underline'));

      // Avoid tagging whole page paragraphs — visual fractions are compact inline math boxes
      const textLen = ((numEl.textContent || '') + (denEl.textContent || '')).trim().length;
      if ((hasFracClass || hasDividerLine) && textLen > 0 && textLen <= 55) {
        el.setAttribute('data-nova-vfrac', '1');
        tagged.push(el);
      }
    }
    return tagged;
  }

  function serializeMathNode(node) {
    if (!node) return '';
    if (node.nodeType === 3) {
      return node.nodeValue || '';
    }
    if (node.nodeType !== 1) return '';

    const tag = node.tagName.toLowerCase();
    if (node.classList?.contains('am-math') && node.getAttribute('data-tex')) {
      return ` ${node.getAttribute('data-tex').trim()} `;
    }
    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'noscript' ||
      tag === 'template' ||
      tag === 'nova-ui-host' ||
      tag === 'annotation'
    ) {
      return '';
    }

    // 1. KaTeX wrapper: extract exact lossless LaTeX source when available
    if (node.classList && node.classList.contains('katex')) {
      const texAnn = node.querySelector('annotation[encoding="application/x-tex"]');
      if (texAnn && texAnn.textContent && texAnn.textContent.trim()) {
        return ` ${texAnn.textContent.trim()} `;
      }
      const mml = node.querySelector('math');
      if (mml) return ` ${serializeMathNode(mml).trim()} `;
    }

    // 2. MathJax v2/v3 container: prefer assistive MathML over duplicated visual glyphs
    if (tag === 'mjx-container' || (node.classList && node.classList.contains('MathJax'))) {
      const mml = node.querySelector('mjx-assistive-mml math, math');
      if (mml) return ` ${serializeMathNode(mml).trim()} `;
    }

    // 3. Native MathML & MathJax CHTML mathematical structures
    if (tag === 'math') {
      const texAnn = node.querySelector('annotation[encoding="application/x-tex"]');
      if (texAnn && texAnn.textContent && texAnn.textContent.trim()) {
        return ` ${texAnn.textContent.trim()} `;
      }
      return Array.from(node.childNodes).map(serializeMathNode).join('');
    }

    if (tag === 'mfrac') {
      const kids = Array.from(node.children);
      if (kids.length >= 2) {
        const num = serializeMathNode(kids[0]).replace(/\s+/g, ' ').trim();
        const den = serializeMathNode(kids[1]).replace(/\s+/g, ' ').trim();
        return ` (${num}) / (${den}) `;
      }
    }

    if (tag === 'mjx-frac') {
      const numEl = node.querySelector('mjx-num');
      const denEl = node.querySelector('mjx-den');
      if (numEl && denEl) {
        const num = serializeMathNode(numEl).replace(/\s+/g, ' ').trim();
        const den = serializeMathNode(denEl).replace(/\s+/g, ' ').trim();
        return ` (${num}) / (${den}) `;
      }
    }

    if (tag === 'msup') {
      const kids = Array.from(node.children);
      if (kids.length >= 2) {
        const base = serializeMathNode(kids[0]).trim();
        const exp = serializeMathNode(kids[1]).trim();
        return `(${base})^(${exp})`;
      }
    }

    if (tag === 'msub') {
      const kids = Array.from(node.children);
      if (kids.length >= 2) {
        const base = serializeMathNode(kids[0]).trim();
        const sub = serializeMathNode(kids[1]).trim();
        return `${base}_${sub}`;
      }
    }

    if (tag === 'msubsup') {
      const kids = Array.from(node.children);
      if (kids.length >= 3) {
        const base = serializeMathNode(kids[0]).trim();
        const sub = serializeMathNode(kids[1]).trim();
        const sup = serializeMathNode(kids[2]).trim();
        return `(${base}_${sub})^(${sup})`;
      }
    }

    if (tag === 'msqrt' || tag === 'mjx-sqrt') {
      const inner = Array.from(node.childNodes).map(serializeMathNode).join('').replace(/\s+/g, ' ').trim();
      return ` √(${inner}) `;
    }

    if (tag === 'mroot') {
      const kids = Array.from(node.children);
      if (kids.length >= 2) {
        const rad = serializeMathNode(kids[0]).trim();
        const idx = serializeMathNode(kids[1]).trim();
        return ` جذر[${idx}](${rad}) `;
      }
    }

    // 4. Tagged CSS visual fraction (2 stacked children OR [num, bar, den])
    if (node.getAttribute('data-nova-vfrac') === '1') {
      const nonEmptyKids = Array.from(node.children).filter((c) => serializeMathNode(c).trim().length > 0);
      if (nonEmptyKids.length >= 2) {
        const num = serializeMathNode(nonEmptyKids[0]).replace(/\s+/g, ' ').trim();
        const den = serializeMathNode(nonEmptyKids[nonEmptyKids.length - 1]).replace(/\s+/g, ' ').trim();
        return ` (${num}) / (${den}) `;
      }
    }

    // 5. HTML <sup> / <sub> exponents & subscripts
    if (tag === 'sup') {
      const inner = Array.from(node.childNodes).map(serializeMathNode).join('').trim();
      if (inner && inner.length <= 14) return `^(${inner})`;
    }
    if (tag === 'sub') {
      const inner = Array.from(node.childNodes).map(serializeMathNode).join('').trim();
      if (inner && inner.length <= 10) return `_${inner}`;
    }

    // 6. Math equation images with alt / data-latex
    if (tag === 'img') {
      const mathMeta = (
        node.getAttribute('data-latex') ||
        node.getAttribute('data-tex') ||
        node.getAttribute('alt') ||
        ''
      ).trim();
      if (mathMeta) return ` ${mathMeta} `;
      return '';
    }

    if (tag === 'br') return '\n';

    const innerText = Array.from(node.childNodes).map(serializeMathNode).join('');
    const blockTags = new Set(['p', 'div', 'li', 'tr', 'section', 'article', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
    return blockTags.has(tag) ? `\n${innerText}\n` : innerText;
  }

  function extractMathAwareSelection(sel) {
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return '';
    const plainText = sel.toString().trim();
    if (plainText.length <= 2) return plainText;

    try {
      const range = sel.getRangeAt(0);
      const ancestor = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;

      if (!ancestor) return plainText;

      // Temporarily mark any live CSS visual fractions intersecting the selection
      const tagged = tagLiveVisualFractions(ancestor, sel);
      let fragment;
      try {
        fragment = range.cloneContents();
      } finally {
        for (const el of tagged) el.removeAttribute('data-nova-vfrac');
      }

      const hasMathMarkup =
        tagged.length > 0 ||
        Boolean(
          fragment.querySelector(
            'math, mfrac, msup, msub, msqrt, mroot, .katex, mjx-container, mjx-frac, mjx-sqrt, sup, sub, img[data-latex], img[data-tex], img[alt]'
          )
        );

      // If no math structures exist in the selection, keep standard browser selection verbatim
      if (!hasMathMarkup) return plainText;

      const wrap = document.createElement('div');
      wrap.appendChild(fragment);
      const formatted = serializeMathNode(wrap)
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      return formatted.length > 2 ? formatted : plainText;
    } catch (_) {
      return plainText;
    }
  }

  function extractPageContent() {
    const obstacles = detectSecurityObstacles();
    const root = document.querySelector('main, article, [role="main"]') || document.body;
    const cleanClone = (source) => {
      if (!source) return null;
      const clone = source.cloneNode(true);
      const originals = [source, ...source.querySelectorAll('*')];
      const copies = [clone, ...clone.querySelectorAll('*')];
      for (let i = originals.length - 1; i >= 1; i--) {
        const original = originals[i];
        const copy = copies[i];
        if (!copy || !original) continue;
        const tag = original.tagName.toLowerCase();
        const style = window.getComputedStyle(original);
        if (['script', 'style', 'noscript', 'template', 'iframe', 'canvas', 'audio', 'video',
          'nova-ui-host', 'input', 'textarea', 'select', 'option'].includes(tag) ||
          original.hasAttribute('contenteditable') || original.hasAttribute('hidden') ||
          original.getAttribute('aria-hidden') === 'true' || style.display === 'none' ||
          style.visibility === 'hidden' || parseFloat(style.opacity) === 0) copy.remove();
      }
      return clone;
    };
    let clone = cleanClone(root);
    let rawText = clone ? serializeMathNode(clone).trim() : '';
    if (rawText.length < 180 && root !== document.body) {
      clone = cleanClone(document.body);
      rawText = clone ? serializeMathNode(clone).trim() : '';
    }
    const visible = el => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return !el.closest('nova-ui-host, [hidden], [aria-hidden="true"]') &&
        style.display !== 'none' && style.visibility !== 'hidden' &&
        parseFloat(style.opacity) !== 0 && rect.width > 1 && rect.height > 1;
    };
    let cellBudget = 240;
    const tables = Array.from(root.querySelectorAll('table, [role="table"], [role="grid"]'))
      .filter(visible).slice(0, 8).map(table => {
        const rows = Array.from(table.querySelectorAll('tr, [role="row"]'))
          .filter(row => row.closest('table, [role="table"], [role="grid"]') === table && visible(row))
          .slice(0, 30).map(row => Array.from(row.querySelectorAll('th, td, [role="cell"], [role="gridcell"], [role="columnheader"], [role="rowheader"]'))
            .filter(cell => cell.closest('tr, [role="row"]') === row && visible(cell)).slice(0, 12)
            .filter(() => cellBudget-- > 0).map(cell => ({
              text: serializeMathNode(cleanClone(cell)).replace(/\s+/g, ' ').trim().slice(0, 180),
              header: cell.tagName === 'TH' || /header$/.test(cell.getAttribute('role') || ''),
              colSpan: Math.min(12, Number(cell.colSpan) || 1), rowSpan: Math.min(30, Number(cell.rowSpan) || 1)
            })));
        return { caption: (table.querySelector('caption')?.textContent || table.getAttribute('aria-label') || '').trim().slice(0, 160), rows };
      });
    const figures = Array.from(root.querySelectorAll('img, svg, canvas, [role="img"]'))
      .filter(visible).slice(0, 20).map(el => ({
        type: el.tagName.toLowerCase(),
        description: (el.getAttribute('alt') || el.getAttribute('aria-label') ||
          el.querySelector('title, desc')?.textContent || '').trim().slice(0, 250)
      }));
    return {
      ok: true, title: String(document.title || '').slice(0, 140),
      url: location.origin, metaDescription: '',
      text: rawText.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim().slice(0, 6000),
      tables, tablesMayBeTruncated: cellBudget <= 0, figures, hasCaptcha: obstacles.hasCaptcha, crossOriginIframes: obstacles.crossOriginIframes
    };
  }

  // =========================================================================
  // 2. Interactive Element Scanner
  // =========================================================================

  function isAccessibleDocument(doc) {
    try {
      for (let depth = 0; doc && depth < 12; depth++) {
        if (doc === document) return true;
        const frame = doc.defaultView?.frameElement;
        if (!frame || !frame.isConnected || frame.contentDocument !== doc) return false;
        doc = frame.ownerDocument;
      }
    } catch (_) {}
    return false;
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest('nova-ui-host')) return false;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;

    const doc = el.ownerDocument;
    if (doc && doc !== document) {
      if (!isAccessibleDocument(doc)) return false;
      const frame = doc.defaultView?.frameElement;
      if (!frame || !isElementVisible(frame)) return false;
    }
    const style = (doc?.defaultView || window).getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      parseFloat(style.opacity) === 0
    ) {
      return false;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    return true;
  }

  function resolveElementLabel(el) {
    const choice = associatedChoice(el);
    if (choice && el.tagName !== 'LABEL') {
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) return text.slice(0, 120);
    }
    if (['BUTTON', 'A', 'LABEL'].includes(el.tagName)) {
      const ownText = (el.innerText || el.textContent || '').trim();
      if (ownText) return ownText.slice(0, 120);
    }
    // 1. aria-labelledby
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const texts = labelledBy
        .split(/\s+/)
        .map((id) => {
          const ref = el.getRootNode?.().getElementById?.(id) || document.getElementById(id);
          return ref ? (ref.innerText || ref.textContent || '').trim() : '';
        })
        .filter(Boolean);
      if (texts.length) return texts.join(' ').slice(0, 120);
    }

    // 2. aria-label
    const ariaLabel = (el.getAttribute('aria-label') || '').trim();
    if (ariaLabel) return ariaLabel.slice(0, 120);

    // 3. Explicit <label for="...">
    if (el.labels?.length) {
      const labelText = Array.from(el.labels, label => (label.innerText || label.textContent || '').trim()).filter(Boolean).join(' ');
      if (labelText) return labelText.slice(0, 120);
    }
    if (el.tagName === 'INPUT' && ['radio', 'checkbox'].includes(el.type)) {
      const next = el.nextElementSibling;
      const nextText = next && ['SPAN', 'STRONG', 'B', 'P'].includes(next.tagName)
        ? (next.innerText || next.textContent || '').trim() : '';
      if (nextText && nextText.length <= 120) return nextText;
      const parent = el.parentElement;
      if (parent && ['DIV', 'SPAN', 'LI'].includes(parent.tagName) &&
        parent.querySelectorAll('input[type="radio"], input[type="checkbox"]').length === 1 &&
        !parent.querySelector('button, select, textarea, a[href]')) {
        const text = (parent.innerText || parent.textContent || '').trim();
        if (text && text.length <= 120) return text;
      }
    }
    if (el.id) {
      try {
        const labelEl = (el.getRootNode?.() || document).querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (labelEl) {
          const txt = (labelEl.innerText || labelEl.textContent || '').trim();
          if (txt) return txt.slice(0, 120);
        }
      } catch (_) {}
    }

    // 4. Ancestor <label>
    const wrappingLabel = el.closest('label');
    if (wrappingLabel) {
      const clone = wrappingLabel.cloneNode(true);
      clone.querySelectorAll('input, select, textarea, [contenteditable]').forEach((n) => n.remove());
      const txt = (clone.innerText || clone.textContent || '').trim();
      if (txt) return txt.slice(0, 120);
    }

    // 5. placeholder or title
    const placeholder = (el.getAttribute('placeholder') || '').trim();
    if (placeholder) return placeholder.slice(0, 120);

    const title = (el.getAttribute('title') || '').trim();
    if (title) return title.slice(0, 120);

    if (['button', 'link', 'option', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'tab', 'radio', 'checkbox', 'switch'].includes(el.getAttribute('role')) ||
      isDragSource(el) || isDropTarget(el) || isCustomChoice(el) || discoveredSelectOptions.has(el) ||
      (isSelectTrigger(el) && !['INPUT', 'SELECT'].includes(el.tagName))) {
      const ownText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (ownText) return ownText.slice(0, 120);
    }

    // 6. Nearby preceding label/text inside same container
    const prev = el.previousElementSibling;
    if (prev && ['LABEL', 'SPAN', 'DIV', 'P'].includes(prev.tagName)) {
      const txt = (prev.innerText || prev.textContent || '').trim();
      if (txt && txt.length <= 80) return txt;
    }

    return '';
  }

  const agentElements = new Map();
  const visualAnchors = new Map();
  const preparedActions = new Map();
  let discoveredSelectOptions = new WeakSet();
  let selectOptionOwners = new WeakMap();
  let lastOpenedSelectTrigger = null;
  let selectOpenBaselines = new WeakMap();
  const knownSelectTriggers = new WeakSet();
  const hoverCandidateSelector = '[onmouseenter], [onmouseover], [onpointerenter], [data-hover], [aria-haspopup], .has-submenu, .menu-item, .nav-item, .dropdown';
  const visualQuestionKeys = new WeakMap();
  let visualQuestionSerial = 0;
  const backgroundFigureSelector = '[style*="background" i], [class*="diagram" i], [class*="figure" i], [class*="image" i], [class*="graph" i]';
  function backgroundFigureSource(el) {
    if (!el.matches(backgroundFigureSelector)) return '';
    const background = (el.ownerDocument.defaultView || window).getComputedStyle(el).backgroundImage || '';
    return /url\(|image-set\(/i.test(background) ? background : '';
  }
  const questionCardSelector = '.question-card, .q-card, .question, [data-question], [data-question-id], .quiz-item, .form-question, .question-item, .question-block, .question-container, .question-wrapper';
  let expandedQuestionScopes = new WeakMap();
  function canExpandQuestionScope(parent, base) {
    if (['BODY', 'HTML', 'MAIN'].includes(parent.tagName)) return false;
    const cards = Array.from(parent.querySelectorAll(questionCardSelector + ', fieldset, [role="radiogroup"]'));
    if (cards.some(card => card !== base && !card.contains(base) && !base.contains(card))) return false;
    const controls = Array.from(parent.querySelectorAll('input, select, textarea, [role="radio"], [role="checkbox"]'));
    if (controls.length > 30) return false;
    const radioNames = new Set(controls.filter(c => c.type === 'radio' && c.name).map(c => c.name));
    return radioNames.size <= 1;
  }
  function questionScope(el) {
    const explicit = el.closest(questionCardSelector) || el.closest('fieldset, [role="radiogroup"], [role="group"]');
    if (explicit) {
      if (expandedQuestionScopes.has(explicit)) return expandedQuestionScopes.get(explicit);
      let scope = explicit;
      const hasFigures = questionFigures(explicit).length > 0;
      if (!hasFigures || explicit.matches('fieldset, [role="radiogroup"], [role="group"]')) {
        for (let parent = explicit.parentElement, depth = 0; parent && depth < 4; parent = parent.parentElement, depth++) {
          if (!canExpandQuestionScope(parent, explicit)) break;
          if (questionFigures(parent).some(figure => !explicit.contains(figure))) { scope = parent; break; }
        }
      }
      expandedQuestionScopes.set(explicit, scope);
      return scope;
    }
    let scope = null;
    for (let parent = el.parentElement, depth = 0; parent && depth < 5 && !['BODY', 'HTML', 'MAIN', 'FORM'].includes(parent.tagName); parent = parent.parentElement, depth++) {
      if (!canExpandQuestionScope(parent, el)) break;
      if (parent.querySelectorAll('h1, h2, h3, h4, legend').length > 1) break;
      if (parent.querySelector('img, svg, canvas, [role="img"], ' + backgroundFigureSelector) && questionFigures(parent).length) scope = parent;
    }
    return scope;
  }
  function questionFigures(scope) {
    return Array.from(scope.querySelectorAll('img, svg, canvas, [role="img"], iframe, ' + backgroundFigureSelector)).filter(el => {
      if (el.closest('[aria-hidden="true"], [role="presentation"], [role="none"]')) return false;
      if (el.parentElement?.closest('svg, [role="img"]')) return false;
      const standard = el.matches('img, svg, canvas, [role="img"], iframe');
      if (!standard && (!backgroundFigureSource(el) || el.querySelector('img, svg, canvas, [role="img"]'))) return false;
      if (el.tagName.toLowerCase() === 'svg' && el.closest('button, a, [role="button"]') && el.getAttribute('role') !== 'img') return false;
      const pendingImage = el.tagName === 'IMG' && (!el.complete || !el.naturalWidth) &&
        Boolean(el.getAttribute('src') || el.getAttribute('data-src') || el.getAttribute('srcset'));
      if (!isElementVisible(el)) {
        const style = (el.ownerDocument.defaultView || window).getComputedStyle(el);
        return pendingImage && style.display !== 'none' && style.visibility !== 'hidden';
      }
      const r = el.getBoundingClientRect();
      const image = !standard || ['img', 'canvas', 'iframe'].includes(el.tagName.toLowerCase());
      return pendingImage || (r.width >= (image ? 24 : 64) && r.height >= (image ? 20 : 40));
    });
  }
  function questionVisualContext(el, cache) {
    const scope = questionScope(el);
    if (!scope) return null;
    if (cache?.has(scope)) return cache.get(scope)?.context || null;
    const figures = questionFigures(scope);
    if (!figures.length) { cache?.set(scope, null); return null; }
    const heading = scope.querySelector('.q-text, .q-prompt, legend, [data-question-title]');
    const signature = [heading?.textContent || '', ...figures.map(fig =>
      fig.currentSrc || fig.getAttribute('src') || backgroundFigureSource(fig) || (fig.tagName.toLowerCase() === 'svg' ? fig.outerHTML : fig.getAttribute('aria-label') || '') +
      ':' + fig.getBoundingClientRect().width + ':' + fig.getBoundingClientRect().height)].join('|').slice(0, 30000);
    let record = visualQuestionKeys.get(scope);
    if (!record || record.signature !== signature) {
      record = { key: 'visual_question_' + (++visualQuestionSerial), signature };
      visualQuestionKeys.set(scope, record);
    }
    const context = { key: record.key, figureCount: figures.length };
    cache?.set(scope, { context, figures });
    return context;
  }
  function visualOptionIndexes(el, cache) {
    const scope = questionScope(el);
    const figures = cache.get(scope)?.figures || [];
    const control = associatedChoice(el) || el;
    const holders = [el, el.closest('label, .answer-option, .answer-choice, [role="radio"], [role="checkbox"], button'),
      ...Array.from(control.labels || [])].filter(Boolean);
    return figures.flatMap((figure, index) => holders.some(holder => holder.contains(figure)) ? [index + 1] : []);
  }
  const selectPopupSelector = '[role="listbox"], [role="menu"], .select-options, .dropdown-menu, [data-select-options], .select2-results__options, .choices__list--dropdown, .dropdown-content, .select-menu, .options, .mq-cs-list';
  let selectOptionIds = new WeakMap();
  let selectOptionSerial = 0;
  const protectedElements = new WeakSet();
  let activeActionGuard = null;
  let virtualHoverTarget = null;
  function verifyActiveAction() {
    if (activeActionGuard && !activeActionGuard()) throw new Error("تغير العنصر أو الصفحة.");
  }

  function associatedChoice(el) {
    const control = el.tagName === 'LABEL' ? el.control : null;
    if (control && control.tagName === 'INPUT' && ['radio', 'checkbox'].includes(control.type)) return control;
    const namedChoice = el.matches?.('.answer-option, .answer-choice, .choice, .option, .radio-option, .radio, [data-option], [role="radio"], [role="checkbox"]');
    const simpleWrapper = ['DIV', 'SPAN', 'LI'].includes(el.tagName) &&
      (el.innerText || el.textContent || '').trim().length > 0 &&
      (el.innerText || el.textContent || '').trim().length <= 160;
    if (namedChoice || simpleWrapper) {
      const inputs = el.querySelectorAll('input[type="radio"], input[type="checkbox"]');
      if (inputs.length === 1 && !isElementVisible(inputs[0]) &&
        !el.querySelector('button, select, textarea, a[href], input:not([type="radio"]):not([type="checkbox"])')) return inputs[0];
    }
    return null;
  }

  function choiceProxy(input) {
    if (!['radio', 'checkbox'].includes(input.type)) return null;
    for (const label of Array.from(input.labels || [])) {
      if (isElementVisible(label)) return label;
    }
    for (let parent = input.parentElement, depth = 0; parent && depth < 4; parent = parent.parentElement, depth++) {
      if (parent.tagName === 'LABEL' && parent.control === input && isElementVisible(parent)) return parent;
      if (associatedChoice(parent) === input && isElementVisible(parent)) return parent;
    }
    return null;
  }

  function isDragSource(el) {
    return el.getAttribute('draggable') === 'true';
  }

  function isSelectTrigger(el) {
    const found = knownSelectTriggers.has(el) || el.tagName === 'SELECT' || el.getAttribute('role') === 'combobox' ||
      ['listbox', 'menu'].includes(el.getAttribute('aria-haspopup')) ||
      (el.tagName === 'BUTTON' && /^(اختر|اختيار|choose|select)(\s|[.…]|$)/i.test((el.innerText || el.textContent || '').trim()) &&
        Boolean(el.closest('tr, [role="row"], fieldset, .match-row, .matching-row, .match-item, [class*="question" i]'))) ||
      Boolean(el.matches?.('.select-trigger, .dropdown-toggle, [data-select-trigger], .select2-selection, .choices__inner'));
    if (found) knownSelectTriggers.add(el);
    return found;
  }

  function selectContext(el) {
    const row = el.closest('tr, [role="row"], .match-row, .matching-row, .match-item');
    if (!row) return '';
    const copy = row.cloneNode(true);
    copy.querySelectorAll('select, input, button, textarea, script, style, [hidden], [aria-hidden="true"], [role="combobox"], .select-trigger, .dropdown-toggle, .select2-selection, .choices__inner, [data-select-trigger]').forEach(n => n.remove());
    return serializeMathNode(copy).replace(/\s+/g, ' ').trim().slice(0, 200);
  }

  function selectOptionText(node) {
    return serializeMathNode(node).replace(/\s+/g, ' ').trim().replace(/[✓✔]$/, '').trim();
  }

  function figureViewportCrop(element) {
    const r = element.getBoundingClientRect();
    let x = r.left, y = r.top, width = r.width, height = r.height, clipped = false;
    let doc = element.ownerDocument;
    try {
      while (doc !== document) {
        const frame = doc.defaultView?.frameElement;
        if (!frame) return null;
        const box = frame.getBoundingClientRect();
        const sx = box.width / (frame.offsetWidth || box.width), sy = box.height / (frame.offsetHeight || box.height);
        const left = box.left + frame.clientLeft * sx, top = box.top + frame.clientTop * sy;
        x = left + x * sx; y = top + y * sy; width *= sx; height *= sy;
        const right = Math.min(x + width, left + frame.clientWidth * sx);
        const bottom = Math.min(y + height, top + frame.clientHeight * sy);
        const nextX = Math.max(x, left), nextY = Math.max(y, top);
        clipped = clipped || nextX > x || nextY > y || right < x + width || bottom < y + height;
        x = nextX; y = nextY; width = Math.max(0, right - x); height = Math.max(0, bottom - y);
        doc = frame.ownerDocument;
      }
    } catch (_) { return null; }
    return { x, y, width, height, clipped, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight };
  }

  function readQuestionFigure(id, index) {
    const target = findAgentElement(id);
    const scope = target && questionScope(target);
    const figure = scope && questionFigures(scope)[index];
    if (!figure || !['IMG', 'CANVAS'].includes(figure.tagName)) return { ok: false };
    try {
      const width = figure.tagName === 'IMG' ? figure.naturalWidth : figure.width;
      const height = figure.tagName === 'IMG' ? figure.naturalHeight : figure.height;
      if (!width || !height) return { ok: false };
      const scale = Math.min(1, 2048 / Math.max(width, height));
      const canvas = figure.ownerDocument.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext('2d').drawImage(figure, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/png');
      return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data) && data.length <= 16000000
        ? { ok: true, data } : { ok: false };
    } catch (_) { return { ok: false }; }
  }

  function positionVisualContext(id, figureIndex = -1, scopedOnly = false) {
    const target = findAgentElement(id);
    if (!target || !isElementVisible(target)) return { ok: false, error: 'أعد مسح السؤال أولاً.' };
    const scope = questionScope(target) || target.closest('tr, .match-row, .matching-row') ||
      target.parentElement?.parentElement || target;
    const doc = target.ownerDocument;
    const scoped = questionFigures(scope);
    const candidates = scopedOnly ? scoped : scoped.length ? scoped : Array.from(new Set([
      ...scope.querySelectorAll('img, svg, canvas, [role="img"], iframe'),
      ...doc.querySelectorAll('figure img, figure svg, figure canvas, img, svg, canvas, [role="img"], iframe')
    ])).filter(el => {
      if (!isElementVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 80 && r.height >= 45;
    });
    const targetRect = target.getBoundingClientRect();
    const distance = el => {
      const r = el.getBoundingClientRect();
      return (scope.contains(el) ? 0 : 10000) + Math.abs((r.top + r.bottom - targetRect.top - targetRect.bottom) / 2);
    };
    if (!scopedOnly) candidates.sort((a, b) => distance(a) - distance(b));
    const figures = scopedOnly ? candidates : candidates.slice(0, 2);
    const destination = figureIndex < 0 ? scope : figures[figureIndex];
    if (!destination) return { ok: false, error: 'لم يُعثر على شكل مرئي قريب.' };
    const positioned = figureIndex < 0 && scope.getBoundingClientRect().height > window.innerHeight * 0.8 ? target : destination;
    if (!scopedOnly || figureIndex >= 0) positioned.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const copy = scope.cloneNode(true);
    copy.querySelectorAll('input, textarea, select, script, style, [contenteditable], [hidden], [aria-hidden="true"]').forEach(n => n.remove());
    const heading = scope.querySelector('.q-text, .q-prompt, legend');
    const questionText = [heading ? selectOptionText(heading) : '', selectOptionText(copy)].filter(Boolean).join(' ');
    const crop = figureIndex >= 0 ? figureViewportCrop(destination) : null;
    const figureLabel = figureIndex >= 0 ? [
      destination.getAttribute('alt') || destination.getAttribute('aria-label') || '',
      destination.closest('label, .answer-option, .answer-choice, [role="radio"], [role="option"]')?.textContent || ''
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 180) : '';
    return { ok: true, figureCount: figures.length, totalFigures: candidates.length,
      questionText: questionText.slice(0, 4000), crop, figureLabel,
      imageReady: figureIndex < 0 || destination.tagName !== 'IMG' || (destination.complete && destination.naturalWidth > 0),
      scrollPosition: scopedOnly && figureIndex < 0 ? { x: window.scrollX, y: window.scrollY } : null };
  }

  function isDropTarget(el) {
    return el.hasAttribute('data-dropzone') || el.hasAttribute('data-drop-target') ||
      el.hasAttribute('ondrop') || el.hasAttribute('aria-dropeffect') ||
      Boolean(el.matches?.('.dropzone, .drop-zone'));
  }

  function isCustomChoice(el) {
    if (['INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'A', 'LABEL'].includes(el.tagName) || el.getAttribute('role')) return false;
    if (!el.matches?.('.answer-option, .answer-choice, .choice, [data-option], [tabindex="0"][onclick]')) return false;
    if (!el.closest('fieldset, [role="radiogroup"], [role="listbox"], .q-card, [class*="question" i]')) return false;
    return !el.querySelector('input, button, select, textarea, a[href], [role="button"], [role="radio"], [role="checkbox"]');
  }

  function interactiveCandidates(selector) {
    const roots = [document], found = new Set();
    let inspected = 0;
    for (let i = 0; i < roots.length && i < 100; i++) {
      const root = roots[i];
      for (const el of root.querySelectorAll(selector)) {
        if (el.tagName === 'INPUT' && ['radio', 'checkbox'].includes(el.type) && !isElementVisible(el)) {
          const proxy = choiceProxy(el);
          if (proxy) found.add(proxy);
          continue;
        }
        if (el.tagName === 'LABEL') {
          const control = associatedChoice(el);
          if (!control || isElementVisible(control)) continue;
        }
        if (isElementVisible(el)) found.add(el);
      }
      for (const el of root.querySelectorAll('*')) {
        if (++inspected > 12000) break;
        if (el.shadowRoot && !el.closest('nova-ui-host')) roots.push(el.shadowRoot);
        if (['IFRAME', 'FRAME'].includes(el.tagName) && isElementVisible(el)) {
          try {
            const doc = el.contentDocument;
            if (doc && isAccessibleDocument(doc)) roots.push(doc);
          } catch (_) {}
        }
      }
      if (inspected > 12000) break;
    }
    return Array.from(found);
  }

  function scanInteractiveElements(offset = 0) {
    // References stay in the isolated content-script world.
    agentElements.clear();
    expandedQuestionScopes = new WeakMap();
    preparedActions.clear();
    discoveredSelectOptions = new WeakSet();
    selectOptionOwners = new WeakMap();
    lastOpenedSelectTrigger = null;
    selectOpenBaselines = new WeakMap();
    selectOptionIds = new WeakMap();

    const selector = [
      'input:not([type="hidden"])',
      'textarea',
      'select',
      'button',
      'a[href]',
      '[role="button"]',
      '[role="link"]',
      '[role="combobox"]',
      '[role="checkbox"]',
      '[role="radio"]',
      '[role="switch"]',
      '[role="textbox"]',
      '[role="option"]',
      '[role="menuitem"]',
      '[role="menuitemradio"]',
      '[role="menuitemcheckbox"]',
      '[role="tab"]',
      '[aria-haspopup="listbox"]',
      '[aria-haspopup="menu"]',
      '.select-trigger, .dropdown-toggle, [data-select-trigger], .select2-selection, .choices__inner',
      'label',
      '[draggable="true"]',
      '[ondrop]',
      '[data-dropzone]',
      '[data-drop-target]',
      '[aria-dropeffect]',
      '.dropzone, .drop-zone',
      '.answer-option, .answer-choice, .choice, .option, .radio-option, .radio, [data-option], [tabindex="0"][onclick]',
      hoverCandidateSelector,
      '[contenteditable="true"]'
    ].join(', ');

    // Keep natural DOM order and tag up to 600 visible interactive elements so long forms are 100% addressable
    const candidates = interactiveCandidates(selector).slice(0, 600);

    let hasPasswordField = false;
    candidates.forEach((el, idx) => {
      agentElements.set(String(idx + 1), el);
      if (el.tagName === 'INPUT' && (el.getAttribute('type') || '').toLowerCase() === 'password') {
        hasPasswordField = true;
      }
    });

    const pageSize = 120;
    const start = Math.max(0, Math.min(Number(offset) || 0, candidates.length));
    const windowSlice = candidates.slice(start, start + pageSize);
    const elements = [];
    const groupCtxCache = new WeakMap();
    const visualCtxCache = new WeakMap();
    const radioScopes = new Map();
    const radioGroups = [];
    const radioGroupFor = el => {
      const input = associatedChoice(el) || el;
      const role = el.getAttribute('role');
      if (input.type !== 'radio' && role !== 'radio' && role !== 'menuitemradio') return null;
      const scope = input.form || input.getRootNode?.() || document;
      const name = input.name || el.closest('[role="radiogroup"], fieldset, .q-card, [class*="question" i]') || el.parentElement || el;
      if (!radioScopes.has(scope)) radioScopes.set(scope, new Map());
      const groups = radioScopes.get(scope);
      if (!groups.has(name)) {
        const group = { id: String(radioGroups.length + 1), options: 0, selected: 0 };
        groups.set(name, group);
        radioGroups.push(group);
      }
      return groups.get(name);
    };
    const groupByElement = new Map();
    for (const el of candidates) {
      const group = radioGroupFor(el);
      if (!group) continue;
      const input = associatedChoice(el) || el;
      const selected = typeof input.checked === 'boolean' ? input.checked : el.getAttribute('aria-checked') === 'true';
      group.options++;
      if (selected) group.selected++;
      groupByElement.set(el, group.id);
    }

    const extractGroupContext = (el) => {
      const container = el.closest('fieldset, [role="radiogroup"], [role="group"], .q-card, [class*="question" i]');
      if (!container) return '';
      if (groupCtxCache.has(container)) return groupCtxCache.get(container);

        const promptNode =
        container.querySelector('legend, .q-prompt, .q-text, [class*="prompt" i], [class*="title" i], h3, h4, p') ||
        container;

      const tagged = tagLiveVisualFractions(promptNode, null);
      let txt = '';
      try {
        const clone = promptNode.cloneNode(true);
        clone.querySelectorAll('input, select, textarea, button, [contenteditable], .options-grid, .feedback-box').forEach((n) => n.remove());
        txt = serializeMathNode(clone)
          .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 180);
      } finally {
        for (const t of tagged) t.removeAttribute('data-nova-vfrac');
      }

      groupCtxCache.set(container, txt);
      return txt;
    };

    windowSlice.forEach((el, winIdx) => {
      const id = String(start + winIdx + 1);

      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute('type') || '').toLowerCase();
      const role = (el.getAttribute('role') || '').toLowerCase();
      const label = resolveElementLabel(el);
      const text = ['button', 'a', 'label'].includes(tag) || ['option', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'tab', 'radio', 'checkbox', 'switch', 'button', 'link'].includes(role) || isDragSource(el) || isDropTarget(el) || isCustomChoice(el) || el.matches(hoverCandidateSelector)
        ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100) : '';
      // Existing field values are never sent to the model.
      const value = '';

      const entry = {
        id,
        tag,
        type: type || (role ? role : ''),
        label,
        text: tag === 'select' ? '' : text,
        value
      };

      if (el.name) entry.name = el.name;
      if (groupByElement.has(el)) entry.radioGroup = groupByElement.get(el);
      if (isDragSource(el)) entry.canDrag = true;
      if (isDropTarget(el)) entry.canDrop = true;
      if (validActionTarget(el, 'hover')) entry.canHover = true;
      if (isSelectTrigger(el)) entry.canInspectSelect = true;
      if (isSelectTrigger(el)) {
        const prompt = selectContext(el);
        if (prompt) entry.matchPrompt = prompt;
      }
      const visual = questionVisualContext(el, visualCtxCache);
      if (visual) {
        entry.visualContext = visual;
        const indexes = visualOptionIndexes(el, visualCtxCache);
        if (indexes.length) entry.visualOptionIndexes = indexes;
      }
      if (isCustomChoice(el)) {
        entry.type = 'custom-choice';
        if (!entry.label) entry.label = text;
      }
      if (el.required || el.getAttribute('aria-required') === 'true') entry.required = true;
      if (type === 'checkbox' || type === 'radio' || role === 'checkbox' || role === 'radio' || role === 'switch') {
        entry.checked = typeof el.checked === 'boolean' ? el.checked : el.getAttribute('aria-checked') === 'true';
      }
      const choice = associatedChoice(el);
      if (choice) {
        entry.type = choice.type;
        entry.checked = choice.checked;
      }
      if (el.hasAttribute('aria-selected')) entry.selected = el.getAttribute('aria-selected') === 'true';
      if (tag === 'select') {
        entry.optionCount = el.options.length;
        entry.selectedIndex = el.selectedIndex;
        entry.options = Array.from(el.options).slice(0, 12)
          .map((opt) => (opt.text || '').trim().slice(0, 120));
      }

      const groupCtx = extractGroupContext(el);
      if (groupCtx) entry.ctx = groupCtx;

      elements.push(entry);
    });

    const obstacles = detectSecurityObstacles();
    const nextOffset = start + pageSize < candidates.length ? start + pageSize : null;

    return {
      ok: true,
      url: location.origin,
      totalScanned: candidates.length,
      offset: start,
      returnedCount: elements.length,
      hasMore: nextOffset !== null,
      nextOffset,
      hasPasswordField,
      radioSummary: { groups: radioGroups.length, unanswered: radioGroups.filter(g => !g.selected).length,
        unansweredGroups: radioGroups.filter(g => !g.selected).slice(0, 120).map(g => g.id) },
      hasCaptcha: obstacles.hasCaptcha,
      crossOriginIframes: obstacles.crossOriginIframes,
      elements
    };
  }

  function findAgentElement(id) {
    const el = agentElements.get(String(id)) || visualAnchors.get(String(id));
    return el && el.isConnected && isAccessibleDocument(el.ownerDocument) ? el : null;
  }

  function scanQuestionVisuals(offset = 0) {
    expandedQuestionScopes = new WeakMap();
    visualAnchors.clear();
    const cache = new WeakMap(), groups = new Map();
    const controls = interactiveCandidates('input:not([type="hidden"]), textarea, select, button, [role="radio"], [role="checkbox"], [role="combobox"], .answer-option, .answer-choice, .mq-cs-btn').slice(0, 3000);
    for (const control of controls) {
      if (control.matches('button[type="submit"], input[type="submit"], input[type="password"]')) continue;
      if (control.tagName === 'BUTTON' && !control.matches('.mq-cs-btn, [role="radio"], [role="checkbox"], [role="combobox"]') &&
        !control.closest(questionCardSelector)) continue;
      const visual = questionVisualContext(control, cache);
      if (!visual || groups.has(visual.key)) continue;
      const scope = questionScope(control);
      const copy = scope.cloneNode(true);
      copy.querySelectorAll('input, select, textarea, script, style, [hidden], [aria-hidden="true"], [contenteditable]').forEach(n => n.remove());
      const id = 'visual_anchor_' + visual.key;
      visualAnchors.set(id, control);
      groups.set(visual.key, { id, key: visual.key, figureCount: visual.figureCount,
        questionText: selectOptionText(copy).slice(0, 1800) });
    }
    const all = [...groups.values()], start = Math.max(0, Math.floor(Number(offset) || 0)), size = 24;
    return { ok: true, groups: all.slice(start, start + size), total: all.length,
      nextOffset: start + size < all.length ? start + size : null };
  }

  function readSelectOptions(id, offset = 0, element = null) {
    const trigger = element || findAgentElement(id);
    if (!trigger || !isElementVisible(trigger) || !isSelectTrigger(trigger)) {
      return { ok: false, error: 'القائمة غير صالحة. أعد مسح الصفحة.' };
    }
    const start = Math.max(0, Math.floor(Number(offset) || 0));
    const describe = (text, index, disabled, selected, optionId) => ({
      text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180), index, disabled, selected, optionId
    });
    if (trigger.tagName !== 'SELECT' && trigger.getAttribute('aria-expanded') === 'false') {
      return { ok: true, native: false, options: [], total: 0, nextOffset: null, needsOpen: true, isOpen: false };
    }
    let options, total, truncated = false, observedOpen = false;
    if (trigger.tagName === 'SELECT') {
      total = trigger.options.length;
      options = Array.from(trigger.options).slice(start, start + 100).map((o, i) =>
        describe(o.text, start + i, o.disabled || Boolean(o.parentElement?.disabled), o.selected));
    } else {
      const doc = trigger.ownerDocument;
      const root = trigger.getRootNode();
      const linked = (trigger.getAttribute('aria-controls') || trigger.getAttribute('aria-owns') || '')
        .split(/\s+/).filter(Boolean).map(key => root.getElementById?.(key) || doc.getElementById(key)).filter(Boolean);
      let containers = linked.filter(isElementVisible);
      if (!containers.length) {
        const visible = Array.from(root.querySelectorAll(selectPopupSelector))
          .filter(isElementVisible);
        const baseline = selectOpenBaselines.get(trigger);
        const eligible = baseline ? visible.filter(node => !baseline.has(node)) : visible;
        if (eligible.length === 1 && (trigger.getAttribute('aria-expanded') === 'true' || lastOpenedSelectTrigger === trigger)) containers = eligible;
      }
      observedOpen = containers.length > 0;
      const allNodes = Array.from(new Set(containers.flatMap(container => {
        const primary = Array.from(container.querySelectorAll('[role="option"], [role="menuitem"], .select-option, .dropdown-item, [data-option], .select2-results__option, .choices__item--choice, .mq-cs-opt:not(.mq-cs-opt-clear)'));
        return primary.length ? primary : Array.from(container.querySelectorAll(':scope > li, :scope > button, :scope > .option, :scope > [data-value], :scope > div'));
      }))).filter(isElementVisible);
      truncated = allNodes.length > 500;
      const nodes = allNodes.slice(0, 500);
      total = nodes.length;
      options = nodes.slice(start, start + 100).map((node, i) => {
        if (!selectOptionIds.has(node)) {
          const key = 'select_option_' + (++selectOptionSerial);
          selectOptionIds.set(node, key);
          agentElements.set(key, node);
          discoveredSelectOptions.add(node);
        }
        selectOptionOwners.set(node, trigger);
        return describe(selectOptionText(node), start + i,
          Boolean(node.disabled || node.getAttribute('aria-disabled') === 'true'),
          node.getAttribute('aria-selected') === 'true' || node.getAttribute('aria-checked') === 'true',
          selectOptionIds.get(node));
      });
    }
    return { ok: true, native: trigger.tagName === 'SELECT', options, total, truncated,
      visualContext: questionVisualContext(trigger),
      isOpen: trigger.getAttribute('aria-expanded') === 'true' || observedOpen,
      nextOffset: start + 100 < total ? start + 100 : null,
      needsOpen: trigger.tagName !== 'SELECT' && total === 0 };
  }

  function actionSnapshot(el, kind) {
    const tag = el.tagName.toLowerCase();
    const type = String(el.type || '').toLowerCase();
    const control = associatedChoice(el) || el;
    const form = control.form;
    const question = el.closest('fieldset, [role="radiogroup"], .q-card, [class*="question" i]');
    const prompt = question?.querySelector('legend, .q-prompt, [class*="prompt" i], h3, h4, p');
    return JSON.stringify({
      url: location.href, documentUrl: el.ownerDocument?.URL || '', tag, type, kind, role: el.getAttribute('role'),
      label: resolveElementLabel(el), href: el.getAttribute('href'),
      optionMath: discoveredSelectOptions.has(el) ? selectOptionText(el) : '',
      text: kind === 'hover' || ['button', 'a', 'label'].includes(tag) || isDragSource(el) || isDropTarget(el) || isCustomChoice(el) || discoveredSelectOptions.has(el) ||
        ['option', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'tab', 'radio', 'checkbox', 'switch', 'button', 'link'].includes(el.getAttribute('role'))
        ? (el.innerText || el.textContent || '').slice(0, 120) : '',
      drag: isDragSource(el), drop: isDropTarget(el),
      choiceIdentity: control.tagName === 'INPUT' && ['radio', 'checkbox'].includes(control.type)
        ? [control.type, control.name, control.value, control.id] : null,
      expanded: kind === 'selectOwner' ? el.getAttribute('aria-expanded') : null,
      selectContext: ['openSelect', 'selectIndex', 'selectOwner'].includes(kind) ? selectContext(el) : '',
      question: (prompt?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      formAction: form ? form.action : '', formMethod: form ? form.method : '',
      options: tag === 'select' ? Array.from(el.options, o => [o.value, o.text, o.disabled, Boolean(o.parentElement?.disabled)]) : []
    });
  }

  function validActionTarget(el, kind) {
    if (!el || !el.isConnected || !isElementVisible(el) || el.readOnly) return false;
    const tag = el.tagName.toLowerCase();
    const type = String(el.type || '').toLowerCase();
    const role = el.getAttribute('role');
    if (kind === 'hover') return (validActionTarget(el, 'pointer') ||
      el.matches(hoverCandidateSelector)) &&
      !(tag === 'input' && ['password', 'submit', 'image', 'reset'].includes(type)) &&
      !(tag === 'button' && el.type === 'submit' && el.form);
    if (kind === 'pointer') return (validActionTarget(el, 'click') || validActionTarget(el, 'check') ||
      validActionTarget(el, 'openSelect')) &&
      !(tag === 'button' && el.type === 'submit' && el.form) &&
      !(tag === 'input' && ['submit', 'image', 'reset'].includes(type));
    if (kind === 'click' && discoveredSelectOptions.has(el) &&
      ((tag === 'button' && el.type === 'submit' && el.form) || (tag === 'a' && el.hasAttribute('href')))) return false;
    if (kind === 'openSelect') return tag !== 'select' && isSelectTrigger(el) &&
      !(tag === 'button' && el.type === 'submit' && el.form) &&
      !(tag === 'input' && ['submit', 'image', 'reset'].includes(type));
    if (kind === 'click') return tag === 'button' || (tag === 'a' && el.hasAttribute('href')) ||
      (tag === 'input' && ['submit', 'button', 'image', 'reset'].includes(type)) ||
      ['button', 'link', 'option', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'tab', 'combobox'].includes(role) ||
      isCustomChoice(el) || discoveredSelectOptions.has(el);
    if (kind === 'check') return (tag === 'input' && ['checkbox', 'radio'].includes(type)) ||
      Boolean(associatedChoice(el)) || ['checkbox', 'radio', 'switch', 'menuitemradio', 'menuitemcheckbox'].includes(role);
    if (kind === 'match') return isDragSource(el);
    if (kind === 'drop') return isDropTarget(el);
    if (kind === 'select') return tag === 'select';
    if (kind === 'selectIndex') return tag === 'select' && !el.multiple;
    if (kind === 'secure') return (tag === 'input' && ['text', 'email', 'password', 'tel', 'number'].includes(type)) || tag === 'textarea';
    if (kind === 'fill' && (protectedElements.has(el) ||
      /password|one-time-code|cc-|\botp\b/i.test(String(el.autocomplete || '') + ' ' + String(el.name || '')))) return false;
    if (kind === 'fill') return (tag === 'input' && ['text', 'email', 'tel', 'number', 'search', 'url', 'date', 'time'].includes(type)) ||
      tag === 'textarea' || el.getAttribute('contenteditable') === 'true';
    return false;
  }

  function prepareAgentAction({ id, kind, targetId, optionIndex }) {
    if (!agentElements.has(String(id)) || (kind === 'match' && !agentElements.has(String(targetId)))) {
      return { ok: false, error: 'أعد مسح عناصر التحكم قبل التنفيذ.' };
    }
    const el = findAgentElement(id);
    if (!validActionTarget(el, kind)) return { ok: false, error: 'العنصر غير صالح. أعد مسح الصفحة.' };
    const target = kind === 'match' ? findAgentElement(targetId) : null;
    if (kind === 'match' && (target === el || !validActionTarget(target, 'drop'))) {
      return { ok: false, error: 'وجهة المزاوجة غير صالحة. أعد المسح.' };
    }
    if (kind === 'selectIndex' && (!Number.isInteger(optionIndex) || optionIndex < 0 ||
      !el.options[optionIndex] || el.options[optionIndex].disabled || el.options[optionIndex].parentElement?.disabled)) {
      return { ok: false, error: 'خيار القائمة غير صالح أو معطل.' };
    }
    const optionOwner = selectOptionOwners.get(el);
    if (kind === 'fill' && protectedElements.has(el)) return { ok: false, error: 'استخدم الإدخال الآمن.' };
    if (preparedActions.size >= 100) return { ok: false, error: 'أعد مسح الصفحة.' };
    const token = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
    const snapshot = actionSnapshot(el, kind);
    const control = associatedChoice(el) || el;
    const rebind = kind === 'check' && control.tagName === 'INPUT' && control.type === 'radio' && control.name
      ? { root: control.getRootNode(), doc: control.ownerDocument, form: control.form, name: control.name, value: control.value } : null;
    preparedActions.set(token, { el, kind, snapshot, choice: associatedChoice(el), rebind, target, optionIndex,
      optionOwner, ownerSnapshot: optionOwner ? actionSnapshot(optionOwner, 'selectOwner') : '',
      targetSnapshot: target ? actionSnapshot(target, 'drop') : '', createdAt: Date.now() });
    return { ok: true, token, label: resolveElementLabel(el) || (el.innerText || '').slice(0, 80) || `#${id}`,
      origin: location.origin, kind, targetLabel: target ? resolveElementLabel(target) || `#${targetId}` : '',
      optionLabel: kind === 'selectIndex' ? String(el.options[optionIndex].text).slice(0, 180) : '',
      context: ['openSelect', 'selectIndex'].includes(kind) ? selectContext(el) : '',
      destination: kind === 'click' ? String(el.href || el.form?.action || '').slice(0, 2048) : '',
      inputType: String(el.type || 'text').toLowerCase() };
  }

  function executePreparedAction({ token, value, visualHighlight }) {
    const prepared = preparedActions.get(token);
    preparedActions.delete(token);
    // Some frameworks replace radio nodes after every answer. Rebind only to
    // a unique replacement with the identical approved snapshot in the same form.
    if (prepared?.rebind && !prepared.el.isConnected && isAccessibleDocument(prepared.rebind.doc)) {
      const { root, form, name, value: radioValue } = prepared.rebind;
      if (!root.host || root.host.isConnected) {
        const matches = Array.from(root.querySelectorAll('input[type="radio"]'))
          .filter(input => input.name === name && input.value === radioValue && input.form === form);
        if (matches.length === 1) {
          const replacement = isElementVisible(matches[0]) ? matches[0] : choiceProxy(matches[0]);
          if (replacement && validActionTarget(replacement, 'check') && actionSnapshot(replacement, 'check') === prepared.snapshot) {
            prepared.el = replacement;
            prepared.choice = associatedChoice(replacement);
          }
        }
      }
    }
    if (!prepared || Date.now() - prepared.createdAt > 300000 ||
      !validActionTarget(prepared.el, prepared.kind) ||
      associatedChoice(prepared.el) !== prepared.choice ||
      (prepared.optionOwner && (selectOptionOwners.get(prepared.el) !== prepared.optionOwner ||
        !prepared.optionOwner.isConnected || !isElementVisible(prepared.optionOwner) ||
        actionSnapshot(prepared.optionOwner, 'selectOwner') !== prepared.ownerSnapshot)) ||
      actionSnapshot(prepared.el, prepared.kind) !== prepared.snapshot ||
      (prepared.kind === 'match' && (!validActionTarget(prepared.target, 'drop') ||
        actionSnapshot(prepared.target, 'drop') !== prepared.targetSnapshot))) {
      return { ok: false, error: 'تغير العنصر أو الصفحة. أعد المسح والتأكيد.' };
    }
    const el = prepared.el;
    // Use a short-lived isolated reference, never a page-controlled selector.
    const id = '__prepared_' + token;
    agentElements.set(id, el);
    activeActionGuard = () => findAgentElement(id) === el && validActionTarget(el, prepared.kind) &&
      actionSnapshot(el, prepared.kind) === prepared.snapshot;
    try {
      if (prepared.kind === 'secure') return handleFillSecureFields({
        fields: [{ agent_id: id, value, label: resolveElementLabel(el) }], visualHighlight
      });
      if (prepared.kind === 'fill') return handleFillInput({ id, value, visualHighlight });
      if (prepared.kind === 'check') {
        const original = associatedChoice(el) || el;
        const verification = { original, root: original.getRootNode?.() || document,
          name: original.name || '', value: original.tagName === 'INPUT' ? original.value : null, form: original.form };
        const result = handleToggleCheckbox({ id, checked: value === true, visualHighlight });
        return verifyChoiceAfterRender(verification, value === true, result);
      }
      if (prepared.kind === 'select') return handleSelectOption({ id, valueOrText: value, visualHighlight });
      if (prepared.kind === 'selectIndex') {
        const result = handleSelectOption({ id, optionIndex: prepared.optionIndex, visualHighlight });
        return verifyNativeSelect(el, prepared.optionIndex, result);
      }
      if (prepared.kind === 'hover') {
        const result = virtualPointerHover(el, () => activeActionGuard());
        return result ? { ok: true, hover: true } : { ok: false, error: 'تعذر الوصول إلى العنصر بالمؤشر.' };
      }
      if (['click', 'pointer'].includes(prepared.kind) && discoveredSelectOptions.has(el)) {
        const owner = prepared.optionOwner;
        if (lastOpenedSelectTrigger === owner) lastOpenedSelectTrigger = null;
        const expected = selectOptionText(el);
        const guard = () => el.isConnected && owner?.isConnected &&
          actionSnapshot(owner, 'selectOwner') === prepared.ownerSnapshot && activeActionGuard();
        const clicked = virtualPointerClick(el, guard);
        if (!clicked) return { ok: false, error: 'تعذر الوصول إلى الخيار بالمؤشر. أعد المسح.' };
        return verifyCustomSelect(el, owner, expected);
      }
      if (prepared.kind === 'pointer') {
        const choice = associatedChoice(el) || el;
        const verification = validActionTarget(el, 'check') ? {
          original: choice, root: choice.getRootNode(), name: choice.name || '',
          value: choice.tagName === 'INPUT' ? choice.value : null, form: choice.form
        } : null;
        const wasChecked = typeof choice.checked === 'boolean' ? choice.checked : choice.getAttribute('aria-checked') === 'true';
        if (!virtualPointerClick(el, () => activeActionGuard())) {
          return { ok: false, error: 'العنصر محجوب أو تغير. أعد المسح.' };
        }
        if (verification) {
          const radio = choice.type === 'radio' || choice.getAttribute('role') === 'radio';
          const desired = radio ? true : !wasChecked;
          return verifyChoiceAfterRender(verification, desired, { ok: true, pointer: true });
        }
        return { ok: true, pointer: true };
      }
      if (prepared.kind === 'click') return handleClickElement({ id, visualHighlight });
      if (prepared.kind === 'openSelect') {
        el.scrollIntoView({ block: 'center' });
        verifyActiveAction();
        return openSelectTrigger(el, prepared.snapshot);
      }
      if (prepared.kind === 'match') return handleMatchElements(el, prepared.target, () =>
        activeActionGuard() && validActionTarget(prepared.target, 'drop') &&
        actionSnapshot(prepared.target, 'drop') === prepared.targetSnapshot);
      return { ok: false };
    } finally {
      activeActionGuard = null;
      agentElements.delete(id);
    }
  }

  function virtualPointerHover(el, guard) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    if (!guard()) return false;
    const doc = el.ownerDocument, view = doc.defaultView;
    const rect = el.getBoundingClientRect();
    const x = (Math.max(0, rect.left) + Math.min(view.innerWidth, rect.right)) / 2;
    const y = (Math.max(0, rect.top) + Math.min(view.innerHeight, rect.bottom)) / 2;
    if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= view.innerWidth || rect.top >= view.innerHeight) return false;
    const root = el.getRootNode();
    let hit = root.elementFromPoint?.(x, y) || doc.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint?.(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    if (!hit || !(hit === el || el.contains(hit))) return false;
    const marker = doc.createElement('div');
    marker.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;width:14px;height:14px;border:2px solid white;border-radius:50%;background:#356df3;box-shadow:0 0 0 2px #356df388;transform:translate(-50%,-50%);';
    marker.style.left = x + 'px'; marker.style.top = y + 'px';
    doc.documentElement.appendChild(marker);
    setTimeout(() => marker.remove(), 650);
    const chain = node => {
      const result = [];
      for (let current = node; current?.nodeType === 1; current = current.parentElement || current.getRootNode()?.host) result.push(current);
      return result;
    };
    const old = virtualHoverTarget?.isConnected ? virtualHoverTarget : null;
    const previous = chain(old), next = chain(hit);
    const emit = (node, type, related, bubbles = true) => {
      if (!node) return;
      const eventView = node.ownerDocument.defaultView;
      const pointer = type.startsWith('pointer');
      const EventType = pointer ? eventView.PointerEvent : eventView.MouseEvent;
      if (!EventType) return;
      node.dispatchEvent(new EventType(type, { bubbles, cancelable: bubbles, composed: bubbles,
        view: eventView, relatedTarget: related?.ownerDocument === node.ownerDocument ? related : null,
        clientX: x, clientY: y, button: 0, buttons: 0,
        ...(pointer ? { pointerId: 1, pointerType: 'mouse', isPrimary: true } : {}) }));
    };
    if (old !== hit) {
      if (old) {
        emit(old, 'pointerout', hit); emit(old, 'mouseout', hit);
        for (const node of previous.filter(n => !next.includes(n))) {
          emit(node, 'pointerleave', hit, false); emit(node, 'mouseleave', hit, false);
        }
      }
      emit(hit, 'pointerover', old); emit(hit, 'mouseover', old);
      for (const node of next.filter(n => !previous.includes(n)).reverse()) {
        emit(node, 'pointerenter', old, false); emit(node, 'mouseenter', old, false);
      }
    }
    virtualHoverTarget = hit;
    emit(hit, 'pointermove', null); emit(hit, 'mousemove', null);
    return { target: hit, view, x, y };
  }

  function virtualPointerClick(el, guard, pressOnly = false) {
    const hover = virtualPointerHover(el, guard);
    if (!hover) return false;
    const { target, view, x, y } = hover;
    const mouse = (type, buttons) => target.dispatchEvent(new view.MouseEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons
    }));
    const pointer = (type, buttons) => typeof view.PointerEvent !== 'function' || target.dispatchEvent(new view.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
      button: 0, buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true
    }));
    if (!guard()) return false;
    pointer('pointerdown', 1); mouse('mousedown', 1);
    pointer('pointerup', 0); mouse('mouseup', 0);
    if (!el.isConnected) return true;
    if (pressOnly) return true;
    if (!guard()) return false;
    // A coordinate-bearing click preserves native activation for form controls.
    target.dispatchEvent(new view.MouseEvent('click', { bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y, button: 0, buttons: 0, detail: 1 }));
    return true;
  }

  async function openSelectTrigger(el, snapshot) {
    const current = readSelectOptions('', 0, el);
    if (current.isOpen || current.options?.length) return { ok: true };
    const root = el.getRootNode();
    const baseline = Array.from(root.querySelectorAll(selectPopupSelector)).filter(isElementVisible);
    selectOpenBaselines.set(el, new Set(baseline));
    lastOpenedSelectTrigger = el;
    // Press through the virtual pointer before falling back to click activation.
    const guard = () => validActionTarget(el, 'openSelect') && actionSnapshot(el, 'openSelect') === snapshot;
    if (!virtualPointerClick(el, guard, true)) return { ok: false, error: 'القائمة محجوبة أمام المؤشر.' };
    await new Promise(resolve => setTimeout(resolve, 120));
    if (!el.isConnected || el.getAttribute('aria-expanded') === 'true') return { ok: true };
    if (readSelectOptions('', 0, el).options?.length) return { ok: true };
    const linked = (el.getAttribute('aria-controls') || el.getAttribute('aria-owns') || '').split(/\s+/).filter(Boolean);
    if (linked.some(key => {
      const node = el.getRootNode().getElementById?.(key) || el.ownerDocument.getElementById(key);
      return node && isElementVisible(node);
    })) return { ok: true };
    if (!validActionTarget(el, 'openSelect') || actionSnapshot(el, 'openSelect') !== snapshot) {
      return { ok: false, error: 'تغيرت القائمة. أعد المسح.' };
    }
    el.click();
    // Some menus consume the first click to dismiss a different open menu.
    if (baseline.length) {
      await new Promise(resolve => setTimeout(resolve, 180));
      const state = readSelectOptions('', 0, el);
      if (state.needsOpen && !state.isOpen && baseline.some(node => !node.isConnected || !isElementVisible(node)) &&
        validActionTarget(el, 'openSelect') && actionSnapshot(el, 'openSelect') === snapshot) el.click();
    }
    return { ok: true };
  }

  async function verifyNativeSelect(el, index, result) {
    await new Promise(resolve => setTimeout(resolve, 100));
    return result.ok && el.isConnected && el.selectedIndex === index
      ? { ...result, ok: true, verified: true }
      : { ok: false, error: 'لم يثبت اختيار القائمة. أعد مسحها.' };
  }

  async function verifyCustomSelect(option, owner, expected) {
    await new Promise(resolve => setTimeout(resolve, 100));
    const displayed = owner ? selectOptionText(owner) : '';
    const verified = Boolean(expected && ((option.isConnected && option.getAttribute('aria-selected') === 'true') ||
      (owner?.isConnected && (displayed.includes(expected) || (owner.tagName === 'INPUT' && owner.value === expected)))));
    return { ok: verified, verified, verificationRequired: !verified,
      error: verified ? undefined : 'لم يثبت الاختيار بعد النقر. أعد قراءة القائمة قبل المحاولة.' };
  }

  function handleMatchElements(source, target, guard) {
    if (typeof DataTransfer !== 'function' || typeof DragEvent !== 'function') {
      return { ok: false, error: 'المتصفح لا يدعم أحداث السحب المطلوبة.' };
    }
    source.scrollIntoView({ block: 'center' });
    if (!guard()) return { ok: false, error: 'تغيرت عناصر المزاوجة.' };
    const transfer = new DataTransfer();
    transfer.setData('text/plain', resolveElementLabel(source));
    const dispatch = (el, type) => el.dispatchEvent(new DragEvent(type, {
      bubbles: true, cancelable: true, composed: true, dataTransfer: transfer
    }));
    if (!dispatch(source, 'dragstart')) return { ok: false, error: 'رفض الموقع بدء السحب.' };
    try {
      if (!guard()) return { ok: false, error: 'تغيرت عناصر المزاوجة أثناء السحب.' };
      target.scrollIntoView({ block: 'center' });
      dispatch(target, 'dragenter');
      dispatch(target, 'dragover');
      if (!guard()) return { ok: false, error: 'تغيرت وجهة المزاوجة أثناء السحب.' };
      dispatch(target, 'drop');
      return { ok: true, dispatched: true, verificationRequired: true };
    } finally {
      dispatch(source, 'dragend');
    }
  }

  // =========================================================================
  // 3. Framework-Compatible Actions (React / Vue / Angular)
  // =========================================================================

  function setNativeValueAndDispatch(el, value) {
    const strVal = String(value);
    const tag = el.tagName.toLowerCase();

    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    el.focus();
    verifyActiveAction();

    if (el.getAttribute('contenteditable') === 'true') {
      el.textContent = strVal;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, data: strVal, inputType: 'insertText' }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
      return;
    }

    const prevValue = el.value;
    let descriptor = null;
    if (tag === 'input') {
      descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    } else if (tag === 'textarea') {
      descriptor = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
    }

    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(el, strVal);
    } else {
      el.value = strVal;
    }

    // Reset React internal value tracker so React detects programmatic change
    if (el._valueTracker && typeof el._valueTracker.setValue === 'function') {
      el._valueTracker.setValue(prevValue);
    }

    el.dispatchEvent(new Event('focus', { bubbles: true }));
    try {
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, data: strVal, inputType: 'insertText' }));
    } catch (_) {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function handleFillInput({ id, value, visualHighlight }) {
    const el = findAgentElement(id);
    if (!el) {
      return { ok: false, error: `تعذّر العثور على الحقل #${id}. أعد مسح الصفحة.` };
    }
    // Block normal AI fill_input on password fields to enforce Zero-Knowledge Local Fill
    if (el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'password') {
      return {
        ok: false,
        error: 'هذا حقل كلمة مرور. استخدم request_secure_input ليُدخله المستخدم محلياً بأمان.'
      };
    }

    setNativeValueAndDispatch(el, value);
    const label = resolveElementLabel(el) || el.name || `#${id}`;
    if (visualHighlight) {
      showVisualHighlight(el, `تم التعبئة • ${label.slice(0, 26)}`, 'cobalt');
    }
    return { ok: true, id, label };
  }

  function handleFillFormBatch({ fields, visualHighlight }) {
    if (!Array.isArray(fields) || fields.length === 0) {
      return { ok: false, error: 'قائمة الحقول فارغة.' };
    }
    const filled = [];
    const failed = [];
    for (const item of fields.slice(0, 25)) {
      const res = handleFillInput({
        id: String(item.id || ''),
        value: item.value !== undefined && item.value !== null ? String(item.value) : '',
        visualHighlight
      });
      if (res.ok) {
        filled.push(res.label || `#${item.id}`);
      } else {
        failed.push({ id: item.id, error: res.error });
      }
    }
    return {
      ok: filled.length > 0,
      filledCount: filled.length,
      filled,
      failed: failed.length ? failed : undefined
    };
  }

  function handleBatchActions({ actions, visualHighlight }) {
    if (!Array.isArray(actions) || actions.length === 0) {
      return { ok: false, error: 'قائمة الإجراءات فارغة.' };
    }
    let succeededCount = 0;
    const failed = [];

    for (const act of actions.slice(0, 60)) {
      const id = String(act.id || '');
      const kind = String(act.kind || '').toLowerCase();
      let res;
      if (kind === 'check' || kind === 'radio' || kind === 'checkbox') {
        const checked = act.checked !== undefined ? Boolean(act.checked) : (String(act.value || 'true') !== 'false');
        res = handleToggleCheckbox({ id, checked, visualHighlight });
      } else if (kind === 'select') {
        res = handleSelectOption({ id, valueOrText: String(act.value || ''), visualHighlight });
      } else {
        res = handleFillInput({ id, value: act.value !== undefined && act.value !== null ? String(act.value) : '', visualHighlight });
      }

      if (res && res.ok) {
        succeededCount++;
      } else {
        failed.push({ id, error: (res && res.error) || 'فشل التنفيذ' });
      }
    }

    return {
      ok: succeededCount > 0,
      succeededCount,
      failed: failed.length ? failed : undefined
    };
  }

  function handleFillSecureFields({ fields, visualHighlight }) {
    if (!Array.isArray(fields) || fields.length === 0) {
      return { ok: false, error: 'لا توجد حقول لتعبئتها.' };
    }

    const filledLabels = [];
    const errors = [];

    for (const item of fields) {
      const el = findAgentElement(item.agent_id);
      if (!el) {
        errors.push(`الحقل #${item.agent_id} غير موجود في الصفحة حالياً.`);
        continue;
      }

      setNativeValueAndDispatch(el, item.value || '');
      protectedElements.add(el);
      const label = item.label || resolveElementLabel(el) || `#${item.agent_id}`;
      filledLabels.push(label);

      if (visualHighlight !== false) {
        showVisualHighlight(el, `تعبئة محلية آمنة • ${label.slice(0, 22)}`, 'emerald');
      }
    }

    return {
      ok: filledLabels.length > 0,
      filledLabels,
      errors
    };
  }

  function handleSelectOption({ id, valueOrText, optionIndex, visualHighlight }) {
    const el = findAgentElement(id);
    if (!el || el.tagName !== 'SELECT') {
      return { ok: false, error: `العنصر #${id} ليس قائمة منسدلة <select>.` };
    }

    const target = String(valueOrText || '').trim().toLowerCase();
    if (!target && !Number.isInteger(optionIndex)) return { ok: false, error: 'اختر قيمة غير فارغة.' };
    const options = Array.from(el.options);
    const matches = options.filter(o => !o.disabled &&
      (o.value.trim().toLowerCase() === target || (o.text || '').trim().toLowerCase() === target));
    const indexed = Number.isInteger(optionIndex) ? options[optionIndex] : null;
    const matched = Number.isInteger(optionIndex)
      ? (indexed && !indexed.disabled && !indexed.parentElement?.disabled ? indexed : null)
      : (matches.length === 1 ? matches[0] : null);

    if (!matched) {
      return {
        ok: false,
        error: `لم يتم العثور على الخيار "${valueOrText}" داخل القائمة.`,
        availableOptions: options.slice(0, 15).map((o) => (o.text || o.value).trim())
      };
    }

    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    el.focus();

    verifyActiveAction();
    const prevValue = el.value;
    const desc = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
    if (Number.isInteger(optionIndex)) {
      const indexSetter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'selectedIndex')?.set;
      if (indexSetter) indexSetter.call(el, optionIndex);
      else el.selectedIndex = optionIndex;
    } else if (desc && typeof desc.set === 'function') {
      desc.set.call(el, matched.value);
    } else {
      el.value = matched.value;
    }
    if (el._valueTracker && typeof el._valueTracker.setValue === 'function') {
      el._valueTracker.setValue(prevValue);
    }

    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));

    const selectedText = (matched.text || matched.value).trim();
    if (visualHighlight) {
      showVisualHighlight(el, `تم الاختيار • ${selectedText.slice(0, 24)}`, 'cobalt');
    }
    return { ok: true, id, selectedValue: matched.value, selectedText };
  }

  function handleToggleCheckbox({ id, checked, visualHighlight }) {
    const el = findAgentElement(id);
    if (!el) {
      return { ok: false, error: `العنصر #${id} غير موجود في الصفحة.` };
    }

    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    el.focus();

    verifyActiveAction();
    const desired = Boolean(checked);
    const label = resolveElementLabel(el) || `#${id}`;

    const choice = associatedChoice(el);
    if (choice) {
      if (choice.checked !== desired) {
        if (el.tagName === 'LABEL') el.click();
        else choice.click();
      }
    } else if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
      if (el.checked !== desired) {
        // Native click triggers the site's own input and change handlers.
        el.click();
      }
    } else {
      const currentAria = el.getAttribute('aria-checked') === 'true';
      if (currentAria !== desired) {
        el.click();
      }
    }

    if (visualHighlight) {
      showVisualHighlight(el, `${desired ? 'تم التفعيل' : 'تم الإلغاء'} • ${label.slice(0, 22)}`, 'cobalt');
    }
    const actual = choice ? choice.checked : el.tagName === 'INPUT' ? el.checked : el.getAttribute('aria-checked') === 'true';
    return { ok: actual === desired, id, label, checked: actual,
      error: actual === desired ? undefined : 'لم يقبل الموقع الاختيار. أعد المسح وتحقق من الخيار.' };
  }

  async function verifyChoiceAfterRender({ original, root, name, value, form }, desired, result) {
    await new Promise(resolve => setTimeout(resolve, 100));
    let current = original;
    if (!current.isConnected && current.tagName === 'INPUT' && name && isAccessibleDocument(current.ownerDocument)) {
      const matches = Array.from(root.querySelectorAll('input[type="radio"], input[type="checkbox"]'))
        .filter(input => input.name === name && input.value === value && input.form === form);
      if (matches.length === 1) current = matches[0];
    }
    const actual = typeof current.checked === 'boolean' ? current.checked : current.getAttribute('aria-checked') === 'true';
    if (!current.isConnected || !isAccessibleDocument(current.ownerDocument) || actual !== desired) {
      return { ...result, ok: false, error: 'لم يثبت الاختيار بعد تحديث الصفحة. أعد المسح وحاول اختيار الخيار الظاهر مجدداً.' };
    }
    return { ...result, ok: true, checked: actual, verified: true };
  }

  function handleInspectForSafety({ id }) {
    const el = findAgentElement(id);
    if (!el) return { found: false };

    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const label = resolveElementLabel(el);
    const ariaLabel = (el.getAttribute('aria-label') || '').trim();
    const title = (el.getAttribute('title') || '').trim();
    const idAttr = (el.id || '').trim();
    const nameAttr = (el.getAttribute('name') || '').trim();
    const href = (el.getAttribute('href') || '').trim();

    const isImplicitSubmitButton =
      tag === 'button' && (!type || type === 'submit') && Boolean(el.closest('form'));
    const isSubmit = type === 'submit' || isImplicitSubmitButton;

    const displayName = text || label || ariaLabel || title || nameAttr || `#${id}`;

    return {
      found: true,
      id,
      tag,
      type,
      text,
      label,
      ariaLabel,
      title,
      idAttr,
      nameAttr,
      href,
      isSubmit,
      displayName
    };
  }

  function handleClickElement({ id, visualHighlight }) {
    const el = findAgentElement(id);
    if (!el) {
      return { ok: false, error: `العنصر #${id} غير موجود في الصفحة.` };
    }

    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    const label = (el.innerText || el.textContent || resolveElementLabel(el) || `#${id}`)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 26);

    if (visualHighlight) {
      showVisualHighlight(el, `تم النقر • ${label}`, 'cobalt');
    }

    el.focus();
    verifyActiveAction();
    el.click();

    return { ok: true, id, clickedLabel: label };
  }

  function handleScrollPage({ direction, amount, elementId }) {
    if (direction === 'element' && elementId) {
      const el = findAgentElement(elementId);
      if (!el) return { ok: false, error: `العنصر #${elementId} غير موجود للتمرير إليه.` };
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return { ok: true, scrolledTo: `element #${elementId}` };
    }

    const px = Number(amount) || 600;
    if (direction === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (direction === 'bottom') {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    } else if (direction === 'up') {
      window.scrollBy({ top: -px, behavior: 'smooth' });
    } else {
      window.scrollBy({ top: px, behavior: 'smooth' });
    }

    return {
      ok: true,
      direction,
      scrollY: Math.round(window.scrollY),
      pageHeight: document.documentElement.scrollHeight
    };
  }

  // =========================================================================
  // 4. Isolated Shadow DOM Host (Visual Highlights + Floating Quick Ask)
  // =========================================================================

  let shadowRoot = null;
  let highlightLayer = null;
  let safetyOverlayState = null; // { el, box, onUpdate }
  let quickBadgeEl = null;
  let quickModalBackdrop = null;

  let quickAskEnabled = true;
  let currentSelectedText = '';
  let quickAskHistory = [];
  async function copyQuickAskText(text) {
    try { await navigator.clipboard.writeText(String(text)); return true; } catch (_) {}
    const field = document.createElement('textarea');
    field.value = String(text);
    field.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
    document.documentElement.appendChild(field);
    try { field.select(); return document.execCommand('copy'); }
    catch (_) { return false; }
    finally { field.remove(); }
  }
  let quickAskBusy = false;

  async function refreshQuickAskPreference() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_CONTENT_PREF' });
      quickAskEnabled = Boolean(res && res.quickAskEnabled);
      if (!quickAskEnabled) hideFloatingBadge();
    } catch (_) { quickAskEnabled = false; }
  }
  refreshQuickAskPreference();

  const SHADOW_STYLES = `
    :host {
      all: initial;
      font-family: "IBM Plex Sans Arabic", "Tajawal", "SF Pro Arabic", "Segoe UI", system-ui, -apple-system, sans-serif;
    }

    *, *::before, *::after {
      box-sizing: border-box;
      font-family: inherit;
    }

    /* ---- Live Visual Highlight Overlay ---- */
    .nova-hl-layer {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 2147483645;
    }

    .nova-hl-box {
      position: fixed;
      border-radius: 10px;
      pointer-events: none;
      transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
      animation: novaHlPop 320ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .nova-hl-box.cobalt {
      border: 2px solid #2563EB;
      background: rgba(37, 99, 235, 0.08);
      box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.14), 0 8px 20px rgba(37, 99, 235, 0.12);
    }

    .nova-hl-box.emerald {
      border: 2px solid #10B981;
      background: rgba(16, 185, 129, 0.09);
      box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.16), 0 8px 20px rgba(16, 185, 129, 0.12);
    }

    .nova-hl-box.safety {
      border: 2.5px solid #EA580C;
      background: rgba(234, 88, 12, 0.11);
      box-shadow: 0 0 0 5px rgba(234, 88, 12, 0.22), 0 10px 26px rgba(225, 29, 72, 0.2);
      animation: novaSafetyPulse 1.4s ease-in-out infinite;
    }

    .nova-hl-badge {
      position: absolute;
      top: -28px;
      right: 0;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
      direction: rtl;
      box-shadow: 0 6px 16px rgba(15, 23, 42, 0.14);
      letter-spacing: 0;
    }

    .nova-hl-box.cobalt .nova-hl-badge {
      background: #FFFFFF;
      color: #1D4ED8;
      border: 1px solid rgba(37, 99, 235, 0.22);
    }

    .nova-hl-box.emerald .nova-hl-badge {
      background: #FFFFFF;
      color: #047857;
      border: 1px solid rgba(16, 185, 129, 0.28);
    }

    .nova-hl-box.safety .nova-hl-badge {
      background: linear-gradient(135deg, #EA580C, #E11D48);
      color: #FFFFFF;
      border: 1px solid rgba(255, 255, 255, 0.28);
    }

    .nova-hl-box.fade-out {
      opacity: 0;
      transform: scale(0.98);
    }

    @keyframes novaHlPop {
      0% { opacity: 0; transform: scale(0.96); }
      100% { opacity: 1; transform: scale(1); }
    }

    @keyframes novaSafetyPulse {
      0%, 100% { box-shadow: 0 0 0 4px rgba(234, 88, 12, 0.24), 0 8px 22px rgba(225, 29, 72, 0.18); }
      50% { box-shadow: 0 0 0 9px rgba(234, 88, 12, 0.12), 0 10px 28px rgba(225, 29, 72, 0.28); }
    }

    /* ---- Floating Quick Ask Badge ---- */
    .nova-fab {
      position: fixed;
      z-index: 2147483646;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: 1px solid rgba(37, 99, 235, 0.18);
      background: #FFFFFF;
      color: #2563EB;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(37, 99, 235, 0.14);
      padding: 0;
      outline: none;
      animation: novaFabIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 180ms ease,
                  background-color 180ms ease,
                  color 180ms ease;
    }

    .nova-fab:hover {
      transform: translateY(-2px) scale(1.07);
      background: #2563EB;
      color: #FFFFFF;
      box-shadow: 0 12px 28px rgba(37, 99, 235, 0.32);
    }

    .nova-fab:active {
      transform: scale(0.95);
    }

    @keyframes novaFabIn {
      0% { opacity: 0; transform: scale(0.55) translateY(6px); }
      100% { opacity: 1; transform: scale(1) translateY(0); }
    }

    /* ---- Spotlight Quick Ask Modal (Pure White Theme) ---- */
    .qa-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      background: rgba(15, 23, 42, 0.28);
      backdrop-filter: blur(5px);
      -webkit-backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      direction: rtl;
      animation: qaFadeIn 190ms ease-out forwards;
    }

    .qa-backdrop.closing {
      animation: qaFadeOut 160ms ease-in forwards;
    }

    .qa-modal {
      width: 100%;
      max-width: 540px;
      max-height: 82vh;
      background: #FFFFFF;
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 22px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18), 0 4px 16px rgba(15, 23, 42, 0.06);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      color: #0F172A;
      animation: qaModalIn 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .qa-backdrop.closing .qa-modal {
      animation: qaModalOut 160ms ease-in forwards;
    }

    @keyframes qaFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes qaFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }
    @keyframes qaModalIn {
      from { opacity: 0; transform: translateY(16px) scale(0.96); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes qaModalOut {
      from { opacity: 1; transform: translateY(0) scale(1); }
      to { opacity: 0; transform: translateY(10px) scale(0.97); }
    }

    .qa-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px;
      border-bottom: 1px solid #F1F5F9;
      background: linear-gradient(180deg, #FFFFFF 0%, #FAFCFF 100%);
    }

    .qa-brand {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .qa-logo {
      width: 30px;
      height: 30px;
      border-radius: 10px;
      background: linear-gradient(135deg, #3B82F6 0%, #2563EB 100%);
      color: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.28);
    }

    .qa-title {
      font-size: 14.5px;
      font-weight: 700;
      color: #0F172A;
    }

    .qa-subtitle {
      font-size: 11px;
      color: #64748B;
      font-weight: 500;
    }

    .qa-close {
      width: 30px;
      height: 30px;
      border-radius: 9px;
      border: 1px solid transparent;
      background: #F8FAFC;
      color: #64748B;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 150ms ease, color 150ms ease, transform 150ms ease;
    }

    .qa-close:hover {
      background: #F1F5F9;
      color: #0F172A;
      transform: scale(1.05);
    }

    .qa-body {
      padding: 14px 18px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scrollbar-width: thin;
      scrollbar-color: #CBD5E1 transparent;
    }

    .qa-quote-card {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-right: 3px solid #2563EB;
      border-radius: 12px;
      padding: 10px 12px;
      position: relative;
    }

    .qa-quote-text {
      font-size: 12.5px;
      line-height: 1.6;
      color: #334155;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }

    .qa-quote-text.expanded {
      display: block;
      -webkit-line-clamp: unset;
      max-height: 180px;
      overflow-y: auto;
    }

    .qa-expand-btn {
      margin-top: 5px;
      background: none;
      border: none;
      color: #2563EB;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 0;
    }

    .qa-expand-btn:hover {
      text-decoration: underline;
    }

    .qa-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }

    .qa-chip {
      border: 1px solid #E2E8F0;
      background: #FFFFFF;
      color: #1E293B;
      border-radius: 999px;
      padding: 6px 13px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: all 170ms cubic-bezier(0.22, 1, 0.36, 1);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }

    .qa-chip:hover:not(:disabled) {
      border-color: #93C5FD;
      background: #EFF6FF;
      color: #1D4ED8;
      transform: translateY(-1px);
      box-shadow: 0 4px 10px rgba(37, 99, 235, 0.12);
    }

    .qa-chip:active:not(:disabled) {
      transform: scale(0.97);
    }

    .qa-chip:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .qa-thread {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .qa-answer-box {
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 14px;
      padding: 13px 14px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
      animation: qaMsgIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .qa-user-row {
      display: inline-flex;
      align-items: flex-end;
      gap: 6px;
      align-self: flex-start;
      max-width: 100%;
      animation: qaMsgIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .qa-user-bubble {
      background: #EFF6FF;
      color: #1E3A8A;
      border: 1px solid #DBEAFE;
      border-radius: 13px 13px 4px 13px;
      padding: 8px 12px;
      font-size: 12.5px;
      font-weight: 500;
      max-width: calc(100% - 82px);
      word-break: break-word;
    }

    .qa-user-copy {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      color: #475569;
      border-radius: 999px;
      padding: 3px 8px;
      font-size: 10.5px;
      font-weight: 700;
      cursor: pointer;
      flex-shrink: 0;
      opacity: 0;
      transform: translateX(5px) scale(0.92);
      pointer-events: none;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
      transition: all 170ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .qa-user-row:hover .qa-user-copy,
    .qa-user-row:focus-within .qa-user-copy,
    .qa-user-copy.copied {
      opacity: 1;
      transform: translateX(0) scale(1);
      pointer-events: auto;
    }

    .qa-user-copy:hover {
      background: #EFF6FF;
      border-color: #BFDBFE;
      color: #1D4ED8;
    }

    .qa-user-copy:focus-visible {
      outline: 2px solid #2563EB;
      outline-offset: 2px;
    }

    @media (hover: none), (pointer: coarse) {
      .qa-user-copy {
        opacity: 1;
        transform: none;
        pointer-events: auto;
      }
    }

    .qa-user-copy.copied {
      background: #ECFDF5;
      border-color: #A7F3D0;
      color: #047857;
    }

    @keyframes qaMsgIn {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .qa-answer-content {
      font-size: 13.5px;
      line-height: 1.7;
      color: #0F172A;
    }

    .qa-paragraph { margin: 0 0 8px 0; }
    .qa-paragraph:last-child { margin-bottom: 0; }
    .qa-heading { font-weight: 700; font-size: 14px; margin: 6px 0 4px 0; color: #0F172A; }
    .qa-list { margin: 4px 0 8px 0; padding-right: 20px; padding-left: 0; }
    .qa-list li { margin-bottom: 4px; }
    .qa-inline-code {
      background: #F1F5F9;
      color: #1D4ED8;
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      direction: ltr;
      display: inline-block;
    }
    .qa-code-block {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 10px;
      padding: 10px 12px;
      overflow-x: auto;
      font-size: 12px;
      line-height: 1.5;
      direction: ltr;
      text-align: left;
      margin: 6px 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    .qa-answer-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid #F1F5F9;
    }

    .qa-duration {
      font-size: 11px;
      font-weight: 700;
      color: #64748B;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 999px;
      padding: 2px 8px;
      font-variant-numeric: tabular-nums;
    }

    .qa-copy-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      color: #475569;
      border-radius: 8px;
      padding: 4px 10px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 150ms ease;
    }

    .qa-copy-btn:hover {
      background: #EFF6FF;
      border-color: #BFDBFE;
      color: #1D4ED8;
    }

    .qa-copy-btn.copied {
      background: #ECFDF5;
      border-color: #A7F3D0;
      color: #047857;
    }

    .qa-error {
      background: #FFF1F2;
      border: 1px solid #FECDD3;
      color: #BE123C;
      border-radius: 12px;
      padding: 10px 12px;
      font-size: 12.5px;
    }

    .qa-loader {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 10px 14px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      width: fit-content;
      color: #475569;
      font-size: 12.5px;
    }

    .qa-dots {
      display: inline-flex;
      gap: 4px;
    }

    .qa-dots span {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #2563EB;
      animation: qaDotBounce 1.1s infinite ease-in-out;
    }

    .qa-dots span:nth-child(2) { animation-delay: 0.16s; }
    .qa-dots span:nth-child(3) { animation-delay: 0.32s; }

    @keyframes qaDotBounce {
      0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
      40% { transform: scale(1); opacity: 1; }
    }

    .qa-footer {
      padding: 12px 16px;
      border-top: 1px solid #F1F5F9;
      background: #FFFFFF;
    }

    .qa-input-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      background: #F8FAFC;
      border: 1.5px solid #E2E8F0;
      border-radius: 14px;
      padding: 6px 8px 6px 6px;
      transition: border-color 160ms ease, box-shadow 160ms ease, background-color 160ms ease;
    }

    .qa-input-wrap:focus-within {
      background: #FFFFFF;
      border-color: #2563EB;
      box-shadow: 0 0 0 3.5px rgba(37, 99, 235, 0.12);
    }

    .qa-input {
      flex: 1;
      border: none;
      background: transparent;
      font-size: 13.5px;
      color: #0F172A;
      outline: none;
      padding: 4px 6px;
      min-width: 0;
    }

    .qa-input::placeholder {
      color: #94A3B8;
    }

    .qa-send-btn {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      border: none;
      background: linear-gradient(135deg, #3B82F6 0%, #2563EB 100%);
      color: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 150ms ease, box-shadow 150ms ease, opacity 150ms ease;
      flex-shrink: 0;
    }

    .qa-send-btn:hover:not(:disabled) {
      transform: scale(1.05);
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
    }

    .qa-send-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    /* ---- Interactive Screen-Area Crop Overlay ---- */
    .nova-crop-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      cursor: crosshair;
      pointer-events: auto;
      user-select: none;
      background: rgba(15, 23, 42, 0.28);
      animation: qaFadeIn 150ms ease-out forwards;
    }

    .nova-crop-overlay.dragging {
      background: transparent;
    }

    .nova-crop-hint {
      position: fixed;
      top: 18px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: #0F172A;
      border: 1px solid rgba(37, 99, 235, 0.25);
      border-radius: 999px;
      padding: 8px 18px;
      font-size: 13px;
      font-weight: 700;
      direction: rtl;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.18);
      pointer-events: none;
      white-space: nowrap;
    }

    .nova-crop-rect {
      position: fixed;
      border: 2px solid #2563EB;
      border-radius: 8px;
      box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.42), 0 0 0 3px rgba(255, 255, 255, 0.65);
      pointer-events: none;
      display: none;
    }

    .nova-crop-size {
      position: absolute;
      bottom: -26px;
      left: 0;
      background: #2563EB;
      color: #FFFFFF;
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 6px;
      white-space: nowrap;
      direction: ltr;
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
    }
  `;

  function ensureShadowHost() {
    if (shadowRoot) return shadowRoot;
    const host = document.createElement('nova-ui-host');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    (document.documentElement || document.body).appendChild(host);

    shadowRoot = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = SHADOW_STYLES;
    shadowRoot.appendChild(style);

    highlightLayer = document.createElement('div');
    highlightLayer.className = 'nova-hl-layer';
    shadowRoot.appendChild(highlightLayer);

    return shadowRoot;
  }

  function positionOverlayToElement(box, el) {
    const rect = el.getBoundingClientRect();
    const pad = 4;
    box.style.left = `${Math.max(2, rect.left - pad)}px`;
    box.style.top = `${Math.max(2, rect.top - pad)}px`;
    box.style.width = `${Math.max(12, rect.width + pad * 2)}px`;
    box.style.height = `${Math.max(12, rect.height + pad * 2)}px`;
  }

  function showVisualHighlight(el, badgeText, variant = 'cobalt') {
    if (!el) return;
    ensureShadowHost();

    const box = document.createElement('div');
    box.className = `nova-hl-box ${variant}`;
    positionOverlayToElement(box, el);

    const badge = document.createElement('div');
    badge.className = 'nova-hl-badge';
    badge.textContent = badgeText;
    box.appendChild(badge);

    highlightLayer.appendChild(box);

    const updatePos = () => {
      if (document.contains(el)) positionOverlayToElement(box, el);
    };
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);

    setTimeout(() => {
      box.classList.add('fade-out');
      setTimeout(() => {
        window.removeEventListener('scroll', updatePos, true);
        window.removeEventListener('resize', updatePos);
        box.remove();
      }, 300);
    }, 2400);
  }

  function setSafetyTargetHighlight(id, active) {
    if (safetyOverlayState) {
      window.removeEventListener('scroll', safetyOverlayState.onUpdate, true);
      window.removeEventListener('resize', safetyOverlayState.onUpdate);
      safetyOverlayState.box.remove();
      safetyOverlayState = null;
    }

    if (!active) return { ok: true };

    const el = findAgentElement(id);
    if (!el) return { ok: false };

    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    ensureShadowHost();

    const box = document.createElement('div');
    box.className = 'nova-hl-box safety';

    const badge = document.createElement('div');
    badge.className = 'nova-hl-badge';
    badge.textContent = '⚠️ بانتظار موافقتك في Nova';
    box.appendChild(badge);

    positionOverlayToElement(box, el);
    highlightLayer.appendChild(box);

    const onUpdate = () => {
      if (document.contains(el)) positionOverlayToElement(box, el);
    };
    window.addEventListener('scroll', onUpdate, true);
    window.addEventListener('resize', onUpdate);
    // Re-sync after smooth scroll finishes
    setTimeout(onUpdate, 380);

    safetyOverlayState = { el, box, onUpdate };
    return { ok: true };
  }

  // =========================================================================
  // 5. Floating Badge & Spotlight Quick Ask Modal
  // =========================================================================

  function hideFloatingBadge() {
    if (quickBadgeEl) {
      quickBadgeEl.remove();
      quickBadgeEl = null;
    }
  }

  function showFloatingBadge(rect, selectedText) {
    ensureShadowHost();
    hideFloatingBadge();

    currentSelectedText = selectedText;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nova-fab';
    btn.title = 'سؤال سريع مع Nova';
    btn.style.pointerEvents = 'auto';
    btn.appendChild(createSparkleIcon(18));

    const badgeSize = 38;
    const left = Math.min(
      Math.max(10, rect.right + 8),
      window.innerWidth - badgeSize - 12
    );
    const top = Math.min(
      Math.max(10, rect.top - 10),
      window.innerHeight - badgeSize - 12
    );

    btn.style.left = `${left}px`;
    btn.style.top = `${top}px`;

    btn.addEventListener('mousedown', (e) => {
      // Prevent clearing page text selection before click runs
      e.preventDefault();
      e.stopPropagation();
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const textToAsk = currentSelectedText;
      hideFloatingBadge();
      openQuickAskModal(textToAsk);
    });

    shadowRoot.appendChild(btn);
    quickBadgeEl = btn;
  }

  function closeQuickAskModal() {
    if (!quickModalBackdrop) return;
    if (quickAskBusy) {
      chrome.runtime.sendMessage({ type: 'QUICK_ASK_ABORT' }).catch(() => {});
      quickAskBusy = false;
    }
    const target = quickModalBackdrop;
    quickModalBackdrop = null;
    target.classList.add('closing');
    setTimeout(() => target.remove(), 165);
  }

  function openQuickAskModal(selectedText) {
    ensureShadowHost();
    if (quickModalBackdrop) {
      quickModalBackdrop.remove();
      quickModalBackdrop = null;
    }

    quickAskHistory = [];
    quickAskBusy = false;

    const backdrop = document.createElement('div');
    backdrop.className = 'qa-backdrop';
    backdrop.style.pointerEvents = 'auto';

    const modal = document.createElement('div');
    modal.className = 'qa-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', 'Nova سؤال سريع');

    // Header
    const header = document.createElement('div');
    header.className = 'qa-header';

    const brand = document.createElement('div');
    brand.className = 'qa-brand';

    const logo = document.createElement('div');
    logo.className = 'qa-logo';
    logo.appendChild(createSparkleIcon(17));

    const titleWrap = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'qa-title';
    titleEl.textContent = 'سؤال سريع';
    const subEl = document.createElement('div');
    subEl.className = 'qa-subtitle';
    subEl.textContent = 'Nova • تحليل فوري للنص المحدد';
    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(subEl);

    brand.appendChild(logo);
    brand.appendChild(titleWrap);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'qa-close';
    closeBtn.title = 'إغلاق (Esc)';
    closeBtn.appendChild(createCloseIcon(16));
    closeBtn.addEventListener('click', closeQuickAskModal);

    header.appendChild(brand);
    header.appendChild(closeBtn);

    // Body
    const body = document.createElement('div');
    body.className = 'qa-body';

    // Quote preview (2 lines with expand toggle)
    const quoteCard = document.createElement('div');
    quoteCard.className = 'qa-quote-card';

    const quoteText = document.createElement('div');
    quoteText.className = 'qa-quote-text';
    quoteText.textContent = selectedText;
    quoteCard.appendChild(quoteText);

    if (selectedText.length > 120 || selectedText.includes('\n')) {
      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'qa-expand-btn';
      expandBtn.textContent = 'عرض النص كاملاً';
      let expanded = false;
      expandBtn.addEventListener('click', () => {
        expanded = !expanded;
        quoteText.classList.toggle('expanded', expanded);
        expandBtn.textContent = expanded ? 'طي النص' : 'عرض النص كاملاً';
      });
      quoteCard.appendChild(expandBtn);
    }

    body.appendChild(quoteCard);

    // Instant Action Chips
    const actionsRow = document.createElement('div');
    actionsRow.className = 'qa-actions';

    const quickPresetButtons = [
      { label: '🌐 ترجمة', prompt: 'ترجم هذا النص بدقة وبأسلوب طبيعي (إلى العربية إن كان أجنبياً، أو إلى الإنجليزية إن كان عربياً).' },
      { label: '📝 تلخيص', prompt: 'لخّص هذا النص في نقاط واضحة ومختصرة.' },
      { label: '💡 شرح مبسّط', prompt: 'اشرح هذا النص بأسلوب سهل ومبسّط جداً مع توضيح الفكرة الأساسية.' },
      { label: '✍️ صياغة رد', prompt: 'صُغ رداً احترافياً ومهذباً ومناسباً على هذا النص.' }
    ];

    const chipEls = [];
    for (const preset of quickPresetButtons) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'qa-chip';
      chip.textContent = preset.label;
      chip.addEventListener('click', () => submitQuickQuestion(preset.prompt, preset.label));
      actionsRow.appendChild(chip);
      chipEls.push(chip);
    }
    body.appendChild(actionsRow);

    // Thread Area
    const thread = document.createElement('div');
    thread.className = 'qa-thread';
    body.appendChild(thread);

    // Footer Input
    const footer = document.createElement('div');
    footer.className = 'qa-footer';

    const inputWrap = document.createElement('div');
    inputWrap.className = 'qa-input-wrap';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'qa-input';
    input.placeholder = 'اسأل أي سؤال حول النص المحدد...';

    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'qa-send-btn';
    sendBtn.title = 'إرسال';
    sendBtn.appendChild(createSendIcon(15));

    const setBusy = (busy) => {
      quickAskBusy = busy;
      input.disabled = busy;
      sendBtn.disabled = busy;
      chipEls.forEach((c) => {
        c.disabled = busy;
      });
    };

    const submitQuickQuestion = async (promptText, displayLabel = null) => {
      const cleanPrompt = String(promptText || '').trim();
      if (!cleanPrompt || quickAskBusy) return;

      setBusy(true);
      input.value = '';

      if (quickAskHistory.length > 0 || !displayLabel) {
        const userTextShown = displayLabel || cleanPrompt;
        const userRow = document.createElement('div');
        userRow.className = 'qa-user-row';

        const userChip = document.createElement('div');
        userChip.className = 'qa-user-bubble';
        userChip.textContent = userTextShown;

        const uCopy = document.createElement('button');
        uCopy.type = 'button';
        uCopy.className = 'qa-user-copy';
        uCopy.title = 'نسخ رسالتك';
        uCopy.setAttribute('aria-label', 'نسخ رسالتك');
        uCopy.appendChild(createCopyIcon(11));
        const uLbl = document.createElement('span');
        uLbl.textContent = 'نسخ';
        uCopy.appendChild(uLbl);

        uCopy.addEventListener('click', async () => {
          try {
            if (!await copyQuickAskText(userTextShown)) return;
            uCopy.classList.add('copied');
            uCopy.textContent = '';
            uCopy.appendChild(createCheckIcon(11));
            const okSpan = document.createElement('span');
            okSpan.textContent = 'تم النسخ';
            uCopy.appendChild(okSpan);
            setTimeout(() => {
              uCopy.classList.remove('copied');
              uCopy.textContent = '';
              uCopy.appendChild(createCopyIcon(11));
              const resetSpan = document.createElement('span');
              resetSpan.textContent = 'نسخ';
              uCopy.appendChild(resetSpan);
            }, 1500);
          } catch (_) {}
        });

        userRow.appendChild(userChip);
        userRow.appendChild(uCopy);
        thread.appendChild(userRow);
      }

      const loader = document.createElement('div');
      loader.className = 'qa-loader';
      const dots = document.createElement('div');
      dots.className = 'qa-dots';
      dots.appendChild(document.createElement('span'));
      dots.appendChild(document.createElement('span'));
      dots.appendChild(document.createElement('span'));
      const loadText = document.createElement('span');
      loadText.textContent = 'جاري التحليل...';
      loader.appendChild(dots);
      loader.appendChild(loadText);
      thread.appendChild(loader);
      body.scrollTop = body.scrollHeight;

      try {
        const res = await chrome.runtime.sendMessage({
          type: 'QUICK_ASK_QUERY',
          prompt: cleanPrompt,
          selectedText,
          history: quickAskHistory
        });

        loader.remove();

        if (!res || res.aborted) {
          setBusy(false);
          return;
        }

        if (!res.ok) {
          const errBox = document.createElement('div');
          errBox.className = 'qa-error';
          errBox.textContent = res.error || 'تعذّر الحصول على إجابة.';
          thread.appendChild(errBox);
        } else {
          // Record history for follow-up questions
          if (quickAskHistory.length === 0) {
            quickAskHistory.push({
              role: 'user',
              text: `${cleanPrompt}\n\n<selected_text>\n${selectedText.slice(0, 6000)}\n</selected_text>`
            });
          } else {
            quickAskHistory.push({ role: 'user', text: cleanPrompt });
          }
          quickAskHistory.push({ role: 'model', text: res.answer });

          const answerBox = document.createElement('div');
          answerBox.className = 'qa-answer-box';

          const contentDiv = document.createElement('div');
          contentDiv.className = 'qa-answer-content';
          renderSafeMarkdown(contentDiv, res.answer);

          const ansFooter = document.createElement('div');
          ansFooter.className = 'qa-answer-footer';

          const durSpan = document.createElement('span');
          durSpan.className = 'qa-duration';
          const secs = ((Number(res.durationMs) || 0) / 1000).toFixed(1);
          durSpan.textContent = `⏱ ${secs} ث`;
          ansFooter.appendChild(durSpan);

          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'qa-copy-btn';
          copyBtn.appendChild(createCopyIcon(13));
          const copySpan = document.createElement('span');
          copySpan.textContent = 'نسخ الرد';
          copyBtn.appendChild(copySpan);

          copyBtn.addEventListener('click', async () => {
            try {
              if (!await copyQuickAskText(res.answer)) return;
              copyBtn.classList.add('copied');
              copyBtn.textContent = '';
              copyBtn.appendChild(createCheckIcon(13));
              const okSpan = document.createElement('span');
              okSpan.textContent = 'تم النسخ';
              copyBtn.appendChild(okSpan);
              setTimeout(() => {
                copyBtn.classList.remove('copied');
                copyBtn.textContent = '';
                copyBtn.appendChild(createCopyIcon(13));
                const origSpan = document.createElement('span');
                origSpan.textContent = 'نسخ الرد';
                copyBtn.appendChild(origSpan);
              }, 1600);
            } catch (_) {}
          });

          ansFooter.appendChild(copyBtn);
          answerBox.appendChild(contentDiv);
          answerBox.appendChild(ansFooter);
          thread.appendChild(answerBox);

          input.placeholder = 'اطرح سؤال متابعة...';
        }
      } catch (_) {
        loader.remove();
        const errBox = document.createElement('div');
        errBox.className = 'qa-error';
        errBox.textContent = 'تعذّر الاتصال بإضافة Nova. جرّب إعادة تحميل الصفحة.';
        thread.appendChild(errBox);
      } finally {
        setBusy(false);
        body.scrollTop = body.scrollHeight;
        if (quickModalBackdrop) input.focus();
      }
    };

    sendBtn.addEventListener('click', () => submitQuickQuestion(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitQuickQuestion(input.value);
      }
    });

    inputWrap.appendChild(input);
    inputWrap.appendChild(sendBtn);
    footer.appendChild(inputWrap);

    modal.appendChild(header);
    modal.appendChild(body);
    modal.appendChild(footer);
    backdrop.appendChild(modal);

    // Click outside modal to close
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) {
        closeQuickAskModal();
      }
    });

    shadowRoot.appendChild(backdrop);
    quickModalBackdrop = backdrop;
    setTimeout(() => input.focus(), 60);
  }

  // Global selection & keyboard listeners for Floating Quick Ask
  let selectionTimer = null;

  function notifySidePanelSelection(text) {
    try {
      chrome.runtime.sendMessage({
        type: 'PAGE_SELECTION_UPDATED',
        text: String(text || '').slice(0, 4000)
      }).catch(() => {});
    } catch (_) {}
  }

  function evaluateSelection() {
    if (quickModalBackdrop) return;

    const activeEl = document.activeElement;
    if (activeEl && activeEl.tagName === 'INPUT' && (activeEl.type || '').toLowerCase() === 'password') {
      hideFloatingBadge();
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideFloatingBadge();
      return;
    }

    const text = extractMathAwareSelection(sel);
    if (text.length <= 2) {
      hideFloatingBadge();
      return;
    }

    // Selection stays local until the user explicitly asks through Quick Ask.
    refreshQuickAskPreference();

    if (!quickAskEnabled) return;

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideFloatingBadge();
      return;
    }

    showFloatingBadge(rect, text.slice(0, 6000));
  }

  document.addEventListener('mouseup', (e) => {
    // Ignore events originating on our own shadow host
    if (e.target && e.target.tagName === 'NOVA-UI-HOST') return;
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(evaluateSelection, 80);
  });

  document.addEventListener('keyup', (e) => {
    if (e.key === 'Escape') {
      if (quickModalBackdrop) {
        closeQuickAskModal();
      } else {
        hideFloatingBadge();
      }
      return;
    }
    if (e.shiftKey || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(evaluateSelection, 120);
    }
  });

  document.addEventListener('mousedown', (e) => {
    if (e.target && e.target.tagName === 'NOVA-UI-HOST') return;
    if (quickBadgeEl) {
      hideFloatingBadge();
    }
  });

  window.addEventListener('scroll', () => {
    if (quickBadgeEl) hideFloatingBadge();
  }, { passive: true });

  // =========================================================================
  // 5b. Interactive Screen-Area Crop Selector (Shadow DOM)
  // =========================================================================

  let activeCropCleanup = null;

  function beginInteractiveAreaCrop() {
    return new Promise((resolve) => {
      if (activeCropCleanup) {
        activeCropCleanup({ ok: false, cancelled: true });
      }

      ensureShadowHost();
      hideFloatingBadge();

      const overlay = document.createElement('div');
      overlay.className = 'nova-crop-overlay';

      const hint = document.createElement('div');
      hint.className = 'nova-crop-hint';
      hint.textContent = '✂️ اسحب بالماوس لتحديد الجزء المطلوب تصويره • اضغط Esc للإلغاء';
      overlay.appendChild(hint);

      const rectEl = document.createElement('div');
      rectEl.className = 'nova-crop-rect';
      const sizeBadge = document.createElement('span');
      sizeBadge.className = 'nova-crop-size';
      rectEl.appendChild(sizeBadge);
      overlay.appendChild(rectEl);

      let dragging = false;
      let startX = 0;
      let startY = 0;
      let curRect = null;

      const finish = (result) => {
        if (!activeCropCleanup) return;
        activeCropCleanup = null;
        window.removeEventListener('keydown', onKeyDown, true);
        overlay.remove();
        requestAnimationFrame(() => resolve(result));
      };

      activeCropCleanup = finish;

      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish({ ok: false, cancelled: true });
        }
      };
      window.addEventListener('keydown', onKeyDown, true);

      overlay.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        finish({ ok: false, cancelled: true });
      });

      overlay.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        curRect = null;
        startX = e.clientX;
        startY = e.clientY;
        overlay.classList.add('dragging');
        rectEl.style.display = 'block';
        rectEl.style.left = `${startX}px`;
        rectEl.style.top = `${startY}px`;
        rectEl.style.width = '0px';
        rectEl.style.height = '0px';
      });

      overlay.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        e.preventDefault();
        const x = Math.max(0, Math.min(e.clientX, window.innerWidth));
        const y = Math.max(0, Math.min(e.clientY, window.innerHeight));
        const left = Math.min(startX, x);
        const top = Math.min(startY, y);
        const width = Math.abs(x - startX);
        const height = Math.abs(y - startY);
        curRect = { x: left, y: top, width, height };
        rectEl.style.left = `${left}px`;
        rectEl.style.top = `${top}px`;
        rectEl.style.width = `${width}px`;
        rectEl.style.height = `${height}px`;
        sizeBadge.textContent = `${Math.round(width)} × ${Math.round(height)}`;
      });

      overlay.addEventListener('mouseup', (e) => {
        if (!dragging) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = false;
        if (!curRect || curRect.width < 14 || curRect.height < 14) {
          finish({ ok: false, cancelled: true });
          return;
        }
        finish({
          ok: true,
          rect: {
            ...curRect,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            dpr: window.devicePixelRatio || 1
          }
        });
      });

      shadowRoot.appendChild(overlay);
    });
  }

  // =========================================================================
  // 6. Content Script Message Listener
  // =========================================================================

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender?.id !== chrome.runtime.id || !message || !message.type) return false;

    try {
      switch (message.type) {
        case 'PING':
          sendResponse({ ok: true });
          return false;

        case 'GET_CURRENT_SELECTION': {
          const activeEl = document.activeElement;
          if (activeEl && activeEl.tagName === 'INPUT' && (activeEl.type || '').toLowerCase() === 'password') {
            sendResponse({ ok: true, text: '' });
            return false;
          }
          const sel = window.getSelection();
          const text = sel && !sel.isCollapsed ? extractMathAwareSelection(sel).slice(0, 4000) : '';
          sendResponse({ ok: true, text: text.length > 2 ? text : '' });
          return false;
        }

        case 'GET_PAGE_CONTENT':
          sendResponse(extractPageContent());
          return false;

        case 'SCAN_INTERACTIVE_ELEMENTS':
          sendResponse(scanInteractiveElements(message.offset || 0));
          return false;

        case 'SCAN_QUESTION_VISUALS':
          sendResponse(scanQuestionVisuals(message.offset || 0));
          return false;

        case 'READ_SELECT_OPTIONS':
          sendResponse(readSelectOptions(message.id, message.offset));
          return false;

        case 'POSITION_VISUAL_CONTEXT':
          sendResponse(positionVisualContext(message.id, Number.isInteger(message.figureIndex) ? message.figureIndex : -1, !!message.scopedOnly));
          return false;

        case 'READ_QUESTION_FIGURE':
          sendResponse(readQuestionFigure(message.id, Number(message.figureIndex)));
          return false;

        case 'RESTORE_VISUAL_SCROLL':
          if (Number.isFinite(message.x) && Number.isFinite(message.y)) window.scrollTo({ left: message.x, top: message.y, behavior: 'instant' });
          sendResponse({ ok: true });
          return false;

        case 'PREPARE_AGENT_ACTION':
          sendResponse(prepareAgentAction(message));
          return false;

        case 'EXECUTE_PREPARED_ACTION': {
          const result = executePreparedAction(message);
          if (result && typeof result.then === 'function') {
            result.then(sendResponse, error => sendResponse({ ok: false, error: error.message || 'تعذّر تنفيذ الاختيار.' }));
            return true;
          }
          sendResponse(result);
          return false;
        }

        case 'DISCARD_PREPARED_ACTION':
          preparedActions.delete(String(message.token || ''));
          sendResponse({ ok: true });
          return false;

        case 'SCROLL_PAGE':
          sendResponse(handleScrollPage(message));
          return false;

        case 'CLEAR_HIGHLIGHTS':
          setSafetyTargetHighlight(null, false);
          if (highlightLayer) highlightLayer.textContent = '';
          sendResponse({ ok: true });
          return false;

        case 'BEGIN_AREA_CROP':
          beginInteractiveAreaCrop().then((res) => sendResponse(res));
          return true;

        case 'CANCEL_AREA_CROP':
          if (activeCropCleanup) {
            activeCropCleanup({ ok: false, cancelled: true });
          }
          sendResponse({ ok: true });
          return false;

        default:
          return false;
      }
    } catch (err) {
      sendResponse({ ok: false, error: err && err.message ? err.message : 'خطأ في تنفيذ الأمر داخل الصفحة.' });
      return false;
    }
  });
}
