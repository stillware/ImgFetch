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
 * ImgFetch deep-security audit regression tests, plain Node:
 *   node tests/test-deep-security.mjs
 * One section per audit finding (H1, M1-M4, L1-L9). Behavioural
 * wherever the logic is importable; static wiring assertions only
 * where the code needs a browser DOM (worker, popup, overlay).
 */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getExtensionFromUrl, fetchGuardedRedirects, normalizeUrl,
} from '../core/urls.js';
import { isSafeSvgUrl, sanitizeSvgDocument } from '../core/svg.js';
import { sanitizeCandidates, bulkItemPayload } from '../core/bulk-payload.js';
import { senderKind, isTrustedBroadcastSender, isValidCaptureId } from '../core/validation.js';
import { safeZipName, createZipParts } from '../core/zip.js';
import { normalizeSettings, summarizeSettingsImport } from '../core/settings.js';
import { fetchImageBytes } from '../core/history.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
let failed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    failed += 1;
    failures.push(`${name}: ${err.message}`);
  }
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
function fakeResponse({ status = 200, url = '', location = null, bytes = PNG, type = 'image/png' } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    url,
    headers: {
      get: (n) => {
        if (n === 'location') return location;
        if (n === 'content-type') return type;
        if (n === 'content-length') return String(bytes.length);
        return null;
      },
    },
    body: {
      cancel: async () => {},
      getReader: () => {
        let sent = false;
        return {
          read: async () => {
            if (sent) return { done: true };
            sent = true;
            return { done: false, value: bytes };
          },
          cancel: async () => {},
          releaseLock: () => {},
        };
      },
    },
    arrayBuffer: async () => bytes.buffer,
  };
}

/* H1: SVG fail-closed, data: payloads, inline SVG, extension mapping */
await test('H1: getExtensionFromUrl maps svg+xml (and x-icon) to real extensions', () => {
  assert.equal(getExtensionFromUrl('data:image/svg+xml,%3Csvg%3E'), 'svg');
  assert.equal(getExtensionFromUrl('data:image/svg+xml;base64,PHN2Zz4='), 'svg');
  assert.equal(getExtensionFromUrl('data:image/x-icon;base64,AA=='), 'ico');
  assert.equal(getExtensionFromUrl('https://cdn.example/a.svg'), 'svg');
});

await test('H1: worker sanitizes by flag, not scheme, and fails closed', () => {
  const sw = read('background/service-worker.js');
  assert.ok(sw.includes('opts.internal'), 'internal wrapper flag exists');
  assert.ok(!sw.includes("startsWith('data:')) return finalUrl"), 'no data: scheme exemption');
  assert.ok(/maybeSanitizeSvg[\s\S]{0,600}throw new Error\(friendlyError\('convert-failed'\)\)/.test(sw),
    'sanitize failure throws instead of saving raw');
  const off = read('offscreen/offscreen.js');
  assert.ok(off.includes("msg.srcUrl.startsWith('data:')"), 'offscreen sanitizes data: SVG payloads');
  assert.ok(off.includes('dataUrlToBytes(msg.srcUrl)'), 'data: SVG decoded locally, capped');
  assert.ok(!sw.includes('tabs.create({ url: dataUrl })') || sw.includes("data:image\\/svg\\+xml"),
    'no top-level data: SVG tab');
});

/* M1: candidates cannot bypass the private-network guard */
await test('M1: sanitizeCandidates drops private/credential/scheme candidates', () => {
  const out = sanitizeCandidates([
    { u: 'http://127.0.0.1/admin.png' },
    { u: 'http://192.168.1.1/router.png' },
    { u: 'https://user:pass@cdn.example/a.png' },
    { u: 'javascript:alert(1)' },
    { u: 'https://cdn.example/ok.png', w: 800 },
    { u: 'data:image/png;base64,iVBORw0KGgo=' },
  ], 'https://example.com/page');
  assert.deepEqual(out.map((c) => c.u), [
    'https://cdn.example/ok.png',
    'data:image/png;base64,iVBORw0KGgo=',
  ]);
});

await test('M1: same-host private candidate survives; no pageUrl fails closed', () => {
  const same = sanitizeCandidates([{ u: 'http://192.168.1.5/a.png' }], 'http://192.168.1.5/gallery');
  assert.equal(same.length, 1);
  assert.equal(sanitizeCandidates([{ u: 'http://192.168.1.5/a.png' }]), null);
  const payload = bulkItemPayload(
    { srcUrl: 'https://example.com/a.png', candidates: [{ u: 'http://10.0.0.1/a.png' }] },
    { mode: 'normal', pageUrl: 'https://example.com/' },
  );
  assert.equal(payload.candidates, null);
});

