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
 * ImgFetch scanner fixture review tests, runs with plain Node, no deps:
 *   node tests/test-scanner-fixtures.mjs
 *
 * Task 2 (1.2.1 round) scan filter review: five page shapes the owner
 * will test on (GitHub-style dashboard, news article, photo gallery,
 * product page, lazy-loaded page), each built as fixture candidates and
 * run through the REAL relevanceOf() from content/scanner.js. Every
 * assertion pins the exact score, so a future scoring change shows up
 * here as a failure with the old expected score in the message.
 *
 * Findings this suite locks in (see the per-test comments):
 * - Avatars inside <main> sit on the small-image boundary: since 1.4.0
 *   a small (<=64px) image needs a clearly positive score, so a 40px
 *   avatar at score 0 drops, and a 32px one drops at -2.
 * - The repetition penalty (repeated-x3 / repeated-x6) is UNREACHABLE
 *   through scanPage: collectRaw dedups exact URLs first, so every
 *   value in the occurrences map is 1. The penalty still exists in
 *   relevanceOf, the what-if probes below show what it would do.
 * - A display:none carousel slide (0x0, not lazy) is dropped as
 *   invisible by design; transform-shifted slides still have a real
 *   rect and are kept.
 */
import { strict as assert } from 'node:assert';

// ---- minimal browser globals so scanner.js loads ----
globalThis.window = {};
globalThis.chrome = { runtime: { sendMessage() {} } };
globalThis.getComputedStyle = (el) =>
  (el && el.__style) || { display: 'block', visibility: 'visible', opacity: '1' };

await import('../content/scanner.js');
const { relevanceOf } = globalThis.window.__imgfetch;
assert.ok(typeof relevanceOf === 'function', 'relevanceOf is exposed');

let passed = 0;
let failed = 0;
const failures = [];
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed += 1; })
    .catch((err) => {
      failed += 1;
      failures.push(`${name}: ${err.message}`);
    });
}

/**
 * Fake element, same shape as tests/test-scanner.mjs.
 * opts: rect {w,h}, style, cls, id, alt,
 *   uiContainer (closest(header/nav/...) matches),
 *   contentContainer (closest(main/article/...) matches),
 *   inButton
 */
function fakeEl(opts = {}) {
  const rect = opts.rect || { w: 100, h: 100 };
  return {
    __style: opts.style,
    getBoundingClientRect: () => ({ width: rect.w, height: rect.h }),
    getAttribute: (n) => {
      if (n === 'class') return opts.cls || '';
      if (n === 'id') return opts.id || '';
      if (n === 'alt') return opts.alt || '';
      return '';
    },
    closest: (sel) => {
      if (/header|nav|footer|banner|navigation|contentinfo|search/.test(sel)) {
        return opts.uiContainer ? {} : null;
      }
      if (/main|article|figure/.test(sel)) {
        return opts.contentContainer ? {} : null;
      }
      if (/button/.test(sel)) return opts.inButton ? {} : null;
      return null;
    },
  };
}

/** Candidate object for relevanceOf. */
function cand(o) {
  return {
    el: o.el || null,
    kind: o.kind || 'img',
    url: o.url,
    renderedW: o.rw || 0,
    renderedH: o.rh || 0,
    naturalW: o.nw || 0,
    naturalH: o.nh || 0,
    alt: o.alt || '',
    format: o.format || 'jpg',
    fromLazy: !!o.fromLazy,
  };
}

/**
 * Occurrences map built the way scanPage builds it: collectRaw dedups
 * exact URLs first (same URL twice on the page is ONE raw entry), then
 * phase 2 counts each raw key. Every value is therefore 1, which is
 * exactly the point of the dead-signal finding below.
 */
function scanPageOccurrences(urls) {
  const seen = new Set();
  const occurrences = new Map();
  for (const u of urls) {
    const key = String(u).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    occurrences.set(key, (occurrences.get(key) || 0) + 1);
  }
  return occurrences;
}

/** Explicit occurrences map for what-if probes (bypasses the dedup). */
function occ(url, n) {
  const m = new Map();
  m.set(String(url).toLowerCase(), n);
  return m;
}

/** Run relevanceOf and pin keep + exact score. */
async function check(label, c, occurrences, keep, score) {
  await test(label, () => {
    const r = relevanceOf(c, occurrences);
    assert.equal(r.keep, keep, `keep=${r.keep} score=${r.score} (expected keep=${keep})`);
    assert.equal(r.score, score, `score=${r.score} (expected ${score})`);
  });
}

