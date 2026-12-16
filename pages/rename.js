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
 * ImgFetch, pages/rename.js
 * Extracted from pages/rename.html: MV3 blocks inline scripts (CSP),
 * so page logic must live in an external file.
 */
  (() => {
'use strict';
const UI = window.ImgFetchUI;

/* B: runtime localization. Classic script: no static imports, so the
 * i18n module loads lazily; English defaults stay until it resolves. */
let __t = null;
(async () => {
  try {
    const { initI18n, t, applyI18n, onLanguageChange } = await import('../shared/i18n.js');
    await initI18n();
    __t = t;
    applyI18n();
    onLanguageChange(() => { applyI18n(); paintFormatHint(); });
  } catch { /* English defaults remain */ }
})();

/* L2: the URL guard lives in core/urls.js (classic script here, so it
 * loads by dynamic import). Validation fails closed until it arrives:
 * no preview load and no download message with an unvetted URL. */
const urlsReady = import('../core/urls.js').catch(() => null);

/** Translate a key; falls back to the given English when i18n is unavailable. */
function tr(key, english, vars) {
  if (__t) {
    try { return __t(key, vars); } catch { /* fall through */ }
  }
  return english;
}

const q = new URLSearchParams(location.search);

const format = q.get('format') || 'as-is';
const mode = q.get('mode') || 'smart';
const pageUrl = q.get('pageUrl') || '';
const tabId = q.get('tabId') || '';
let srcUrl = '';

/**
 * L2: normalizeUrl (scheme allowlist, embedded credentials rejected,
 * data: size cap) plus the private-network rule with the same-host
 * page exception. Anything else becomes '' so it can never reach
 * preview.src or the download message. blob: and data:image/ are
 * real image sources and stay allowed.
 */
async function toSafeImageUrl(raw) {
  const urls = await urlsReady;
  if (!urls || !raw) return '';
  const normalized = urls.normalizeUrl(raw, pageUrl || undefined);
  if (!normalized) return '';
  if (urls.isPrivateNetworkFetchBlocked(normalized, pageUrl)) return '';
  return normalized;
}

const $ = (id) => document.getElementById(id);
UI.applyTheme('system');

/**
 * D1: the suggested filename arrives asynchronously (the worker may need
 * to wake first), while the field is focused for immediate typing. Once
 * the user has typed anything, a late suggestion must never overwrite
 * their text, or the download silently uses the automatic name.
 */
let userEdited = false;
$('filename').addEventListener('input', () => { userEdited = true; });

async function init() {
  srcUrl = await toSafeImageUrl(q.get('src'));
  if (srcUrl) {
    $('preview').referrerPolicy = 'no-referrer'; // before src
    $('preview').src = srcUrl;
  }
  try {
    const { settings } = await UI.send('GET_SETTINGS');
    UI.applyTheme(settings.theme);
    const res = await UI.send('SUGGEST_FILENAME', { srcUrl, format, pageUrl });
    if (res && res.name && !userEdited) $('filename').value = res.name;
  } catch {
    /* fall back to URL hint, but never over user-typed text */
    try {
      if (!userEdited) $('filename').value = (srcUrl.split('/').pop() || 'image').split('?')[0] || 'image';
    } catch { /* malformed URL; keep default filename */ }
  }
  paintFormatHint();
  $('filename').focus();
  $('filename').select();
}

function paintFormatHint() {
  const fmt = format && format !== 'as-is' ? format.toUpperCase() : tr('rename_originalFormat', 'original format');
  $('formatHint').textContent = tr('rename_formatHint', `Will be saved as ${fmt}. The correct extension is added automatically.`, { format: fmt });
}

$('btnSave').addEventListener('click', async () => {
  const customName = $('filename').value.trim();
  $('btnSave').disabled = true;
  try {
    // Re-vet at click time; a URL that never validated sends nothing.
    const safeSrcUrl = srcUrl || await toSafeImageUrl(q.get('src'));
    if (safeSrcUrl) {
      await UI.send('DOWNLOAD_IMAGE', { srcUrl: safeSrcUrl, mode, format, customName, pageUrl, tabId });
    }
  } finally {
    window.close();
  }
});
$('btnCancel').addEventListener('click', () => window.close());
$('filename').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btnSave').click();
  if (e.key === 'Escape') window.close();
});

init();
  })();