await test('M1: worker checks upgraded, smart and open-original candidate URLs', () => {
  const sw = read('background/service-worker.js');
  assert.ok(sw.includes('checkPublicFetch(upgraded.url, pageUrl)'));
  assert.ok(sw.includes('checkPublicFetch(candidate.url, pageUrl)'));
  assert.ok(sw.includes('isPrivateNetworkFetchBlocked(winner, pageUrl)'));
  assert.ok(sw.includes('safeCandidates'), 'candidates filtered before in-page probing');
});

/* M2: manual redirects with per-hop validation */
await test('M2: redirect to a private address is never requested', async () => {
  const requested = [];
  const fetcher = async (u, init) => {
    requested.push(u);
    assert.equal(init.redirect, 'manual');
    return fakeResponse({ status: 302, url: u, location: 'http://169.254.169.254/latest/meta-data' });
  };
  await assert.rejects(
    fetchGuardedRedirects(fetcher, 'https://cdn.example/a.png', {}, 'https://example.com/'),
    /blocked-redirect/,
  );
  assert.deepEqual(requested, ['https://cdn.example/a.png']);
});

await test('M2: public redirect chain is followed, relative Location resolved', async () => {
  const requested = [];
  const fetcher = async (u) => {
    requested.push(u);
    if (requested.length === 1) return fakeResponse({ status: 301, url: u, location: '/b.png' });
    return fakeResponse({ status: 200, url: u });
  };
  const res = await fetchGuardedRedirects(fetcher, 'https://cdn.example/a.png', {}, 'https://example.com/');
  assert.equal(res.status, 200);
  assert.deepEqual(requested, ['https://cdn.example/a.png', 'https://cdn.example/b.png']);
});

await test('M2: credential redirect target and redirect loops are refused', async () => {
  const cred = async (u) => fakeResponse({ status: 302, url: u, location: 'https://user:pass@cdn.example/b.png' });
  await assert.rejects(fetchGuardedRedirects(cred, 'https://cdn.example/a.png', {}, ''), /blocked-redirect/);
  const loop = async (u) => fakeResponse({ status: 302, url: u, location: 'https://cdn.example/loop.png' });
  await assert.rejects(fetchGuardedRedirects(loop, 'https://cdn.example/a.png', {}, ''), /too-many-redirects/);
});

await test('M2: credentials are dropped on a cross-origin redirect hop', async () => {
  const seen = [];
  const fetcher = async (u, init) => {
    seen.push([u, init.credentials]);
    if (seen.length === 1) return fakeResponse({ status: 302, url: u, location: 'https://other.example/b.png' });
    return fakeResponse({ status: 200, url: u });
  };
  await fetchGuardedRedirects(fetcher, 'https://cdn.example/a.png',
    { credentials: 'include' }, 'https://cdn.example/page');
  assert.deepEqual(seen, [
    ['https://cdn.example/a.png', 'include'],
    ['https://other.example/b.png', 'omit'],
  ]);
});

await test('M2: history fetchImageBytes vets redirect hops before requesting', async () => {
  const requested = [];
  const fetcher = async (u) => {
    requested.push(u);
    return fakeResponse({ status: 302, url: u, location: 'http://127.0.0.1/secret.png' });
  };
  await assert.rejects(
    fetchImageBytes(fetcher, 'https://cdn.example/a.png', { pageUrl: 'https://example.com/' }),
    /blocked-redirect/,
  );
  assert.equal(requested.length, 1);
});

await test('M2: capped fetchers all route through the manual-redirect guard', () => {
  assert.ok(read('offscreen/offscreen.js').includes('fetchGuardedRedirects(fetch, url'));
  assert.ok(read('pages/info.js').includes('fetchGuardedRedirects(fetch, normalized'));
  assert.ok(read('background/service-worker.js').includes('fetchGuardedRedirects(fetch, url'));
  assert.ok(read('core/history.js').includes('fetchGuardedRedirects(fetcher, url'));
});

/* M3: SVG URL policy */
await test('M3: isSafeSvgUrl rejects private hosts and credential URLs', () => {
  for (const u of ['https://127.0.0.1/a.png', 'http://10.0.0.1/a.png',
    'https://printer.local/a.png', 'https://[::1]/a.png',
    'https://user:pass@cdn.example/a.png']) {
    assert.equal(isSafeSvgUrl(u), false, u);
  }
  assert.equal(isSafeSvgUrl('https://cdn.example/a.png'), true);
  assert.equal(isSafeSvgUrl('#grad'), true);
});

await test('M3: <a href> allows only fragments and public https', () => {
  assert.equal(isSafeSvgUrl('https://example.com/', { element: 'a' }), true);
  assert.equal(isSafeSvgUrl('#section', { element: 'a' }), true);
  assert.equal(isSafeSvgUrl('http://example.com/', { element: 'a' }), false);
  assert.equal(isSafeSvgUrl('data:image/png;base64,AA==', { element: 'a' }), false);
  assert.equal(isSafeSvgUrl('https://127.0.0.1/', { element: 'a' }), false);
});