// ---------- Fixture A: GitHub-style dashboard ----------

const DASH_LOGO = 'https://github.example.com/static/logo.png';
const dashUrls = [
  'data:image/svg+xml,...nav-search',
  'data:image/svg+xml,...nav-bell',
  'https://avatars.githubusercontent.com/u/123?v=4',
  'https://avatars.githubusercontent.com/u/456?v=4',
  DASH_LOGO, DASH_LOGO, DASH_LOGO, // logo stamped in header, footer, mobile nav
  'https://github.example.com/og/cover.jpg',
  'https://raw.githubusercontent.com/user/repo/main/screenshot.png',
];
const dashOcc = scanPageOccurrences(dashUrls);

await test('A: logo stamped 3x still counts as 1 occurrence (scanPage dedup)', () => {
  assert.equal(dashOcc.get(DASH_LOGO), 1);
});

// 16px nav icon: -3 size, -6 tiny svg, -3 ui container = -12, dropped.
await check('A: 16px nav search icon is dropped', cand({
  el: fakeEl({ rect: { w: 16, h: 16 }, uiContainer: true }),
  kind: 'svg', url: 'data:image/svg+xml,...nav-search',
  rw: 16, rh: 16, format: 'svg',
}), dashOcc, false, -12);

// 24px sidebar icon: -1 size, -6 tiny svg, -3 ui container = -10, dropped.
await check('A: 24px sidebar icon is dropped', cand({
  el: fakeEl({ rect: { w: 24, h: 24 }, uiContainer: true }),
  kind: 'svg', url: 'data:image/svg+xml,...nav-bell',
  rw: 24, rh: 24, format: 'svg',
}), dashOcc, false, -10);

// Header avatar, 40px, class avatar: +1 size, -3 ui class, -3 ui container
// = -5, dropped. (URL host is "avatars", plural, so the ui-url rule does
// not fire; the class penalty does the work.)
await check('A: 40px header avatar is dropped', cand({
  el: fakeEl({ rect: { w: 40, h: 40 }, uiContainer: true, cls: 'avatar' }),
  url: 'https://avatars.githubusercontent.com/u/123?v=4',
  rw: 40, rh: 40, nw: 80, nh: 80,
}), dashOcc, false, -5);

// Comment-list avatar, 40px, class avatar, inside <main>: +1 size, -3 ui
// class, +2 content container = 0, DROPPED since 1.4.0: a small image
// (<=64px) needs a clearly positive score (2+), not merely score 0.
// The same avatar one breakpoint smaller (32px) drops at -2. See report.
await check('A: 40px comment avatar inside <main> is dropped at score 0 (boundary)', cand({
  el: fakeEl({ rect: { w: 40, h: 40 }, contentContainer: true, cls: 'avatar' }),
  url: 'https://avatars.githubusercontent.com/u/456?v=4',
  rw: 40, rh: 40, nw: 80, nh: 80,
}), dashOcc, false, 0);

// Same avatar at 32px: -1 size, -3 ui class, +2 content = -2, dropped.
await check('A: 32px comment avatar inside <main> is dropped', cand({
  el: fakeEl({ rect: { w: 32, h: 32 }, contentContainer: true, cls: 'avatar' }),
  url: 'https://avatars.githubusercontent.com/u/456?v=4',
  rw: 32, rh: 32, nw: 64, nh: 64,
}), dashOcc, false, -2);

// Site logo in header: +2 size, -3 ui container, -3 ui class, -2 ui url
// = -6, dropped.
await check('A: site logo in header is dropped', cand({
  el: fakeEl({ rect: { w: 120, h: 28 }, uiContainer: true, cls: 'site-logo' }),
  url: DASH_LOGO, rw: 120, rh: 28, nw: 240, nh: 56,
}), dashOcc, false, -6);

// og:image: always kept, score 3.
await check('A: og:image is kept', cand({
  el: null, kind: 'meta-image', url: 'https://github.example.com/og/cover.jpg',
}), dashOcc, true, 3);

// README screenshot in <main>: +4 size, +2 natural, +2 content, +1 alt
// = +9, kept.
await check('A: README screenshot in <main> is kept', cand({
  el: fakeEl({ rect: { w: 800, h: 400 }, contentContainer: true }),
  url: 'https://raw.githubusercontent.com/user/repo/main/screenshot.png',
  rw: 800, rh: 400, nw: 1600, nh: 800, alt: 'App screenshot',
}), dashOcc, true, 9);

