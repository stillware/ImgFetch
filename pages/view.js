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
 * ImgFetch, pages/view.js
 * Original-image viewer (1.4.0). The worker opens this page when a
 * direct tab navigation would download the image instead of showing
 * it (Content-Disposition: attachment / download content type), and
 * for data:/page-blob: images that have no navigable URL. An <img>
 * subresource ignores Content-Disposition, so the image displays.
 *   view.html?src=<http(s) URL>   display that URL
 *   view.html#view-<id>           display the data URL the worker
 *                                 stored in session storage
 */
import { initI18n, t, applyI18n, onLanguageChange } from '../shared/i18n.js';
import { normalizeUrl, isPrivateNetworkFetchBlocked } from '../core/urls.js';

const i18nReady = initI18n();

async function init() {
  await i18nReady;
  applyI18n();
  onLanguageChange(() => applyI18n());
  const img = document.getElementById('shot');
  const status = document.getElementById('status');
  const link = document.getElementById('directLink');
  const params = new URLSearchParams(location.search);
  const src = params.get('src') || '';
  const pageUrl = params.get('pageUrl') || '';
  const hashId = location.hash.replace(/^#/, '');

  const show = (url, directUrl) => {
    img.addEventListener('load', () => {
      status.textContent = `${img.naturalWidth} × ${img.naturalHeight}`;
    }, { once: true });
    img.addEventListener('error', () => {
      // Honest failure: the image could not be displayed here (for
      // example hotlink protection). The direct link stays available;
      // the user decides whether to follow it.
      img.hidden = true;
      status.textContent = t('info_cannotOpenTab');
      if (directUrl) link.hidden = false;
    }, { once: true });
    if (directUrl) link.href = directUrl;
    img.referrerPolicy = 'no-referrer'; // before src, always
    img.src = url;
  };

  // L2: the src parameter is untrusted input to an extension page.
  // Normalize it (scheme allowlist, embedded credentials rejected)
  // and apply the private-network rule, with the same-host exception
  // for the page the image came from. A blocked URL is never loaded
  // and never offered as the direct link.
  const normalized = normalizeUrl(src, pageUrl || undefined);
  // Re-parse and rebuild from the URL object: only http(s), no
  // embedded credentials, and the value handed to the DOM is the
  // parsed URL's own href, never the raw query parameter.
  let parsed = null;
  try { parsed = normalized ? new URL(normalized) : null; } catch { parsed = null; }
  if (parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:')
    && !parsed.username && !parsed.password
    && !isPrivateNetworkFetchBlocked(parsed.href, pageUrl)) {
    show(parsed.href, parsed.href);
    return;
  }
  if (/^view-\d+-\d{1,10}$/.test(hashId)) {
    try {
      const key = `imgfetch.${hashId}`;
      const stored = (await chrome.storage.session.get(key))[key];
      await chrome.storage.session.remove(key).catch(() => {});
      if (stored && typeof stored.dataUrl === 'string' && stored.dataUrl.startsWith('data:image/')) {
        show(stored.dataUrl, '');
        return;
      }
    } catch {
      /* fall through to the failure message */
    }
  }
  img.hidden = true;
  status.textContent = t('info_cannotOpenTab');
}

document.addEventListener('DOMContentLoaded', init);