await test('M3: nested data:image/svg+xml is rejected however it is dressed', () => {
  const b64 = (s) => Buffer.from(s).toString('base64');
  for (const u of [
    'data:image/svg+xml,<svg onload=alert(1)></svg>',
    'data:image/svg+xml;base64,' + b64('<svg><foreignObject><body onload=alert(1)></foreignObject></svg>'),
    'data:image/svg+xml;base64,' + b64('<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>'),
    'data:image/svg+xml,<svg><rect/></svg>',
  ]) {
    assert.equal(isSafeSvgUrl(u), false, u.slice(0, 60));
  }
  assert.equal(isSafeSvgUrl('data:image/png;base64,iVBORw0KGgo='), true);
});

await test('M3: sanitizer strips private <image> href and http <a> href', () => {
  const mk = (tag, attrs) => ({
    tagName: tag,
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    remove() { this.removed = true; },
    removeAttribute(name) { this.attributes = this.attributes.filter((a) => a.name !== name); },
    setAttribute(name, value) { this.attributes.push({ name, value }); },
  });
  const img = mk('image', { href: 'http://192.168.1.1/x.png' });
  const link = mk('a', { href: 'http://example.com/' });
  const okLink = mk('a', { href: 'https://example.com/' });
  const doc = { querySelectorAll: () => [img, link, okLink] };
  sanitizeSvgDocument(doc);
  assert.equal(img.attributes.length, 0);
  assert.equal(link.attributes.length, 0);
  assert.equal(okLink.attributes.length, 1);
});

/* M4: Firefox sender classification */
await test('M4: senderKind accepts moz-extension only with matching sender id', () => {
  assert.equal(senderKind(
    { id: 'imgfetch@stillware', url: 'moz-extension://uuid-1/options/options.html', tab: { id: 2 } },
    'imgfetch@stillware',
  ), 'extension');
  assert.equal(senderKind(
    { id: 'someone-else', url: 'moz-extension://uuid-1/options/options.html' },
    'imgfetch@stillware',
  ), 'unknown');
  assert.equal(senderKind(
    { id: 'abc', url: 'chrome-extension://xyz/popup/popup.html' }, 'abc',
  ), 'unknown');
  assert.equal(senderKind(
    { id: 'abc', url: 'https://example.com/', tab: { id: 1 } }, 'abc',
  ), 'content');
});

/* L1/L2: popup thumbs, view/rename guards (wiring) */
await test('L1: popup thumbs set referrerPolicy before src and block private hosts', () => {
  const popup = read('popup/popup.js');
  const fn = popup.slice(popup.indexOf('function setThumbSource'));
  assert.ok(fn.indexOf("imgEl.referrerPolicy = 'no-referrer'") < fn.indexOf('imgEl.src = normalized'),
    'referrerPolicy assigned before src');
  assert.ok(popup.includes('isPrivateNetworkFetchBlocked(normalized, pageUrl)'));
});

await test('L2: view and rename normalize and private-check their URL parameter', () => {
  const view = read('pages/view.js');
  assert.ok(view.includes('normalizeUrl(src, pageUrl'));
  assert.ok(view.includes('new URL(normalized)'));
  assert.ok(view.includes("parsed.protocol === 'http:' || parsed.protocol === 'https:'"));
  assert.ok(view.includes('!parsed.username && !parsed.password'));
  assert.ok(view.includes('isPrivateNetworkFetchBlocked(parsed.href, pageUrl)'));
  assert.ok(view.includes('show(parsed.href, parsed.href)'));
  const rename = read('pages/rename.js');
  assert.ok(rename.includes("import('../core/urls.js')"));
  assert.ok(rename.includes('isPrivateNetworkFetchBlocked(normalized, pageUrl)'));
  assert.equal(normalizeUrl('https://user:pass@example.com/a.png'), null);
});

/* L3: in-page Copy Image cap + redirect re-check (wiring) */
await test('L3: in-page Copy streams under a cap and re-checks redirects', () => {
  const sw = read('background/service-worker.js');
  assert.ok(sw.includes('MAX_COPY_BYTES = 50_000_000'));
  assert.ok(sw.includes("redirect: 'manual'"));
  assert.ok(sw.includes('redirectBlocked'));
  assert.ok(!sw.includes('const b = await res.blob();\n            if (b && String(b.type'),
    'uncapped res.blob() copy path is gone');
});