// What-if: the repetition penalty as written in relevanceOf. A 200px
// badge with a ui-url hit scores +2 at occ 1 (kept), 0 at occ 3 (kept),
// -2 at occ 6 (dropped). Through scanPage it always sees occ 1, so the
// penalty never fires; these probes pin what the code would do if it did.
const BADGE_URL = 'https://cdn.example.com/assets/badge.png';
const badgeCand = cand({
  el: fakeEl({ rect: { w: 200, h: 200 } }),
  url: BADGE_URL, rw: 200, rh: 200, nw: 400, nh: 400,
});
await check('A what-if: 200px badge at occ 1 is kept', badgeCand, occ(BADGE_URL, 1), true, 2);
await check('A what-if: 200px badge at occ 3 is kept (score 0)', badgeCand, occ(BADGE_URL, 3), true, 0);
await check('A what-if: 200px badge at occ 6 is dropped', badgeCand, occ(BADGE_URL, 6), false, -2);

// ---------- Fixture B: news article ----------

const newsOcc = scanPageOccurrences([
  'https://news.example.com/media/hero-photo.jpg',
  'https://news.example.com/media/body-photo.jpg',
  'https://www.gravatar.com/avatar/abc123.jpg',
  'https://news.example.com/static/logo.png',
  'https://news.example.com/media/chart-2026.svg',
]);

// Hero in <article>: +4 size, +2 natural, +2 content, +1 alt, +1 content
// url = +10, kept.
await check('B: hero photo in <article> is kept', cand({
  el: fakeEl({ rect: { w: 1200, h: 800 }, contentContainer: true }),
  url: 'https://news.example.com/media/hero-photo.jpg',
  rw: 1200, rh: 800, nw: 2400, nh: 1600, alt: 'Sunset over the valley',
}), newsOcc, true, 10);

// Body photo in <article>: same shape, +10, kept.
await check('B: body photo in <article> is kept', cand({
  el: fakeEl({ rect: { w: 900, h: 600 }, contentContainer: true }),
  url: 'https://news.example.com/media/body-photo.jpg',
  rw: 900, rh: 600, nw: 1800, nh: 1200, alt: 'Crowd at the rally',
}), newsOcc, true, 10);

// Author avatar, 48px, class avatar, Gravatar URL: +1 size, -3 ui class,
// -2 ui url = -4, dropped.
await check('B: author avatar (Gravatar, 48px) is dropped', cand({
  el: fakeEl({ rect: { w: 48, h: 48 }, cls: 'avatar' }),
  url: 'https://www.gravatar.com/avatar/abc123.jpg',
  rw: 48, rh: 48, nw: 96, nh: 96,
}), newsOcc, false, -4);

// Site logo in header: +3 size, +1 natural, -3 ui container, -3 ui class,
// -2 ui url = -4, dropped.
await check('B: site logo in header is dropped', cand({
  el: fakeEl({ rect: { w: 150, h: 40 }, uiContainer: true, cls: 'logo' }),
  url: 'https://news.example.com/static/logo.png',
  rw: 150, rh: 40, nw: 300, nh: 80,
}), newsOcc, false, -4);

// Inline chart as an SVG file, 300px, in <article>: +4 size, +2 natural,
// +2 content, +1 alt, +1 content url = +10, kept. Large SVGs are not
// penalised, only tiny ones are.
await check('B: 300px inline chart SVG in <article> is kept', cand({
  el: fakeEl({ rect: { w: 300, h: 200 }, contentContainer: true }),
  url: 'https://news.example.com/media/chart-2026.svg',
  rw: 300, rh: 200, nw: 600, nh: 400, alt: 'Votes by region', format: 'svg',
}), newsOcc, true, 10);

// ---------- Fixture C: photo gallery grid ----------

const galleryUrls = [];
for (let i = 1; i <= 12; i += 1) {
  galleryUrls.push(`https://photos.example.com/gallery/photo-${String(i).padStart(2, '0')}.jpg`);
}
galleryUrls.push(
  'https://photos.example.com/assets/badge.png',
  'https://photos.example.com/assets/badge.png',
  'https://photos.example.com/assets/badge.png', // same badge URL 3x
  'https://photos.example.com/gallery/photo-hidden.jpg',
);
const galleryOcc = scanPageOccurrences(galleryUrls);

