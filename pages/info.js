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
 * ImgFetch, pages/info.js
 * Image info page: details + every download action + copyable link.
 */
import { parseExif } from '../core/exif.js';
import { initI18n, t, applyI18n, onLanguageChange } from '../shared/i18n.js';
import { isPrivateNetworkFetchBlocked, isRedirectBlocked, fetchGuardedRedirects, normalizeUrl } from '../core/urls.js';

(() => {
  'use strict';
  const UI = window.ImgFetchUI;

  // B: runtime localization. No top-level await; init() awaits i18nReady.
  const i18nReady = initI18n();
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const srcUrl = params.get('src') || '';
  const tabId = params.get('tabId') || '';
  const pageUrl = params.get('pageUrl') || '';

  document.addEventListener('DOMContentLoaded', init);

  /** Fetch just the file head (EXIF lives at the start) with a size cap. */
  async function fetchHead(url, maxBytes) {
    // B2: the info page fetches with extension privileges, apply the same
    // private-network rule as the worker (with the same-host exception).
    // L2-adjacent: normalize first so credential URLs and odd schemes
    // never reach this privileged fetch.
    const normalized = normalizeUrl(url, pageUrl || undefined);
    if (!normalized || !/^https?:\/\//i.test(normalized)) return null;
    if (isPrivateNetworkFetchBlocked(normalized, pageUrl)) return null;
    // Phase 6 (F-P6-12): the pre-flight check above vets the URL the
    // fetch STARTS at, but fetch() follows redirects silently, so a
    // public URL could bounce the request onto a private address and
    // this page would read its head. The final URL is re-checked here
    // before any byte is read, and the fetch has a timeout: it used to
    // hang the info page forever on a slow host.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    let res;
    try {
      // M2: manual redirects, each Location vetted before requesting.
      res = await fetchGuardedRedirects(fetch, normalized, {
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal,
      }, pageUrl);
    } catch {
      clearTimeout(timer);
      return null;
    }
    if (!res.ok || !res.body) {
      clearTimeout(timer);
      return null;
    }
    if (isRedirectBlocked(res.url, pageUrl)) {
      clearTimeout(timer);
      try { await res.body.cancel(); } catch { /* already closed */ }
      return null;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.length, maxBytes - total);
      chunks.push(value.subarray(0, take));
      total += take;
      if (total >= maxBytes) {
        // Best-effort: the reader may already be closed; we already have
        // the bytes we need.
        reader.cancel().catch(() => {});
        break;
      }
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) {
      out.set(c, o);
      o += c.length;
    }
    clearTimeout(timer);
    return out;
  }

  async function readExif(url) {
    if (!/^https?:/i.test(url)) return null;
    const head = await fetchHead(url, 262144);
    if (!head) return null;
    return parseExif(head);
  }

  function formatExifDate(raw) {
    const m = /^(\d{4}):(\d{2}):(\d{2})[ ](\d{2}):(\d{2})/.exec(String(raw || ''));
    if (!m) return String(raw || '-');
    return `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}`;
  }

  async function init() {
    await i18nReady;
    applyI18n();
    onLanguageChange(() => applyI18n());
    try {
      const { settings } = await UI.send('GET_SETTINGS');
      UI.applyTheme(settings.theme);
    } catch {
      UI.applyTheme('system');
    }
    if (!srcUrl) {
      fail(t('info_noImage'));
      return;
    }
    let info;
    try {
      ({ info } = await UI.send('GET_IMAGE_INFO', { srcUrl, tabId, pageUrl }));
    } catch (err) {
      fail(err.message);
      return;
    }
    // Preview loads from the image host: no referrer, and never a
    // private-network or credential URL unless it is the page's own host.
    $('preview').referrerPolicy = 'no-referrer';
    const previewUrl = normalizeUrl(info.url, pageUrl || undefined);
    if (previewUrl && !isPrivateNetworkFetchBlocked(previewUrl, pageUrl)) {
      $('preview').src = previewUrl;
    }
    $('preview').alt = info.alt || t('preview_imagePreview');
    $('link').value = info.url;

    const kv = $('kv');
    const rows = [
      [t('kv_fileName'), info.filename || t('ui_fallbackName')],
      [t('kv_dimensions'), UI.formatDims(info.width, info.height)],
      [t('kv_format'), (info.format || t('kv_unknownFormat')).toUpperCase()],
      [t('kv_shownAt'), info.renderedWidth ? t('info_shownAtValue', { w: info.renderedWidth, h: info.renderedHeight }) : '-'],
    ];
    if (info.alt) rows.push([t('kv_altText'), info.alt]);
    for (const [k, v] of rows) {
      kv.append(UI.el('dt', k), UI.el('dd', v));
    }

    // EXIF (JPEG): camera, date taken, orientation, GPS, read from the file head.
    try {
      const exif = await readExif(info.url);
      if (exif) {
        const kvExif = UI.el('dl', null, 'kv');
        kvExif.style.marginTop = '12px';
        const erows = [];
        if (exif.make || exif.model) erows.push([t('kv_camera'), [exif.make, exif.model].filter(Boolean).join(' ')]);
        if (exif.dateTaken || exif.dateTime) erows.push([t('kv_takenOn'), formatExifDate(exif.dateTaken || exif.dateTime)]);
        if (exif.pixelWidth) erows.push([t('kv_fullSize'), t('info_shownAtValue', { w: exif.pixelWidth, h: exif.pixelHeight })]);
        if (exif.gps) erows.push([t('kv_location'), `${exif.gps.lat}, ${exif.gps.lng}`]);
        if (erows.length) {
          const h = UI.el('h3', t('kv_photoDetails'));
          h.style.cssText = 'font-size:13px;margin:14px 0 6px;color:var(--muted)';
          kv.after(h);
          for (const [k, v] of erows) kvExif.append(UI.el('dt', k), UI.el('dd', v));
          h.after(kvExif);
          // L9: GPS coordinates can reveal where someone lives or works.
          if (exif.gps) {
            const warn = UI.el('p', t('info_gpsWarning'), 'small');
            warn.style.cssText = 'color:var(--warning,#b7791f);font-size:12px;margin:8px 0 0;line-height:1.5;';
            kvExif.after(warn);
            const stripBtn = UI.el('button', t('info_stripButton'), 'btn');
            stripBtn.style.marginTop = '8px';
            stripBtn.addEventListener('click', async () => {
              stripBtn.disabled = true;
              try {
                await UI.send('DOWNLOAD_STRIPPED', { url: info.url, pageUrl: info.pageUrl });
                UI.toast(t('info_stripped'));
              } catch (err) {
                UI.toast(err.message || t('info_stripFailed'));
                stripBtn.disabled = false;
              }
            });
            warn.after(stripBtn);
          }
        }
      }
    } catch {
      /* EXIF is best-effort */
    }

    $('loading').hidden = true;
    $('content').hidden = false;

    const dl = (mode, format) => async () => {
      try {
        await UI.send('DOWNLOAD_IMAGE', { srcUrl: info.url, mode, format: format || 'as-is', pageUrl, tabId });
        UI.toast(t('notice_queued'));
      } catch (err) {
        UI.toast(err.message);
      }
    };
    $('btnDownload').addEventListener('click', dl('smart'));
    $('btnPng').addEventListener('click', dl('smart', 'png'));
    $('btnJpg').addEventListener('click', dl('smart', 'jpg'));
    $('btnWebp').addEventListener('click', dl('smart', 'webp'));
    $('btnAvif').addEventListener('click', dl('smart', 'avif'));
    $('btnOpen').addEventListener('click', async () => {
      // The worker opens the new tab: it handles download-forcing
      // servers (Content-Disposition), blob:/data: images and clear
      // failure messages, none of which a bare tabs.create here could.
      try {
        await UI.send('OPEN_ORIGINAL', { srcUrl: info.url, pageUrl, tabId });
      } catch (err) {
        UI.toast(err.message || t('info_cannotOpenTab'));
      }
    });
    $('btnCopy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(info.url);
        UI.toast(t('notice_copiedLink'));
      } catch {
        $('link').select();
        UI.toast(t('info_copyManual'));
      }
    });
    $('link').addEventListener('click', (e) => e.target.select());
  }

  function fail(message) {
    const loading = $('loading');
    loading.textContent = '';
    loading.append(UI.el('p', message, 'muted'));
  }
})();
