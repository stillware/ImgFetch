/*
 * ImgFetch - smart image downloader
 * Copyright (C) 2026 Stillware
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
/**
 * ImgFetch, content/scanner.js
 * Runs in the page (ISOLATED world). Exposes window.__imgfetch:
 *   scanPage(options)        -> { images:[...], pageTitle, pageHost, pageUrl,
 *                                 count, droppedBySize, droppedByRelevance, deduped, droppedTooLarge }
 *   findBestSource(srcUrl)   -> { url, width, height, confidence, kind }
 *   getImageInfo(srcUrl)     -> { ... } | null
 *
 * Classic script (not a module): content scripts injected via
 * chrome.scripting cannot use ES module imports, so the small helpers it
 * needs are intentionally duplicated here in page-safe form.
 */
(() => {
  'use strict';
  if (window.__imgfetch && window.__imgfetch.__v === 2) return; // bump on scanner changes: a stale injected copy in an old tab must never block the updated scanner

  // L12: scanner discovery cap for data: URLs (2 MB). Scan results travel
  // through extension messaging, keep them small. The download path allows
  // more (DATA_URL_DOWNLOAD_MAX_DECODED in core/urls.js); the limits differ
  // by path.
  const SCAN_DATA_URL_MAX = 2_000_000;

  // Count of data: image URLs dropped by the discovery cap in absUrl, so a
  // scan can report them (droppedTooLarge) instead of silently skipping
  // them. Reset at the start of each scanPage call; one content-script
  // instance serves one frame, and scans in a frame run one at a time.
  let absUrlTooLargeDrops = 0;

  const LAZY_ATTRS = [
    'data-src', 'data-original', 'data-lazy-src', 'data-lazysrc',
    'data-srcset', 'data-image', 'data-full', 'data-full-src',
    'data-hi-res', 'data-large', 'data-large-src', 'data-zoom-image',
    'data-original-src', 'data-master', 'data-raw-src',
  ];
  const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp|svg|ico|tiff?)(\?|#|$)/i;

  function absUrl(raw, base) {
    if (typeof raw !== 'string') return null;
    const value = raw.trim();
    if (!value) return null;
    // Data: image URLs have their own discovery cap (SCAN_DATA_URL_MAX, 2 MB)
    // below, so the 8,192-char cap for http(s) URLs must not drop them first.
    if (value.length > 8192 && !/^data:image\//i.test(value.slice(0, 64))) return null;
    try {
      const u = new URL(value, base || document.baseURI);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        if (u.username || u.password) return null;
        u.hash = '';
        return u.toString();
      }
      if (u.protocol === 'data:' && /^data:image\//i.test(value.slice(0, 64))) {
        // L12: scanner discovery cap (2 MB), see DATA_URL_DOWNLOAD_MAX_DECODED
        // in core/urls.js for why the download path allows more.
        if (value.length > SCAN_DATA_URL_MAX) {
          absUrlTooLargeDrops += 1;
          return null;
        }
        return value;
      }
      // blob: URLs are how GIF-heavy sites (Giphy, Tenor, editors) serve
      // media. They only resolve inside the page, so the service worker
      // converts them to data URLs (in-page) before downloading.
      if (u.protocol === 'blob:') return u.toString();
    } catch {
      /* ignore */
    }
    return null;
  }

  function parseSrcset(srcset) {
    const out = [];
    if (typeof srcset !== 'string') return out;
    for (const part of srcset.split(',')) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      let kind = 'none';
      let value = 0;
      if (tokens[1]) {
        const m = /^(\d+(?:\.\d+)?)(w|x)$/.exec(tokens[1]);
        if (m) {
          kind = m[2];
          value = parseFloat(m[1]);
        }
      }
      out.push({ url: tokens[0], kind, value });
    }
    return out;
  }

  /** Largest entry of a srcset value (for lazy data-srcset fallbacks). */
  function bestOfSrcset(srcset) {
    let best = null;
    for (const entry of parseSrcset(srcset)) {
      const url = absUrl(entry.url);
      if (!url) continue;
      if (!best || (entry.kind === 'w' && entry.value > (best.value || 0))) {
        best = { url, kind: entry.kind, value: entry.value };
      }
    }
    return best ? best.url : null;
  }

  /** True when an <img> src is just a lazy placeholder, not the real image. */
  function isPlaceholderSrc(el, src) {
    if (!src) return true;
    if (src.startsWith('data:') && src.length < 2048) return true;
    if ((el.naturalWidth || 0) <= 2 && (el.loading === 'lazy' || LAZY_ATTRS.some((a) => el.hasAttribute(a)))) {
      return true;
    }
    return false;
  }

  /**
   * Evidence-backed candidate sources for one <img> element.
   * Returns [{ url, kind, hintW, hintH }]: the live currentSrc, the src
   * attribute, srcset entries ('w' descriptors carry genuine width
   * evidence as hintW), <picture>/<source> srcsets, and supported
   * lazy-load attributes. Inline data: URLs are skipped as alternates,
   * the record's own src already carries the current one, and shipping
   * megabyte data URLs per candidate would blow up extension messaging.
   * Nothing is invented: no URL-pattern guessing, every candidate comes
   * from the element itself. Never throws (scan wraps it anyway).
   */
  function candidatesForImg(img) {
    const out = [];
    const seen = new Set();
    const push = (rawUrl, kind, hintW, hintH) => {
      let url = null;
      try {
        url = absUrl(rawUrl);
      } catch {
        return;
      }
      if (!url || seen.has(url)) return;
      // data: alternates are inline already, the record src covers them.
      if (url.startsWith('data:')) return;
      seen.add(url);
      out.push({ url, kind, hintW: hintW || 0, hintH: hintH || 0 });
    };
    if (!img || typeof img.getAttribute !== 'function') return out;

    // 1) the live source the browser actually picked + the src attribute.
    try {
      const current = img.currentSrc || img.src || '';
      push(current, 'current');
      const srcAttr = img.getAttribute('src') || '';
      if (srcAttr && srcAttr !== current) push(srcAttr, 'src');
    } catch {
      /* ignore */
    }

    // 2) the img's own srcset + 3) <picture>/<source> srcsets.
    const pushSrcset = (value, kind) => {
      try {
        for (const entry of parseSrcset(value)) {
          if (entry.kind === 'w') push(entry.url, kind, Math.round(entry.value), 0);
          else push(entry.url, kind, 0, 0);
        }
      } catch {
        /* ignore malformed srcset */
      }
    };
    try {
      pushSrcset(img.getAttribute('srcset') || '', 'srcset');
      const parent = img.parentElement;
      if (parent && parent.tagName === 'PICTURE') {
        const sources = parent.querySelectorAll('source');
        for (const s of sources) {
          if (!s || typeof s.getAttribute !== 'function') continue;
          pushSrcset(s.getAttribute('srcset') || '', 'picture');
          const sSrc = s.getAttribute('src');
          if (sSrc) push(sSrc, 'picture');
        }
      }
    } catch {
      /* ignore */
    }

    // 4) lazy-load attributes, the real (often larger) URL hides here.
    try {
      for (const attr of LAZY_ATTRS) {
        const v = img.getAttribute(attr);
        if (!v) continue;
        if (attr === 'data-srcset') pushSrcset(v, 'lazy-srcset');
        else push(v, 'lazy');
      }
    } catch {
      /* ignore */
    }
    return out.slice(0, 24);
  }

  /**
   * Rank probed sources best-first by genuine measured area.
   * measured: [{ url, width, height }], only images that actually loaded
   * (probe() returns null for failures/timeouts, so they never appear).
   * normalized: the current source URL, preferred on exact ties so a
   * byte-identical alternate doesn't cause a pointless re-download.
   * Never invents dimensions, never upscales: unmeasured URLs are simply
   * absent, and callers fall back to the current source.
   */
  function rankMeasured(measured, normalized) {
    const list = (Array.isArray(measured) ? measured : [])
      .filter((m) => m && typeof m.url === 'string'
        && Number.isFinite(m.width) && Number.isFinite(m.height)
        && m.width > 0 && m.height > 0)
      .map((m) => ({ url: m.url, width: m.width, height: m.height }));
    const seen = new Set();
    const uniq = [];
    for (const m of list) {
      if (seen.has(m.url)) continue;
      seen.add(m.url);
      uniq.push(m);
    }
    uniq.sort((a, b) => {
      const byArea = (b.width * b.height) - (a.width * a.height);
      if (byArea !== 0) return byArea;
      if (a.url === normalized) return -1;
      if (b.url === normalized) return 1;
      return 0;
    });
    // Format preservation (2026-10-12): a right-clicked GIF must stay a GIF,
    // Smart Download picks the best source IN THE CLICKED FORMAT, not a
    // "better" WebP. Same-format candidates keep their area order; other
    // formats follow as fallback when nothing same-format validated.
    const clickedExt = extOfUrl(normalized);
    if (clickedExt) {
      const same = [];
      const other = [];
      for (const m of uniq) {
        (extOfUrl(m.url) === clickedExt ? same : other).push(m);
      }
      if (same.length > 0) return [...same, ...other];
    }
    return uniq;
  }

  /** Extension of a URL's path (mirrors core/urls getExtensionFromUrl). */
  function extOfUrl(raw) {
    try {
      // All ranked URLs are absolute (via absUrl); no base needed, which
      // also keeps this working in non-DOM test harnesses.
      const u = new URL(String(raw || ''));
      const last = (u.pathname.split('/').pop() || '');
      const dot = last.lastIndexOf('.');
      if (dot > 0 && dot < last.length - 1) {
        const ext = last.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
        if (/^(jpg|jpeg|png|gif|webp|avif|bmp|svg|ico)$/.test(ext)) {
          return ext === 'jpeg' ? 'jpg' : ext;
        }
      }
    } catch {
      /* ignore */
    }
    return '';
  }

  /** querySelectorAll that pierces open shadow roots (missed images often
   *  live inside web components). Closed shadow roots stay unreachable. */
  function queryAllDeep(selector) {
    const out = [];
    const visit = (root) => {
      const found = root.querySelectorAll(selector);
      for (let k = 0; k < found.length; k += 1) out.push(found[k]);
      const hosts = root.querySelectorAll('*');
      for (let k = 0; k < hosts.length; k += 1) {
        if (hosts[k].shadowRoot) visit(hosts[k].shadowRoot);
      }
    };
    visit(document);
    return out;
  }

  function extFromUrl(url) {
    if (!url) return '';
    if (url.startsWith('data:')) {
      const m = /^data:image\/([a-z0-9+.-]+)/i.exec(url);
      return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : '';
    }
    const m = IMAGE_EXT_RE.exec(url);
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : '';
  }

  function filenameFromUrl(url) {
    if (!url || url.startsWith('data:')) return 'image';
    try {
      const path = new URL(url).pathname;
      const last = decodeURIComponent(path.split('/').pop() || '').split('?')[0];
      return last || 'image';
    } catch {
      return 'image';
    }
  }

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  /* ---------------------------------------------------------------- */
  /* Relevance scoring: separate real content images from website UI   */
  /* chrome (logos, nav icons, buttons, pixels, favicons, sprites).   */
  /* Multi-signal, no single rule decides, nothing is site-specific, */
  /* SVGs and small images are never excluded as whole categories.    */
  /* ---------------------------------------------------------------- */

  // Set true while developing to log every dropped candidate and why.
  // Production keeps it off: only console.debug, never console.log.
  const SCAN_DEBUG = false;

  const UI_CLASS_RE = /(^|[-_])(icon|icons|sprite|sprites|logo|badge|badges|favicon|emoji|avatar|glyph|chevron|caret|spinner|loader|placeholder|toolbar|breadcrumb|pagination|profile)([-_]|$)/i;
  const UI_URL_RE = /(^|[/_?#.-])(icon|icons|sprite|sprites|logo|emoji|badge|badges|avatar|favicon)([/_?#.-]|$)/i;
  const TRACKING_URL_RE = /(^|[/_?#.-])(pixel|beacon|tracking|spacer|blank|1x1|clear\.gif|dot\.gif)([/_?#.-]|$)/i;
  const CONTENT_URL_RE = /(^|[/_?#.-])(photo|photos|image|images|img|media|upload|uploads|content|picture|pictures|full|large|original|hero|banner)([/_?#.-]|$)/i;
  const UI_CONTAINER_SEL = 'header,nav,footer,[role="banner"],[role="navigation"],[role="contentinfo"],[role="search"],[role="toolbar"],[role="menu"],[role="menubar"],[role="tablist"],[role="tree"],[role="listbox"]';
  const CONTENT_CONTAINER_SEL = 'main,article,figure,[role="main"]';

  function uiClassHit(el) {
    // Tested separately: a trailing join space would break the $ anchor
    // (class="avatar" must match). CamelCase names (avatarImage,
    // siteLogo, iconButton) are split first so their interface token
    // is seen too; they used to slip past the [-_] boundaries (1.4.0).
    const splitCamel = (v) => String(v || '')
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2');
    try {
      const cls = splitCamel(el.getAttribute('class'));
      const id = splitCamel(el.getAttribute('id'));
      return UI_CLASS_RE.test(cls) || UI_CLASS_RE.test(id);
    } catch {
      return false;
    }
  }

  /**
   * Score a candidate. c: { el, kind, url, renderedW/H, naturalW/H, alt,
   * format }. kind: img|poster|background|input|object|svg|canvas|
   * meta-image|favicon. Returns { score, keep, reasons }.
   */
  function relevanceOf(c, occurrences) {
    const reasons = [];
    const dbg = (pts, why) => {
      if (SCAN_DEBUG) reasons.push(`${pts > 0 ? '+' : ''}${pts} ${why}`);
    };
    // The page's chosen representative image (og:image / twitter:image):
    // always meaningful, no layout info available.
    if (c.kind === 'meta-image') return { score: 3, keep: true, reasons: ['og-image'] };
    if (c.kind === 'favicon') return { score: -100, keep: false, reasons: ['favicon'] };
    if (c.kind === 'input') return { score: -100, keep: false, reasons: ['form-button'] };

    const rw = c.renderedW || 0;
    const rh = c.renderedH || 0;
    const longest = Math.max(rw, rh);
    const nLongest = Math.max(c.naturalW || 0, c.naturalH || 0);
    const url = c.url || '';

    // --- hard excludes ---
    // A 0x0 box is only "invisible" when the image isn't a pending lazy
    // load, dimension-less lazy <img> tags are "unknown size", not hidden.
    if (c.el && longest <= 0 && !c.fromLazy) {
      return { score: -100, keep: false, reasons: ['invisible'] };
    }
    if (c.el) {
      try {
        const cs = getComputedStyle(c.el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0)) {
          return { score: -100, keep: false, reasons: ['hidden-style'] };
        }
      } catch {
        /* ignore */
      }
    }
    // Tracking pixels: tiny on screen AND tiny in bytes (never a lazy load).
    if (!c.fromLazy && longest <= 8 && nLongest <= 8) {
      return { score: -100, keep: false, reasons: ['tracking-pixel'] };
    }

    let s = 0;
    const add = (pts, why) => {
      s += pts;
      dbg(pts, why);
    };

    // Suspicious URL ≠ verdict on its own (a blog post about "order
    // tracking" is legit), a strong penalty, not a hard exclude.
    if (TRACKING_URL_RE.test(url)) add(-4, 'tracking-url');

    // --- size signals (bands, not a single cutoff) ---
    // An unmeasured lazy image scores 0 here (unknown size, not tiny).
    if (longest <= 0 && c.fromLazy) dbg(0, 'lazy-unmeasured');
    else if (longest >= 300) add(4, 'rendered>=300');
    else if (longest >= 150) add(3, 'rendered>=150');
    else if (longest >= 80) add(2, 'rendered>=80');
    else if (longest >= 40) add(1, 'rendered>=40');
    else if (longest >= 24) add(-1, 'rendered<40');
    else add(-3, 'rendered<24');

    if (nLongest >= 600) add(2, 'natural>=600');
    else if (nLongest >= 300) add(1, 'natural>=300');

    // Inline SVG: tiny ones are UI icons, large ones are legit artwork,
    // never exclude the whole category.
    if (c.kind === 'svg') {
      if (longest <= 48) add(-6, 'tiny-inline-svg');
      else add(1, 'large-inline-svg');
    } else if (c.format === 'svg' && longest <= 48) {
      add(-4, 'tiny-svg-file');
    }

    // --- DOM context signals ---
    if (c.el) {
      try {
        if (c.el.closest(UI_CONTAINER_SEL)) add(-3, 'ui-container');
        if (c.el.closest(CONTENT_CONTAINER_SEL)) add(2, 'content-container');
        if (c.el.closest('button')) add(-3, 'inside-button');
        if (uiClassHit(c.el)) add(-3, 'ui-class');
      } catch {
        /* ignore */
      }
    }

    // --- content signals ---
    if (c.alt && c.alt.trim().length > 2) add(1, 'has-alt');
    if (CONTENT_URL_RE.test(url)) add(1, 'content-url');
    if (UI_URL_RE.test(url)) add(-2, 'ui-url');

    // --- 1.4.0 interface signals the score used to miss ---
    // Decorative by the page's own declaration: aria-hidden, or a
    // presentation/none role. Small ones are interface chrome; a large
    // aria-hidden image can be a carousel duplicate of real content,
    // so it is only penalised, not excluded.
    if (c.el) {
      try {
        const role = String(c.el.getAttribute('role') || '').toLowerCase();
        const decorative = role === 'presentation' || role === 'none'
          || !!c.el.closest('[aria-hidden="true"]');
        if (decorative) add(longest <= 96 ? -6 : -2, 'decorative');
        // A small image inside a link/tab/menu item with no meaningful
        // alt text is a control glyph, not content. A linked product
        // thumbnail describes itself in alt and is untouched, as is
        // anything over 64px.
        if (longest > 0 && longest <= 64 && !(c.alt && c.alt.trim().length > 2)
          && c.el.closest('a,[role="link"],[role="tab"],[role="menuitem"],[role="option"]')) {
          add(-3, 'small-in-control');
        }
      } catch {
        /* ignore */
      }
    }
    // Small CSS backgrounds are sprites/icons/textures, not content
    // photos (a genuine hero background is far larger than 64px).
    if (c.kind === 'background' && longest > 0 && longest <= 64) add(-4, 'small-background');
    // Tiny in BOTH natural and rendered size: emoji, glyphs, spacers.
    // A genuine small photo usually has a larger natural size behind
    // its thumbnail, and that case is untouched.
    if (nLongest > 0 && nLongest < 48 && longest > 0 && longest < 64) add(-3, 'tiny-natural');
    // Thin strips (dividers, rules, banner slivers), never panoramas:
    // those are tall enough in absolute terms.
    if (rw > 0 && rh > 0 && Math.min(rw, rh) <= 20 && longest <= 800
      && Math.max(rw, rh) / Math.min(rw, rh) >= 10) {
      add(-10, 'thin-strip');
    }

    // --- repetition: the same asset stamped across the page is UI chrome ---
    // scanPage passes the count it already keyed during collection
    // (occurrenceCount); direct callers may still pass the map, whose
    // lookup lowercases the URL (a large copy for data: URLs).
    const occ = (typeof c.occurrenceCount === 'number'
      ? c.occurrenceCount
      : occurrences.get(url.toLowerCase())) || 1;
    if (occ >= 6) add(-4, `repeated-x${occ}`);
    else if (occ >= 3) add(-2, `repeated-x${occ}`);

    // Keep threshold: a small image (<=64px rendered) needs a clearly
    // positive score, not merely a non-negative one. Boundary cases
    // like a 40px comment avatar inside <main> (score 0) are interface
    // assets; a genuine small photo with real content signals scores
    // 2+ and stays. opts.keepSmall (the user explicitly asking for
    // small images) restores the plain threshold; hard excludes above
    // (tracking pixels, hidden, favicons, form buttons) still apply.
    const keepSmall = !!(c.keepSmall || (arguments[2] && arguments[2].keepSmall));
    const keep = s >= 0 && (keepSmall || longest <= 0 || longest > 64 || s >= 2);
    return { score: s, keep, reasons };
  }

  /**
   * M1: probing is an extension-initiated request, so a candidate on
   * a private-network host is never probed unless the page itself is
   * on that same host. Compact local copy of the core/urls.js rule
   * (content scripts cannot import); the worker re-checks every
   * returned candidate with the canonical guard regardless.
   */
  function isPrivateProbeUrl(url) {
    let u;
    try {
      u = new URL(url, location.href);
    } catch {
      return true;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.username || u.password) return true;
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (h === location.hostname.toLowerCase()) return false;
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')
      || h.endsWith('.internal') || h.endsWith('.lan')
      || h.endsWith('.home.arpa')) return true;
    const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
    if (v4) {
      const a = Number(v4[1]);
      const b = Number(v4[2]);
      return a === 10 || a === 127 || a === 0
        || (a === 172 && b >= 16 && b <= 31)
        || (a === 192 && b === 168)
        || (a === 169 && b === 254)
        || (a === 100 && b >= 64 && b <= 127);
    }
    if (h.startsWith('[')) {
      const inner = h.slice(1, -1);
      return inner === '::1' || inner === '::'
        || /^f[cd][0-9a-f]{2}:/.test(inner)
        || /^fe[89ab][0-9a-f]:/.test(inner)
        || /^::ffff:(?:10|127|0|192\.168|169\.254)\./.test(inner);
    }
    return !h.includes('.');
  }

  /** Load a URL as an image to measure it. Never throws. */
  const lastProbeByHost = new Map();
  const PROBE_HOST_GAP_MS = 150; // M4: per-host throttle, don't hammer one server
  function probe(url, timeoutMs) {
    if (isPrivateProbeUrl(url)) return Promise.resolve(null); // M1
    return new Promise((resolve) => {
      let done = false;
      const finish = (result) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(result);
      };
      const timer = setTimeout(() => finish(null), timeoutMs || 5000);
      const run = () => {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.onload = () => finish(
          img.naturalWidth > 0
            ? { url, width: img.naturalWidth, height: img.naturalHeight }
            : null,
        );
        img.onerror = () => finish(null);
        img.src = url;
      };
      try {
        const host = new URL(url).hostname;
        const last = lastProbeByHost.get(host) || 0;
        const wait = PROBE_HOST_GAP_MS - (Date.now() - last);
        lastProbeByHost.set(host, Date.now() + Math.max(0, wait));
        if (wait > 0) {
          setTimeout(run, wait);
        } else {
          run();
        }
      } catch {
        run();
      }
    });
  }

  async function probeAll(urls, concurrency, timeoutMs) {
    const results = [];
    const list = [...new Set(urls)];
    for (let i = 0; i < list.length; i += concurrency) {
      const batch = await Promise.all(
        list.slice(i, i + concurrency).map((u) => probe(u, timeoutMs)),
      );
      for (const r of batch) if (r) results.push(r);
    }
    return results;
  }

  async function findBestSource(srcUrl, opts) {
    const wantOriginal = opts && opts.original === true;
    const normalized = absUrl(srcUrl);
    if (!normalized) return null;

    let img = null;
    for (const el of document.images) {
      const cur = absUrl(el.currentSrc || el.src);
      if (cur === normalized) {
        img = el;
        break;
      }
    }

    let candidates = [];
    if (img) {
      candidates = candidatesForImg(img);
    } else {
      // M4: no URL-pattern guessing without evidence, probe the
      // current source only when the element itself wasn't found.
      candidates = [{ url: normalized, kind: 'current', hintW: 0, hintH: 0 }];
    }

    // Order probes: srcset 'w' descriptors largest-first so validation
    // budget is spent on the most promising candidates.
    candidates.sort((a, b) => (b.hintW || 0) - (a.hintW || 0));
    const toProbe = candidates.slice(0, 12).map((c) => c.url);
    const measured = await probeAll(toProbe, 6, 4000);
    const measuredByUrl = new Map(measured.map((m) => [m.url, m]));

    const ranked = rankMeasured(measured, normalized);
    const currentMeasured = measuredByUrl.get(normalized);

    if (wantOriginal) {
      const best = ranked[0];
      if (best) {
        return {
          url: best.url,
          width: best.width,
          height: best.height,
          confidence: 'high',
          validated: true,
          kind: 'original',
        };
      }
      return {
        url: normalized,
        width: currentMeasured ? currentMeasured.width : 0,
        height: currentMeasured ? currentMeasured.height : 0,
        confidence: 'low',
        validated: !!currentMeasured,
        kind: 'original-fallback',
      };
    }

    const best = ranked[0];
    if (!best) {
      return {
        url: normalized, width: 0, height: 0, confidence: 'low', validated: false, kind: 'current',
      };
    }
    let confidence = 'high';
    if (currentMeasured && best.width * best.height < currentMeasured.width * currentMeasured.height) {
      confidence = 'medium';
    } else if (best.url !== normalized && !measuredByUrl.has(best.url)) {
      confidence = 'medium';
    }
    return {
      url: best.url,
      width: best.width,
      height: best.height,
      confidence,
      validated: true,
      kind: 'best',
    };
  }

  /**
   * Ranked, validated sources for a URL, the Smart Download engine's input.
   * Returns [{ url, width, height }] best-first. Only genuinely loadable
   * images are returned; nothing is guessed from URL patterns alone.
   */
  /**
   * M4: ranked, validated sources. Accepts scan-time candidates (computed
   * in one in-page pass during scanPage) so downloads don't need a second
   * in-page discovery round-trip. Only evidence-based candidates are
   * probed, never guessed URL patterns.
   */
  async function findRankedSources(srcUrl, precomputed) {
    const normalized = absUrl(srcUrl);
    if (!normalized) return [];
    let candidates;
    if (Array.isArray(precomputed) && precomputed.length) {
      candidates = precomputed
        .map((c) => ({ url: absUrl(c.u), kind: c.k || 'scan', hintW: c.w || 0, hintH: 0 }))
        .filter((c) => c.url);
      if (!candidates.some((c) => c.url === normalized)) {
        candidates.unshift({ url: normalized, kind: 'current', hintW: 0, hintH: 0 });
      }
    } else {
      let img = null;
      for (const el of document.images) {
        if (absUrl(el.currentSrc || el.src) === normalized) {
          img = el;
          break;
        }
      }
      if (img) {
        candidates = candidatesForImg(img);
      } else {
        // M4: no URL-pattern guessing without evidence, probe the
        // current source only when the element itself wasn't found.
        candidates = [{ url: normalized, kind: 'current', hintW: 0, hintH: 0 }];
      }
    }
    candidates.sort((a, b) => (b.hintW || 0) - (a.hintW || 0));
    const toProbe = candidates.slice(0, 8).map((c) => c.url);
    const measured = await probeAll(toProbe, 6, 4000);
    return rankMeasured(measured, normalized).map((m) => ({
      url: m.url,
      width: m.width,
      height: m.height,
    }));
  }

  /** Page geometry for full-page screenshots. */
  function getPageMetrics() {
    const de = document.documentElement;
    const body = document.body;
    return {
      scrollWidth: Math.max(de.scrollWidth || 0, body ? body.scrollWidth || 0 : 0),
      scrollHeight: Math.max(de.scrollHeight || 0, body ? body.scrollHeight || 0 : 0),
      viewportW: window.innerWidth || 0,
      viewportH: window.innerHeight || 0,
      dpr: window.devicePixelRatio || 1,
      scrollX: window.scrollX || 0,
      scrollY: window.scrollY || 0,
    };
  }

  function getImageInfo(srcUrl) {
    const normalized = absUrl(srcUrl);
    if (!normalized) return null;
    for (const el of queryAllDeep('img')) {
      const cur = absUrl(el.currentSrc || el.src);
      if (cur === normalized) {
        const r = el.getBoundingClientRect();
        return {
          url: normalized,
          width: el.naturalWidth || Math.round(r.width),
          height: el.naturalHeight || Math.round(r.height),
          renderedWidth: Math.round(r.width),
          renderedHeight: Math.round(r.height),
          format: extFromUrl(normalized),
          alt: el.getAttribute('alt') || '',
          title: el.getAttribute('title') || '',
          filename: filenameFromUrl(normalized),
        };
      }
    }
    return {
      url: normalized,
      width: 0,
      height: 0,
      format: extFromUrl(normalized),
      alt: '',
      filename: filenameFromUrl(normalized),
    };
  }

  const yieldToUI = () => new Promise((r) => setTimeout(r, 0));

  /**
   * Scan the page for images. Chunked so large pages stay responsive.
   * options: { includeBackgrounds, minLongest }
   */
  async function scanPage(options) {
    const opts = options || {};
    const includeBackgrounds = opts.includeBackgrounds !== false;
    const minLongest = Number(opts.minLongest) || 0;
    const keepSmall = !!opts.keepSmall;
    const images = [];
    const seen = new Set();
    const raw = []; // phase 1: unscored candidates { record, el, kind, naturalW, naturalH }
    let order = 0;
    let droppedBySize = 0;
    let droppedTooLarge = 0;
    // Reset the absUrl discovery-cap counter for this scan; it is folded
    // into droppedTooLarge at the return below.
    absUrlTooLargeDrops = 0;
    let droppedByRelevance = 0;
    let deduped = 0;

    // Perf: progress at most every 100 ms. Chunk emits on a large page
    // otherwise fire dozens of runtime messages, each repainting the
    // popup progress bar; SCAN_DONE still follows the final chunk.
    let lastEmitAt = 0;
    const emit = (done, total) => {
      const now = Date.now();
      if (now - lastEmitAt < 100) return;
      lastEmitAt = now;
      try {
        chrome.runtime.sendMessage({ type: 'SCAN_PROGRESS', done, total });
      } catch {
        /* popup may be closed */
      }
    };

    // Phase 1: collect every candidate with its element for scoring.
    // Exact-URL dedup happens here (src+srcset+lazy of one element).
    // Repetition counts EVERY sighting, including exact duplicates:
    // counting only the deduped raw list made every count 1 and the
    // repetition penalty in relevanceOf unreachable (1.4.0).
    const occurrenceCounts = new Map();
    const collectRaw = (record, el, kind, naturalW, naturalH, fromLazy) => {
      // Perf: lowercasing a data: URL copies up to 500 KB per candidate
      // (and base64 is case-sensitive, so folding could merge distinct
      // images). data: URLs dedupe on the exact string; http(s) URLs
      // keep the case-insensitive key.
      const srcKey = record.src || '';
      const key = srcKey.startsWith('data:') ? srcKey : srcKey.toLowerCase();
      if (!key) return;
      occurrenceCounts.set(key, (occurrenceCounts.get(key) || 0) + 1);
      if (seen.has(key)) {
        // D5: exact-URL duplicates were dropped silently, so the results
        // summary could never report them. Count each one here; the
        // worker adds this to its own size-variant dedupe count.
        deduped += 1;
        return;
      }
      // Extremely large inline data-URL images would blow up session storage
      // and thumbnails; skip them (documented limitation).
      if (key.startsWith('data:') && key.length > 500_000) { droppedTooLarge += 1; return; }
      seen.add(key);
      raw.push({
        record, el: el || null, kind,
        naturalW: naturalW || 0, naturalH: naturalH || 0,
        fromLazy: !!fromLazy, key,
      });
    };

    // Phase 2: the actual results list (after relevance scoring below).
    const pushImage = (record) => {
      const longest = Math.max(record.width || 0, record.height || 0);
      if (minLongest > 0 && longest > 0 && longest < minLongest) {
        droppedBySize += 1;
        return;
      }
      record.id = `img-${order}`;
      record.order = order;
      record.foundAt = Date.now();
      order += 1;
      images.push(record);
    };

    const pageUrl = location.href;
    let pageHost = '';
    try {
      pageHost = new URL(pageUrl).hostname;
    } catch {
      /* ignore */
    }
    const pageTitle = document.title || '';

    // Perf: one deep traversal for the whole scan. Each queryAllDeep
    // call re-walks the full DOM (plus a querySelectorAll('*') shadow
    // host sweep), and the scan used seven of them. Partitions of the
    // single list keep the same relative order per category; the scan
    // also sees one consistent DOM snapshot across its phases.
    const allEls = queryAllDeep('*');
    const elsByTag = (tag) => allEls.filter((el) => el.tagName === tag);

    // 1) <img> elements (including open shadow DOM)
    const imgs = elsByTag('IMG');
    for (let i = 0; i < imgs.length; i += 100) {
      for (const el of imgs.slice(i, i + 100)) {
        try {
          let src = absUrl(el.currentSrc || el.src);
          // Lazy-loaded images often have an empty/tiny placeholder src with
          // the real URL in a data-* attribute, fall back to it so GIF
          // grids are found even before they scroll into view.
          let fromLazy = false;
          if (!src || isPlaceholderSrc(el, src)) {
            for (const attr of LAZY_ATTRS) {
              const v = el.getAttribute(attr);
              if (!v) continue;
              const cand = attr === 'data-srcset'
                ? bestOfSrcset(v)
                : absUrl(v);
              if (cand && !isPlaceholderSrc(el, cand)) {
                src = cand;
                fromLazy = true;
                break;
              }
            }
          }
          if (!src) continue;
          const r = el.getBoundingClientRect();
          // M4: evidence-based candidates (srcset, <picture>, data-* lazy
          // attrs) computed once here, in the scan's single in-page pass,
          // downloads reuse them instead of re-discovering per image.
          let scanCands = null;
          try {
            scanCands = candidatesForImg(el)
              .slice(0, 8)
              .map((c) => ({ u: c.url, k: c.kind, w: c.hintW || 0 }));
          } catch {
            scanCands = null;
          }
          collectRaw({
            src,
            width: el.naturalWidth || Math.round(r.width) || 0,
            height: el.naturalHeight || Math.round(r.height) || 0,
            renderedWidth: Math.round(r.width) || 0,
            renderedHeight: Math.round(r.height) || 0,
            format: extFromUrl(src),
            alt: (el.getAttribute('alt') || '').slice(0, 200),
            title: (el.getAttribute('title') || '').slice(0, 200),
            filename: filenameFromUrl(src),
            isBackground: false,
            candidates: scanCands,
          }, el, 'img', el.naturalWidth || 0, el.naturalHeight || 0, fromLazy);
        } catch {
          /* skip bad element */
        }
      }
      emit(raw.length, imgs.length);
      // eslint-disable-next-line no-await-in-loop
      await yieldToUI();
    }

    // 1b) <video> posters, GIF-heavy sites (Giphy, Tenor) serve animated
    // cards as <video>; the poster is the downloadable still/GIF preview.
    const videos = elsByTag('VIDEO');
    for (const el of videos) {
      try {
        const poster = absUrl(el.getAttribute('poster'));
        if (!poster) continue;
        const r = el.getBoundingClientRect();
        collectRaw({
          src: poster,
          width: el.videoWidth || Math.round(r.width) || 0,
          height: el.videoHeight || Math.round(r.height) || 0,
          renderedWidth: Math.round(r.width) || 0,
          renderedHeight: Math.round(r.height) || 0,
          format: extFromUrl(poster),
          alt: (el.getAttribute('aria-label') || '').slice(0, 200),
          title: '',
          filename: filenameFromUrl(poster),
          isBackground: false,
          isPoster: true,
        }, el, 'poster', el.videoWidth || 0, el.videoHeight || 0);
      } catch {
        /* skip bad element */
      }
    }

    // 2) CSS background images (chunked, capped for very large pages)
    if (includeBackgrounds) {
      const all = allEls;
      const total = Math.min(all.length, 20000);
      const bgUrlRe = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
      for (let i = 0; i < total; i += 400) {
        for (let j = i; j < Math.min(i + 400, total); j += 1) {
          const el = all[j];
          if (el instanceof HTMLImageElement) continue;
          let bg = '';
          try {
            bg = getComputedStyle(el).backgroundImage || '';
          } catch {
            continue;
          }
          if (!bg || bg === 'none' || bg.indexOf('url(') === -1) continue;
          // Perf: the rect (layout) read happens only for elements that
          // actually carry a background image, not for every element.
          try {
            if (!isVisible(el)) continue;
          } catch {
            continue;
          }
          let m;
          bgUrlRe.lastIndex = 0;
          const pushBg = (raw, isPseudo) => {
            const r2 = (raw || '').trim();
            if (!r2 || r2.startsWith('data:')) return;
            const url = absUrl(r2);
            if (!url) return;
            const r = el.getBoundingClientRect();
            collectRaw({
              src: url,
              width: Math.round(r.width) || 0,
              height: Math.round(r.height) || 0,
              renderedWidth: Math.round(r.width) || 0,
              renderedHeight: Math.round(r.height) || 0,
              format: extFromUrl(url),
              alt: '',
              title: '',
              filename: filenameFromUrl(url),
              isBackground: true,
              isPseudo: !!isPseudo,
            }, el, 'background', 0, 0);
          };
          while ((m = bgUrlRe.exec(bg)) !== null) pushBg(m[2], false);
          // M5: pseudo-element backgrounds (::before / ::after).
          for (const pseudo of ['::before', '::after']) {
            let pbg = '';
            try {
              pbg = getComputedStyle(el, pseudo).backgroundImage || '';
            } catch {
              continue;
            }
            if (!pbg || pbg === 'none' || pbg.indexOf('url(') === -1) continue;
            bgUrlRe.lastIndex = 0;
            let pm;
            while ((pm = bgUrlRe.exec(pbg)) !== null) pushBg(pm[2], true);
          }
        }
        emit(raw.length, total);
        // eslint-disable-next-line no-await-in-loop
        await yieldToUI();
      }
    }

    // 3) Extra sources (M5), each cheap, clearly labeled, best-effort.
    // 3a) Meta images: og:image / twitter:image (the page's own chosen
    // representative image, meaningful) and favicons (UI chrome, filtered
    // out by relevance scoring). Main frame only.
    if (window === window.top) {
      try {
        const metaHits = [];
        for (const sel of [
          'meta[property="og:image"]',
          'meta[property="og:image:secure_url"]',
          'meta[name="twitter:image"]',
        ]) {
          const el = document.querySelector(sel);
          const c = el && el.getAttribute('content');
          if (c) metaHits.push({ raw: c, kind: 'meta-image' });
        }
        for (const rel of ['icon', 'apple-touch-icon']) {
          const el = document.querySelector(`link[rel="${rel}"]`);
          const h = el && el.getAttribute('href');
          if (h) metaHits.push({ raw: h, kind: 'favicon' });
        }
        for (const hit of metaHits) {
          const url = absUrl(hit.raw);
          if (!url) continue;
          collectRaw({
            src: url,
            width: 0,
            height: 0,
            renderedWidth: 0,
            renderedHeight: 0,
            format: extFromUrl(url),
            alt: '',
            title: '',
            filename: filenameFromUrl(url),
            isBackground: false,
            isMeta: true,
          }, null, hit.kind, 0, 0);
        }
      } catch {
        /* best-effort */
      }
    }

    // 3b) <input type="image">, a graphical submit button (UI chrome).
    for (const el of elsByTag('INPUT').filter((n) => (n.getAttribute('type') || '').toLowerCase() === 'image')) {
      try {
        const url = absUrl(el.getAttribute('src'));
        if (!url) continue;
        const r = el.getBoundingClientRect();
        collectRaw({
          src: url,
          width: Math.round(r.width) || 0,
          height: Math.round(r.height) || 0,
          renderedWidth: Math.round(r.width) || 0,
          renderedHeight: Math.round(r.height) || 0,
          format: extFromUrl(url),
          alt: (el.getAttribute('alt') || '').slice(0, 200),
          title: '',
          filename: filenameFromUrl(url),
          isBackground: false,
          isInput: true,
        }, el, 'input', 0, 0);
      } catch {
        /* skip */
      }
    }

    // 3c) Inline <svg>: serialize to a data URL so it can be saved/converted.
    // Tiny ones are UI icons, relevance scoring drops them, large artwork stays.
    for (const el of allEls.filter((n) => n.tagName === 'svg')) {
      try {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        // Perf: relevanceOf always drops inline SVG at <=48 px longest
        // (size band at most +1, tiny-inline-svg -6, content container
        // +2, content-url +1: best case -2, below the keep threshold
        // even with keepSmall), so skip serializing + encoding what
        // can be hundreds of icon SVGs just to drop them. They count
        // as relevance drops, as they did after scoring.
        if (Math.max(r.width, r.height) <= 48) {
          droppedByRelevance += 1;
          continue;
        }
        const markup = new XMLSerializer().serializeToString(el);
        if (!markup || markup.length > 2_000_000) continue;
        collectRaw({
          src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`,
          width: Math.round(r.width) || 0,
          height: Math.round(r.height) || 0,
          renderedWidth: Math.round(r.width) || 0,
          renderedHeight: Math.round(r.height) || 0,
          format: 'svg',
          alt: '',
          title: '',
          filename: 'inline-svg.svg',
          isBackground: false,
          isInlineSvg: true,
        }, el, 'svg', 0, 0);
      } catch {
        /* skip */
      }
    }

    // 3d) <canvas>: snapshot (tainted canvases throw and are skipped).
    for (const el of elsByTag('CANVAS')) {
      try {
        if (el.width < 2 || el.height < 2 || el.width > 4096 || el.height > 4096) continue;
        // Perf: relevanceOf always drops a canvas under 24 px longest
        // unless keepSmall (size band -3, best-case bonuses +3, keep
        // needs >=2 at <=64 px), so skip the PNG encode for those.
        if (!keepSmall && Math.max(el.width, el.height) < 24) {
          droppedByRelevance += 1;
          continue;
        }
        const url = el.toDataURL('image/png');
        if (!url || url.length < 100 || url.length > 10_000_000) continue;
        collectRaw({
          src: url,
          width: el.width,
          height: el.height,
          renderedWidth: el.width,
          renderedHeight: el.height,
          format: 'png',
          alt: '',
          title: '',
          filename: 'canvas.png',
          isBackground: false,
          isCanvas: true,
        }, el, 'canvas', 0, 0);
      } catch {
        /* tainted or empty */
      }
    }

    // 3e) <object>/<embed> with image-ish data.
    for (const el of allEls.filter((n) => n.tagName === 'OBJECT' || n.tagName === 'EMBED')) {
      try {
        const raw = el.getAttribute('data') || el.getAttribute('src') || '';
        const url = absUrl(raw);
        if (!url || !/\.(svg|png|jpe?g|gif|webp|bmp)(\?|#|$)/i.test(url)) continue;
        const r = el.getBoundingClientRect();
        collectRaw({
          src: url,
          width: Math.round(r.width) || 0,
          height: Math.round(r.height) || 0,
          renderedWidth: Math.round(r.width) || 0,
          renderedHeight: Math.round(r.height) || 0,
          format: extFromUrl(url),
          alt: '',
          title: '',
          filename: filenameFromUrl(url),
          isBackground: false,
          isObject: true,
        }, el, 'object', 0, 0);
      } catch {
        /* skip */
      }
    }

    // Phase 2: relevance scoring. The same asset stamped across the page
    // (nav icons, logos) is UI chrome; occurrenceCounts was built during
    // collection, before exact-URL dedup, so it sees the whole page.
    const occurrences = occurrenceCounts;
    for (const c of raw) {
      const r = relevanceOf(
        {
          el: c.el,
          kind: c.kind,
          url: c.record.src,
          renderedW: c.record.renderedWidth || 0,
          renderedH: c.record.renderedHeight || 0,
          naturalW: c.naturalW,
          naturalH: c.naturalH,
          alt: c.record.alt || '',
          format: c.record.format || '',
          fromLazy: c.fromLazy,
          keepSmall,
          occurrenceCount: occurrences.get(c.key) || 1,
        },
        occurrences,
      );
      if (SCAN_DEBUG && !r.keep) {
        console.debug(`[imgfetch:scan] dropped (score ${r.score}): ${c.record.src}, ${r.reasons.join(', ')}`);
      }
      if (!r.keep) {
        droppedByRelevance += 1;
        continue;
      }
      c.record.relevance = r.score;
      pushImage(c.record);
    }
    if (SCAN_DEBUG) {
      console.debug(`[imgfetch:scan] ${images.length} kept, ${droppedByRelevance} UI assets filtered, ${droppedBySize} dropped by size filter`);
    }

    // droppedTooLarge counts both the collectRaw 500 KB drops above and the
    // absUrl 2 MB discovery-cap drops (absUrlTooLargeDrops).
    return { images, pageTitle, pageHost, pageUrl, count: images.length, droppedBySize, droppedByRelevance, deduped, droppedTooLarge: droppedTooLarge + absUrlTooLargeDrops };
  }

  /**
   * H2: hide position:fixed elements (sticky headers, cookie banners) so
   * they don't repeat in every full-page tile. display:none on fixed
   * elements never reflows the page (they're out of flow), so tile math
   * stays valid. Restored after capture.
   * FIX 4.5: position:sticky is hidden too. Sticky elements ARE in-flow,
   * so display:none would reflow the page and invalidate tile math;
   * visibility:hidden keeps layout exactly while removing them from the
   * capture. Every change is recorded as [el, property, previousValue]
   * and restored by setFixedHidden(false), even on failure.
   */
  let fixedHidden = [];
  function setFixedHidden(hide) {
    if (hide) {
      fixedHidden = [];
      const els = document.querySelectorAll('*');
      const cap = Math.min(els.length, 60000);
      for (let i = 0; i < cap; i++) {
        const el = els[i];
        let pos = '';
        try {
          pos = getComputedStyle(el).position;
        } catch {
          pos = '';
        }
        if (pos === 'fixed') {
          fixedHidden.push([el, 'display', el.style.display]);
          el.style.display = 'none';
        } else if (pos === 'sticky') {
          fixedHidden.push([el, 'visibility', el.style.visibility]);
          el.style.visibility = 'hidden';
        }
      }
      return fixedHidden.length;
    }
    for (const [el, prop, prev] of fixedHidden) {
      try {
        el.style[prop] = prev;
      } catch {
        /* element gone */
      }
    }
    fixedHidden = [];
    return 0;
  }

  /* ---------------------------------------------------------------- */
  /* FIX 4.1: full-page capture targets. A page's scrollable content may  */
  /* live in the document, in a large inner element, or in a same-origin  */
  /* iframe. describeScrollContext() reports every candidate as plain    */
  /* JSON; the worker picks the winner (pickScrollTarget in               */
  /* core/fullpage-capture.js) and drives it through the helpers below.  */
  /* Candidates are marked with data-imgfetch-scroll-candidate so later   */
  /* calls can find them again; restoreCaptureTarget() removes the marks */
  /* and any ancestor scroll changes.                                    */
  /* ---------------------------------------------------------------- */

  /** True when el can scroll its content (with a small tolerance). */
  function isScrollableEl(el) {
    try {
      return el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4;
    } catch {
      return false;
    }
  }

  /** True when rect r is visible on screen (non-zero, intersects viewport). */
  function isVisibleBox(r, vw, vh) {
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh;
  }

  /**
   * Report the page's scrollable regions for full-page capture planning.
   * Returns plain JSON: { dpr, viewportW, viewportH, doc, containers,
   * frames, crossOriginClipped }.
   */
  // Token -> element registry for capture candidates. A dataset mark
  // alone is not enough: candidates inside shadow roots are invisible
  // to document.querySelector, and app frameworks can wipe unknown
  // attributes or re-render the marked node between describe and use.
  const captureRegistry = new Map();

  /** Every element in the document and in open shadow roots (capped). */
  function collectElements(cap) {
    const out = [];
    const queue = [document];
    while (queue.length && out.length < cap) {
      const root = queue.shift();
      let els;
      try { els = root.querySelectorAll('*'); } catch { continue; }
      for (let i = 0; i < els.length && out.length < cap; i++) {
        const el = els[i];
        out.push(el);
        try {
          if (el.shadowRoot) queue.push(el.shadowRoot);
        } catch { /* closed shadow root: unreachable, skip */ }
      }
    }
    return out;
  }

  function describeScrollContext() {
    const de = document.documentElement;
    const body = document.body;
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const out = {
      dpr: window.devicePixelRatio || 1,
      viewportW: vw,
      viewportH: vh,
      doc: null,
      containers: [],
      frames: [],
      crossOriginClipped: false,
    };
    // One pass over the DOM: every large, visible, scrollable element.
    captureRegistry.clear();
    const scrollables = [];
    const els = collectElements(60000);
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el === de) continue;
      // body is a candidate only when IT is the scroller (fixed height,
      // explicit overflow); on normal pages its clientHeight is the
      // whole content height and isScrollableEl already rejects it.
      if (el === body && el.clientHeight > vh + 4) continue;
      if (el.hasAttribute && el.hasAttribute('data-imgfetch-toast')) continue;
      if (!isScrollableEl(el)) continue;
      let r;
      try {
        r = el.getBoundingClientRect();
      } catch {
        continue;
      }
      if (!isVisibleBox(r, vw, vh)) continue;
      if (el.clientWidth < 200 || el.clientHeight < 200) continue; // "large" containers only
      // App-shell pages (e.g. Google AI Mode) have wrappers whose
      // scrollHeight is huge but which never actually scroll; only an
      // explicit scroller (computed overflow auto/scroll/overlay with
      // content taller than its box) may become the capture target.
      // Do NOT probe-scroll to verify: with scroll-behavior:smooth the
      // probe position has not moved yet when read back, which wrongly
      // rejected the real scroller, and probing every candidate also
      // disturbs virtual lists and lazy loaders.
      let oy = '';
      try { oy = getComputedStyle(el).overflowY || ''; } catch { /* ignore */ }
      if (!/auto|scroll|overlay/.test(oy)) continue;
      scrollables.push(el);
    }
    // A candidate "contains a nested scroller with hidden content" when a
    // scrollable descendant hides more than one screenful of the root.
    const nestedHiddenIn = (root, rootClientW, rootClientH) => {
      for (const el of scrollables) {
        if (el === root) continue;
        try {
          if (!root.contains(el)) continue;
        } catch {
          continue;
        }
        const hiddenY = el.scrollHeight - el.clientHeight;
        const hiddenX = el.scrollWidth - el.clientWidth;
        if (hiddenY > rootClientH || hiddenX > rootClientW) return true;
      }
      return false;
    };
    out.doc = {
      scrollW: Math.max(de.scrollWidth || 0, body ? body.scrollWidth || 0 : 0),
      scrollH: Math.max(de.scrollHeight || 0, body ? body.scrollHeight || 0 : 0),
      clientW: de.clientWidth || vw,
      clientH: de.clientHeight || vh,
      nestedHidden: nestedHiddenIn(de, vw, vh),
      // The window scrolls when content exceeds the viewport and
      // neither html nor body clips it (body overflow propagates to
      // the viewport when html's is visible). No probe scroll: smooth
      // scrolling made the probe read back unmoved and misreport a
      // scrolling document as stuck.
      canScroll: (() => {
        const tall = Math.max(de.scrollHeight || 0, body ? body.scrollHeight || 0 : 0) > vh + 4;
        if (!tall) return false;
        let oyDe = ''; let oyBody = '';
        try { oyDe = getComputedStyle(de).overflowY || ''; } catch { /* ignore */ }
        try { oyBody = body ? getComputedStyle(body).overflowY || '' : ''; } catch { /* ignore */ }
        if (/hidden|clip/.test(oyDe)) return false;
        if ((oyDe === 'visible' || oyDe === '') && /hidden|clip/.test(oyBody)) return false;
        return true;
      })(),
    };
    scrollables.forEach((el, i) => {
      const token = `c${i}`;
      captureRegistry.set(token, el);
      try {
        el.dataset.imgfetchScrollCandidate = token;
      } catch {
        /* marking is best-effort; the registry is the primary lookup */
      }
      out.containers.push({
        token,
        scrollW: el.scrollWidth,
        scrollH: el.scrollHeight,
        clientW: el.clientWidth,
        clientH: el.clientHeight,
        nestedHidden: nestedHiddenIn(el, el.clientWidth, el.clientHeight),
      });
    });
    const iframes = document.querySelectorAll('iframe');
    for (let i = 0; i < iframes.length; i++) {
      const f = iframes[i];
      let r;
      try {
        r = f.getBoundingClientRect();
      } catch {
        continue;
      }
      if (r.width < 50 || r.height < 50) continue;
      const token = `f${i}`;
      captureRegistry.set(token, f);
      try {
        f.dataset.imgfetchScrollCandidate = token;
      } catch {
        /* best-effort */
      }
      const entry = {
        token,
        sameOrigin: false,
        scrollW: 0,
        scrollH: 0,
        clientW: Math.round(r.width),
        clientH: Math.round(r.height),
      };
      try {
        const fd = f.contentDocument;
        const fde = fd && fd.documentElement;
        if (fde) {
          entry.sameOrigin = true;
          entry.scrollW = Math.max(fde.scrollWidth || 0, fd.body ? fd.body.scrollWidth || 0 : 0);
          entry.scrollH = Math.max(fde.scrollHeight || 0, fd.body ? fd.body.scrollHeight || 0 : 0);
          entry.clientW = fde.clientWidth || entry.clientW;
          entry.clientH = fde.clientHeight || entry.clientH;
        }
      } catch {
        /* cross-origin: rect only */
      }
      if (!entry.sameOrigin) {
        // Honest, verifiable signal only: a cross-origin iframe whose
        // ELEMENT is itself an explicit scroller (non-visible CSS overflow)
        // and covers a large part of the viewport may clip content that
        // the capture cannot see.
        let elScroller = false;
        try {
          const cs = getComputedStyle(f);
          elScroller =
            /auto|scroll/.test(cs.overflowX || '') || /auto|scroll/.test(cs.overflowY || '');
        } catch {
          elScroller = false;
        }
        if (elScroller && r.width * r.height > vw * vh * 0.4) out.crossOriginClipped = true;
      }
      out.frames.push(entry);
    }
    return out;
  }

  /** Find a marked capture candidate by its token. */
  function findCandidate(token) {
    if (!token) return null;
    const hit = captureRegistry.get(String(token));
    if (hit && hit.isConnected) return hit;
    try {
      return document.querySelector(`[data-imgfetch-scroll-candidate="${CSS.escape(String(token))}"]`);
    } catch {
      return null;
    }
  }

  /**
   * Scroll a capture target; returns the ACTUAL scroll position (CSS px).
   * The worker derives exact integer device-px tile offsets from it, so
   * even a browser that snaps fractional scrolls stitches without gaps.
   */
  function scrollCaptureTarget(target, x, y) {
    const t = target || { kind: 'document' };
    if (t.kind === 'frame') {
      const f = findCandidate(t.token);
      const w = f && f.contentWindow;
      if (!w) throw new Error('no-frame-target');
      try { w.scrollTo({ left: x, top: y, behavior: 'instant' }); } catch { w.scrollTo(x, y); }
      return { x: w.scrollX || 0, y: w.scrollY || 0 };
    }
    if (t.kind === 'container') {
      const el = findCandidate(t.token);
      if (!el) throw new Error('no-container-target');
      try { el.scrollTo({ left: x, top: y, behavior: 'instant' }); } catch { el.scrollTo(x, y); }
      return { x: el.scrollLeft || 0, y: el.scrollTop || 0 };
    }
    try { window.scrollTo({ left: x, top: y, behavior: 'instant' }); } catch { window.scrollTo(x, y); }
    return { x: window.scrollX || 0, y: window.scrollY || 0 };
  }

  /**
   * Read a capture target's CURRENT content size (CSS px). The worker
   * re-reads this during a full-page capture to detect growing pages
   * (rows appended as the capture scrolls near the bottom): when the
   * content grew, the plan is extended instead of truncating the page.
   * No marking, no scrolling, no state changes.
   */
  function readCaptureTargetSize(target) {
    const t = target || { kind: 'document' };
    if (t.kind === 'frame') {
      const f = findCandidate(t.token);
      const fd = f && f.contentDocument;
      const fde = fd && fd.documentElement;
      if (!fde) throw new Error('no-frame-target');
      return {
        scrollW: Math.max(fde.scrollWidth || 0, fd.body ? fd.body.scrollWidth || 0 : 0),
        scrollH: Math.max(fde.scrollHeight || 0, fd.body ? fd.body.scrollHeight || 0 : 0),
        clientW: fde.clientWidth || 0,
        clientH: fde.clientHeight || 0,
      };
    }
    if (t.kind === 'container') {
      const el = findCandidate(t.token);
      if (!el) throw new Error('no-container-target');
      return {
        scrollW: el.scrollWidth || 0,
        scrollH: el.scrollHeight || 0,
        clientW: el.clientWidth || 0,
        clientH: el.clientHeight || 0,
      };
    }
    const de = document.documentElement;
    const body = document.body;
    return {
      scrollW: Math.max(de.scrollWidth || 0, body ? body.scrollWidth || 0 : 0),
      scrollH: Math.max(de.scrollHeight || 0, body ? body.scrollHeight || 0 : 0),
      clientW: de.clientWidth || window.innerWidth || 0,
      clientH: de.clientHeight || window.innerHeight || 0,
    };
  }

  /** Read a capture target's scroll position without changing it. */
  function readCaptureTargetScroll(target) {
    const t = target || { kind: 'document' };
    if (t.kind === 'frame') {
      const f = findCandidate(t.token);
      const w = f && f.contentWindow;
      if (!w) throw new Error('no-frame-target');
      return { x: w.scrollX || 0, y: w.scrollY || 0 };
    }
    if (t.kind === 'container') {
      const el = findCandidate(t.token);
      if (!el) throw new Error('no-container-target');
      return { x: el.scrollLeft || 0, y: el.scrollTop || 0 };
    }
    return { x: window.scrollX || 0, y: window.scrollY || 0 };
  }

  /**
   * Viewport-relative CSS px box of a container/frame target (for the
   * tile crop). Null for the document (the whole viewport is captured).
   */
  function getCaptureTargetBox(target) {
    const t = target || { kind: 'document' };
    if (t.kind === 'document') return null;
    const el = findCandidate(t.token);
    if (!el) throw new Error('no-target');
    const r = el.getBoundingClientRect();
    let bl = 0;
    let bt = 0;
    try {
      const cs = getComputedStyle(el);
      bl = parseFloat(cs.borderLeftWidth) || 0;
      bt = parseFloat(cs.borderTopWidth) || 0;
    } catch {
      /* borders unknown, crop to the border box */
    }
    return {
      x: r.x,
      y: r.y,
      w: r.width,
      h: r.height,
      clientW: el.clientWidth || r.width,
      clientH: el.clientHeight || r.height,
      borderL: bl,
      borderT: bt,
    };
  }

  let savedAncestorScroll = [];
  /**
   * Bring a container/frame target fully into the viewport. Scrolls the
   * top window when that suffices; falls back to scrollIntoView for
   * targets nested inside other scrollers (their positions are
   * snapshotted for restoreCaptureTarget). Returns the re-measured box.
   */
  function ensureTargetVisible(target) {
    const el = findCandidate(target.token);
    if (!el) throw new Error('no-target');
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    let box = getCaptureTargetBox(target);
    const fullyVisible = (b) =>
      !!b && b.x >= 0 && b.y >= 0 && b.x + b.w <= vw + 1 && b.y + b.h <= vh + 1;
    if (!fullyVisible(box)) {
      if (box.w <= vw && box.h <= vh) {
        let dx = 0;
        let dy = 0;
        if (box.x < 0) dx = box.x;
        else if (box.x + box.w > vw) dx = box.x + box.w - vw;
        if (box.y < 0) dy = box.y;
        else if (box.y + box.h > vh) dy = box.y + box.h - vh;
        if (dx || dy) window.scrollBy(dx, dy);
      } else {
        // Larger than the viewport: align its top-left corner.
        window.scrollBy(box.x, box.y);
      }
      box = getCaptureTargetBox(target);
    }
    if (!fullyVisible(box)) {
      // Nested inside another scroller: scrollIntoView moves ancestors.
      savedAncestorScroll = [];
      let p = el.parentElement;
      while (p && p !== document.documentElement) {
        try {
          if (p.scrollHeight > p.clientHeight + 4 || p.scrollWidth > p.clientWidth + 4) {
            savedAncestorScroll.push([p, p.scrollLeft, p.scrollTop]);
          }
        } catch {
          /* skip */
        }
        p = p.parentElement;
      }
      try {
        el.scrollIntoView({ block: 'start', inline: 'start' });
      } catch {
        /* never break the capture */
      }
      box = getCaptureTargetBox(target);
    }
    return box;
  }

  /**
   * Round 4: freeze page motion for the duration of a capture. CSS
   * animations, transitions and smooth scrolling keep changing pixels
   * (and the page height) between tiles, which would seam the stitch;
   * a single injected style sheet disables them all, and removing the
   * sheet restores the page exactly. The sheet carries a marker
   * attribute and restoreCaptureTarget() removes it too, so no failure
   * path can leave a page frozen.
   */
  const CAPTURE_STYLE_ID = 'imgfetch-capture-style-lock';
  function setCaptureStyleLock(lock) {
    try {
      const existing = document.getElementById(CAPTURE_STYLE_ID);
      if (!lock) {
        if (existing) existing.remove();
        return 0;
      }
      if (existing) return 1;
      const style = document.createElement('style');
      style.id = CAPTURE_STYLE_ID;
      style.setAttribute('data-imgfetch-capture-style', '1');
      style.textContent = '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}';
      (document.head || document.documentElement).appendChild(style);
      return 1;
    } catch {
      return 0;
    }
  }

  /** Undo ensureTargetVisible's ancestor scrolls and remove all marks. */
  function restoreCaptureTarget() {
    setCaptureStyleLock(false);
    for (const [el, x, y] of savedAncestorScroll) {
      try {
        el.scrollTo(x, y);
      } catch {
        /* element gone */
      }
    }
    savedAncestorScroll = [];
    captureRegistry.clear();
    try {
      document.querySelectorAll('[data-imgfetch-scroll-candidate]').forEach((el) => {
        try {
          el.removeAttribute('data-imgfetch-scroll-candidate');
        } catch {
          /* element gone */
        }
      });
    } catch {
      /* never break restore */
    }
  }

  /**
   * FIX 4.5: viewport stability instead of a fixed delay. After each
   * scroll, wait until every image intersecting the capture box has
   * finished loading (img.complete, which also covers broken images),
   * bounded by budgetMs. Resolves { stable, waitedMs }; never rejects,
   * so a hostile page can delay but never hang the capture.
   */
  function waitForViewportStable(box, budgetMs) {
    const t0 = Date.now();
    const budget = Math.max(0, Math.min(10000, Number(budgetMs) || 0));
    const b =
      box && typeof box === 'object'
        ? box
        : { x: 0, y: 0, w: window.innerWidth || 1, h: window.innerHeight || 1 };
    return new Promise((resolve) => {
      const done = (stable) => resolve({ stable, waitedMs: Date.now() - t0 });
      // Round 5 (stale first tile): the image verdict alone is not
      // enough. Right after a programmatic scroll, the compositor
      // can still present the PRE-scroll frame while every read-back
      // already reports the new position, and the first tile is the
      // exposed one because the rate-limit gap has not run yet. So
      // before resolving, wait for two painted frames: two
      // requestAnimationFrame callbacks mean the frame current at
      // call time and the next one were both produced after the
      // scroll. A ~250 ms safety timeout keeps throttled or
      // background frames from ever hanging the capture, and a
      // ~120 ms floor measured from t0 guarantees a minimum wait
      // before the first screenshot. Later tiles do not slow down:
      // the worker's 520 ms rate-limit gap runs after this wait and
      // absorbs it.
      const paintWait = (stable) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          const rest = 120 - (Date.now() - t0);
          if (rest > 0) setTimeout(() => done(stable), rest);
          else done(stable);
        };
        try {
          let frames = 0;
          const onFrame = () => {
            frames += 1;
            if (frames >= 2) finish();
            else requestAnimationFrame(onFrame);
          };
          requestAnimationFrame(onFrame);
          setTimeout(finish, 250);
        } catch {
          finish();
        }
      };
      const check = () => {
        let pending = 0;
        try {
          const imgs = document.images;
          for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (img.complete) continue;
            let r;
            try {
              r = img.getBoundingClientRect();
            } catch {
              continue;
            }
            if (r.right <= b.x || r.left >= b.x + b.w || r.bottom <= b.y || r.top >= b.y + b.h) continue;
            pending += 1;
          }
        } catch {
          paintWait(true);
          return;
        }
        if (pending === 0 || Date.now() - t0 >= budget) paintWait(pending === 0);
        else setTimeout(check, 120);
      };
      check();
    });
  }

  window.__imgfetch = {
    __v: 2,
    scanPage,
    findBestSource,
    findRankedSources,
    getPageMetrics,
    getImageInfo,
    setFixedHidden,
    describeScrollContext,
    scrollCaptureTarget,
    readCaptureTargetSize,
    readCaptureTargetScroll,
    getCaptureTargetBox,
    ensureTargetVisible,
    restoreCaptureTarget,
    setCaptureStyleLock,
    waitForViewportStable,
    relevanceOf, // exposed for unit tests (tests/test-scanner.mjs)
    candidatesForImg, // exposed for unit tests (tests/test-candidates.mjs)
    rankMeasured, // exposed for unit tests (tests/test-candidates.mjs)
  };
})();