// All 12 grid photos: +4 size, +2 natural, +2 content, +1 alt,
// +1 content url = +10, kept.
for (let i = 1; i <= 12; i += 1) {
  const n = String(i).padStart(2, '0');
  await check(`C: gallery photo ${n} (300x200) is kept`, cand({
    el: fakeEl({ rect: { w: 300, h: 200 }, contentContainer: true }),
    url: `https://photos.example.com/gallery/photo-${n}.jpg`,
    rw: 300, rh: 200, nw: 1200, nh: 800, alt: `Gallery photo ${i}`,
  }), galleryOcc, true, 10);
}

// Credit badge stamped 3x, 60px, class badge: +1 size, -3 ui class,
// +2 content container, -2 ui url, +1 content url (the "photos" host)
// = -1, dropped on its own merits; the repetition penalty
// (occ 3) is not what drops it, and through scanPage occ is 1 anyway.
await check('C: credit badge repeated 3x (60px, badge class) is dropped', cand({
  el: fakeEl({ rect: { w: 60, h: 60 }, contentContainer: true, cls: 'badge' }),
  url: 'https://photos.example.com/assets/badge.png',
  rw: 60, rh: 60, nw: 120, nh: 120,
}), galleryOcc, false, -1);

// Same photo URL appearing 3x (grid + featured + lightbox thumb) is one
// raw entry after dedup, so it keeps at its full +10.
await test('C: same photo URL 3x counts as 1 occurrence (scanPage dedup)', () => {
  const m = scanPageOccurrences([
    'https://photos.example.com/gallery/photo-01.jpg',
    'https://photos.example.com/gallery/photo-01.jpg',
    'https://photos.example.com/gallery/photo-01.jpg',
  ]);
  assert.equal(m.get('https://photos.example.com/gallery/photo-01.jpg'), 1);
});
await check('C: photo shown 3x (same URL) is kept once', cand({
  el: fakeEl({ rect: { w: 300, h: 200 }, contentContainer: true }),
  url: 'https://photos.example.com/gallery/photo-01.jpg',
  rw: 300, rh: 200, nw: 1200, nh: 800, alt: 'Gallery photo 1',
}), galleryOcc, true, 10);

// display:none carousel slide: 0x0, not lazy, natural 1200x800. The
// invisible hard exclude drops it (-100) by design; a slide hidden only
// by transform still has a real rect and would be kept. See report.
await check('C: display:none carousel slide (0x0, not lazy) is dropped as invisible', cand({
  el: fakeEl({ rect: { w: 0, h: 0 }, contentContainer: true }),
  url: 'https://photos.example.com/gallery/photo-hidden.jpg',
  rw: 0, rh: 0, nw: 1200, nh: 800, alt: 'Hidden slide',
}), galleryOcc, false, -100);

// ---------- Fixture D: product page, 6 same-size thumbnails ----------

const thumbUrls = [];
for (let i = 1; i <= 6; i += 1) {
  thumbUrls.push(`https://shop.example.com/products/42/thumb-${i}.jpg`);
}
const prodOcc = scanPageOccurrences([
  ...thumbUrls,
  'https://shop.example.com/products/42/main-photo.jpg',
  'https://shop.example.com/products/42/swatch-red.jpg',
]);

// 6 thumbnails, 100x100, unique URLs, in <main>: +2 size, +2 content,
// +1 alt = +5, kept. Same size does not trigger any penalty; the
// repetition penalty keys on URL, not on size.
for (let i = 1; i <= 6; i += 1) {
  await check(`D: product thumbnail ${i} (100x100) is kept`, cand({
    el: fakeEl({ rect: { w: 100, h: 100 }, contentContainer: true }),
    url: `https://shop.example.com/products/42/thumb-${i}.jpg`,
    rw: 100, rh: 100, nw: 200, nh: 200, alt: `View ${i}`,
  }), prodOcc, true, 5);
}

// Main product image, 800x800: +4 size, +2 natural, +2 content, +1 alt,
// +1 content url = +10, kept.
await check('D: main product image (800x800) is kept', cand({
  el: fakeEl({ rect: { w: 800, h: 800 }, contentContainer: true }),
  url: 'https://shop.example.com/products/42/main-photo.jpg',
  rw: 800, rh: 800, nw: 1600, nh: 1600, alt: 'Blue widget, front view',
}), prodOcc, true, 10);