/* L4: broadcast sender kinds */
await test('L4: content scripts cannot spoof broadcasts', () => {
  const content = { id: 'abc', url: 'https://example.com/', tab: { id: 3 } };
  const worker = { id: 'abc', url: 'chrome-extension://abc/background/service-worker.js' };
  for (const type of ['NOTICE', 'NOTICE_TEXT', 'QUEUE_UPDATE', 'SCAN_DONE', 'HISTORY_THUMB', 'CAPTURE_PROGRESS']) {
    assert.equal(isTrustedBroadcastSender(content, 'abc', type), false, type);
    assert.equal(isTrustedBroadcastSender(worker, 'abc', type), true, type);
  }
  assert.equal(isTrustedBroadcastSender(content, 'abc', 'SCAN_PROGRESS'), true);
  assert.equal(isTrustedBroadcastSender({ id: 'other', url: worker.url }, 'abc', 'NOTICE'), false);
  assert.ok(read('options/options.js').includes('isTrustedBroadcastSender'));
  assert.ok(read('background/service-worker.js').includes('isTrustedBroadcastSender(sender, chrome.runtime.id, msg.type)'));
});

/* L5: overlay trusted keys + closure state (wiring) */
await test('L5: overlay ignores untrusted keys and keeps state in the closure', () => {
  const overlay = read('content/overlay.js');
  assert.ok(!overlay.includes("setAttribute('data-imgfetch-selecting'"));
  assert.ok(!overlay.includes("hasAttribute('data-imgfetch-selecting'"));
  assert.ok((overlay.match(/!e\.isTrusted/g) || []).length >= 4);
  assert.ok(overlay.includes('let selecting = false'));
});

/* L6: ZIP reserved names */
await test('L6: safeZipName prefixes every Windows reserved device name', () => {
  for (const name of ['CON', 'con.png', 'PRN.jpg', 'AUX', 'NUL.gif', 'COM1.png', 'com9', 'LPT1.webp', 'lpt9']) {
    assert.ok(safeZipName(name).startsWith('_'), name);
  }
  assert.equal(safeZipName('console.png'), 'console.png');
  assert.equal(safeZipName('photo.png'), 'photo.png');
  const { parts } = createZipParts([{ name: 'CON.png', data: PNG }]);
  const text = Buffer.concat(parts.map((p) => Buffer.from(p))).toString('latin1');
  assert.ok(text.includes('_CON.png'));
});

/* L7: settings import confirmation + boolean coercion */
await test('L7: autoCollapseQueue coerces and import summary names the changes', () => {
  assert.equal(normalizeSettings({ autoCollapseQueue: 'yes' }).autoCollapseQueue, false);
  assert.equal(normalizeSettings({ autoCollapseQueue: 1 }).autoCollapseQueue, false);
  assert.equal(normalizeSettings({ autoCollapseQueue: true }).autoCollapseQueue, true);
  assert.equal(normalizeSettings({}).autoCollapseQueue, true);
  const lines = summarizeSettingsImport(
    { theme: 'system', historyEnabled: true },
    { theme: 'dark', sitePrefs: { 'example.com': 'disabled' } },
  );
  assert.ok(lines.some((l) => l === 'theme: system -> dark'), lines.join(';'));
  const prefLine = lines.find((l) => l.startsWith('sitePrefs:'));
  assert.ok(prefLine, lines.join(';'));
  const prefHosts = prefLine.split('site(s): ')[1].split(', ');
  assert.deepEqual(prefHosts, ['example.com']);
  assert.deepEqual(summarizeSettingsImport({}, {}), []);
  const options = read('options/options.js');
  assert.ok(options.includes('summarizeSettingsImport(settings, imported)'));
  assert.ok(options.includes('UI.confirmDialog'));
});

/* L8: CSP */
await test('L8: extension_pages CSP carries the tightened directives', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const csp = manifest.content_security_policy.extension_pages;
  for (const directive of ["script-src 'self'", "object-src 'self'", "base-uri 'self'",
    "form-action 'none'", "frame-src 'none'"]) {
    assert.ok(csp.includes(directive), directive);
  }
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp));
  // No shipped page needs a form, frame or base element.
  for (const rel of ['popup/popup.html', 'options/options.html', 'pages/view.html',
    'pages/rename.html', 'pages/info.html', 'offscreen/offscreen.html']) {
    assert.ok(!/<(?:form|iframe|frame|base)[\s>]/i.test(read(rel)), rel);
  }
});

/* L9: crypto ids */
await test('L9: capture/view/zip ids use crypto.getRandomValues', () => {
  const sw = read('background/service-worker.js');
  assert.ok(sw.includes('crypto.getRandomValues'));
  assert.ok(!/Math\.random\s*\(/.test(sw), 'no Math.random left in the worker');
  assert.equal(isValidCaptureId('cap-1700000000000-4294967295'), true);
  assert.equal(isValidCaptureId('cap-1700000000000-123'), true, 'legacy ids still valid');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  console.log('Failures:');
  for (const f of failures) console.log(' -', f);
  process.exit(1);
}