// Thumbnail inside a <button> (lightbox trigger): +2 size, +2 content,
// +1 alt, -3 inside button = +2, kept.
await check('D: thumbnail inside <button> is kept', cand({
  el: fakeEl({ rect: { w: 100, h: 100 }, contentContainer: true, inButton: true }),
  url: 'https://shop.example.com/products/42/thumb-1.jpg',
  rw: 100, rh: 100, nw: 200, nh: 200, alt: 'View 1',
}), prodOcc, true, 2);

// 60px colour swatch inside a <button>, no alt: +1 size, +2 content,
// -3 inside button = 0, DROPPED since 1.4.0: a small image (<=64px)
// needs a clearly positive score (2+), not merely score 0.
await check('D: 60px swatch in <button> with no alt is dropped at score 0 (boundary)', cand({
  el: fakeEl({ rect: { w: 60, h: 60 }, contentContainer: true, inButton: true }),
  url: 'https://shop.example.com/products/42/swatch-red.jpg',
  rw: 60, rh: 60, nw: 120, nh: 120,
}), prodOcc, false, 0);

// What-if: the same thumbnail URL 6x would score +5 - 4 = +1, still kept,
// so even if the repetition penalty were reachable it would not drop a
// real thumbnail.
await check('D what-if: thumbnail at occ 6 is still kept', cand({
  el: fakeEl({ rect: { w: 100, h: 100 }, contentContainer: true }),
  url: 'https://shop.example.com/products/42/thumb-1.jpg',
  rw: 100, rh: 100, nw: 200, nh: 200, alt: 'View 1',
}), occ('https://shop.example.com/products/42/thumb-1.jpg', 6), true, 1);

// ---------- Fixture E: lazy-loaded images ----------

const lazyOcc = scanPageOccurrences([
  'https://cdn.example.com/photos/lazy-1.jpg',
  'https://cdn.example.com/photos/lazy-2.jpg',
  'https://cdn.example.com/pics/lazy-9.jpg',
  'https://cdn.example.com/static/logo.png',
  'https://tracker.example.com/pixel.gif',
]);

// Lazy photo, 0x0 before load, data-src resolved (fromLazy): the size
// band scores 0 (unknown, not tiny), +2 content, +1 alt, +1 content url
// = +4, kept.
await check('E: lazy photo (0x0, fromLazy) in <main> is kept', cand({
  el: fakeEl({ rect: { w: 0, h: 0 }, contentContainer: true }),
  url: 'https://cdn.example.com/photos/lazy-1.jpg',
  rw: 0, rh: 0, alt: 'Lazy loaded photo', fromLazy: true,
}), lazyOcc, true, 4);

// Lazy photo already in viewport, rendered 400x300: +4 size, +2 content,
// +1 alt, +1 content url = +8, kept.
await check('E: lazy photo with rendered size is kept', cand({
  el: fakeEl({ rect: { w: 400, h: 300 }, contentContainer: true }),
  url: 'https://cdn.example.com/photos/lazy-2.jpg',
  rw: 400, rh: 300, alt: 'Lazy loaded photo', fromLazy: true,
}), lazyOcc, true, 8);

// Lazy photo with no other signals at all: 0x0 fromLazy scores 0 and
// nothing else adds or subtracts, so it keeps at exactly 0.
await check('E: lazy photo with no other signals is kept at score 0 (boundary)', cand({
  el: fakeEl({ rect: { w: 0, h: 0 } }),
  url: 'https://cdn.example.com/pics/lazy-9.jpg',
  rw: 0, rh: 0, fromLazy: true,
}), lazyOcc, true, 0);

// Lazy logo in header: 0 size band, -3 ui container, -3 ui class,
// -2 ui url = -8, dropped. fromLazy alone does not rescue UI chrome.
await check('E: lazy logo in header is dropped', cand({
  el: fakeEl({ rect: { w: 0, h: 0 }, uiContainer: true, cls: 'logo' }),
  url: 'https://cdn.example.com/static/logo.png',
  rw: 0, rh: 0, fromLazy: true,
}), lazyOcc, false, -8);

// 1x1 placeholder whose data-src never resolved (not fromLazy): the
// tracking-pixel hard exclude drops it (-100).
await check('E: unresolved 1x1 placeholder is dropped as tracking pixel', cand({
  el: fakeEl({ rect: { w: 1, h: 1 } }),
  url: 'https://tracker.example.com/pixel.gif',
  rw: 1, rh: 1, nw: 1, nh: 1, format: 'gif',
}), lazyOcc, false, -100);

console.log(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  console.log('Failures:');
  for (const f of failures) console.log(' -', f);
  process.exit(1);
}
