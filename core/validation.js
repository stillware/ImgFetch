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
 * ImgFetch, core/validation.js
 * Message + sender validation for the background service worker.
 * Every runtime message is checked here before it is routed.
 */

import { LOCALES } from '../shared/i18n.js';

export const MESSAGE_TYPES = new Set([
  // Popup / options / pages -> background
  'GET_SETTINGS',
  'SAVE_SETTINGS',
  'RESET_SETTINGS',
  'SCAN_PAGE',
  'GET_LAST_SCAN',
  'GET_SCAN_STATE',
  'DOWNLOAD_IMAGE',
  'DOWNLOAD_MANY',
  'GET_QUEUE',
  'RETRY_QUEUE',
  'CANCEL_QUEUE',
  'CLEAR_QUEUE',
  'GET_HISTORY',
  'CLEAR_HISTORY',
  'QUEUE_CAPTURE_AFTER_PERMISSION',
  'CAPTURE_VISIBLE',
  'CAPTURE_AREA',
  'CAPTURE_ELEMENT',
  'CAPTURE_FULL',
  'CANCEL_CAPTURE',
  'SAVE_CAPTURE',
  'DISCARD_CAPTURE',
  'DISCARD_CAPTURE_GROUP',
  'SAVE_ANNOTATED',
  'SUGGEST_FILENAME',
  'GET_CAPTURE',
  'GET_CAPTURE_PROGRESS',
  'GET_IMAGE_INFO',
  'OPEN_ORIGINAL', // info page / popup -> open image in a new tab (never download)
  'OPEN_OPTIONS',
  'GET_FORMAT_SUPPORT',
  'DOWNLOAD_ZIP',
  'DOWNLOAD_STRIPPED', // L9: info page -> clean copy without EXIF/GPS
  'RESOLVE_BLOB', // page blob: URL -> data URL (in-page fetch)
  'SHOW_DOWNLOAD', // B6: reveal a finished download in the file manager
  'BACKFILL_HISTORY_THUMBS', // B1: thumbnail history records that have no thumb yet
  'HISTORY_THUMB', // B1: broadcast, one finished backfill thumbnail for the open view
  // Content script -> background
  'SCAN_PROGRESS',
  // Background -> popup (broadcast)
  'QUEUE_UPDATE',
  'SCAN_DONE',
  'NOTICE',
  'NOTICE_TEXT',
  'CAPTURE_PROGRESS',
]);

const STRING_FIELDS = {
  // Phase 6 (F-P6-9): 'id' is used as the queue item id, so a non-string
  // id (object, array, number) must fail validation instead of flowing
  // into the queue snapshot.
  DOWNLOAD_IMAGE: ['srcUrl', 'mode', 'format', 'customName', 'pageUrl', 'tabId', 'id'],
  DOWNLOAD_MANY: [],
  SCAN_PAGE: [],
  GET_LAST_SCAN: [],
  GET_SCAN_STATE: [],
  SAVE_SETTINGS: [],
  GET_CAPTURE: ['id'],
  GET_CAPTURE_PROGRESS: [],
  GET_IMAGE_INFO: ['srcUrl', 'tabId', 'pageUrl'],
  OPEN_ORIGINAL: ['srcUrl', 'pageUrl', 'tabId'],
  CAPTURE_AREA: [],
  CAPTURE_PROGRESS: ['phase'],
  QUEUE_CAPTURE_AFTER_PERMISSION: ['captureType'],
  CAPTURE_VISIBLE: [],
  CAPTURE_ELEMENT: [],
  CAPTURE_FULL: [],
  CANCEL_CAPTURE: [],
  SAVE_CAPTURE: ['id'],
  DISCARD_CAPTURE: ['id', 'groupId'],
  DISCARD_CAPTURE_GROUP: ['groupId'],
  SAVE_ANNOTATED: ['id', 'dataUrl'],
  SUGGEST_FILENAME: ['srcUrl', 'format', 'pageUrl'],
  DOWNLOAD_ZIP: ['id'],
  DOWNLOAD_STRIPPED: ['url'],
  RESOLVE_BLOB: ['url', 'tabId', 'mode'],
  SHOW_DOWNLOAD: ['downloadId'],
  BACKFILL_HISTORY_THUMBS: [],
  GET_HISTORY: [],
  CLEAR_HISTORY: [],
  GET_QUEUE: [],
  RETRY_QUEUE: [],
  CANCEL_QUEUE: [],
  CLEAR_QUEUE: [],
  GET_SETTINGS: [],
  RESET_SETTINGS: [],
  OPEN_OPTIONS: [],
  GET_FORMAT_SUPPORT: [],
  SCAN_PROGRESS: [],
};

/** True when the message envelope is well-formed and expected. */
export function isValidMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
  if (typeof msg.type !== 'string' || !MESSAGE_TYPES.has(msg.type)) return false;
  const fields = STRING_FIELDS[msg.type];
  if (!fields) return false;
  for (const f of fields) {
    if (f in msg && typeof msg[f] !== 'string') return false;
  }
  // Round 5: CAPTURE_PROGRESS carries only machine-made counts, but
  // validate them anyway: the type is routable, so a malformed or
  // forged payload must fail closed like every other message.
  if (msg.type === 'CAPTURE_PROGRESS' && !isValidCaptureProgress(msg)) return false;
  // H2: SCAN_PROGRESS is the one type a content script may send. Its
  // counts drive the popup progress bar, so they are range-checked
  // here (the worker) and again in the popup, which receives the
  // broadcast directly from the content script.
  if (msg.type === 'SCAN_PROGRESS' && !isValidScanProgress(msg)) return false;
  // Reject oversized payloads (abuse / memory protection). Image data URLs
  // (annotated screenshots) legitimately exceed the default cap.
  const maxLen = msg.type === 'SAVE_ANNOTATED' ? 45_000_000 : 1_000_000;
  try {
    if (JSON.stringify(msg).length > maxLen) return false;
  } catch {
    return false;
  }
  return true;
}

/** Phases a CAPTURE_PROGRESS broadcast may report. */
/**
 * Shape of a SCAN_PROGRESS payload from the content scanner: integer
 * counts within sane bounds, done never past total.
 */
function isValidScanProgress(msg) {
  const { done, total } = msg;
  if (!Number.isInteger(done) || !Number.isInteger(total)) return false;
  if (done < 0 || total < 0 || done > 1_000_000 || total > 1_000_000) return false;
  return done <= total;
}

const CAPTURE_PROGRESS_PHASES = new Set(['capturing', 'done', 'stopped', 'error']);

/**
 * Round 5: numeric shape of a CAPTURE_PROGRESS payload. All four
 * counts are integers within sane bounds, totals are at least 1,
 * and a counter never exceeds its total.
 */
function isValidCaptureProgress(msg) {
  if (!CAPTURE_PROGRESS_PHASES.has(msg.phase)) return false;
  const counts = [msg.part, msg.partTotal, msg.tile, msg.tileCount];
  if (counts.some((v) => !Number.isInteger(v) || v < 0 || v > 1_000_000)) return false;
  return msg.partTotal >= 1 && msg.tileCount >= 1
    && msg.part <= msg.partTotal && msg.tile <= msg.tileCount;
}

/**
 * Classify the sender. Extension pages (popup, options, capture, info) always
 * have an extension URL (chrome-extension:// on Chromium,
 * moz-extension:// on Firefox), even when they are open in a tab, in
 * which case sender.tab is also set. Content scripts have the page's
 * http(s) URL. Checking the URL scheme first is what keeps
 * settings/capture working.
 * Fail-closed: anything unrecognized is 'unknown', never 'extension' (M6).
 *
 * M4: when the caller passes its own runtime id, identity is verified,
 * not just the scheme. On Chromium the URL host IS the runtime id, so
 * the host must equal it. On Firefox the moz-extension:// host is a
 * per-install UUID that never equals the gecko runtime id, so there
 * sender.id (set by the browser, unforgeable by pages) must equal it.
 * Callers that omit the id keep the scheme-only legacy behaviour;
 * production callers always pass chrome.runtime.id, and the worker
 * router additionally requires sender.id === chrome.runtime.id.
 */
export function senderKind(sender, runtimeId) {
  const url = (sender && sender.url) || '';
  let parsed = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (parsed && (parsed.protocol === 'chrome-extension:'
    || parsed.protocol === 'moz-extension:')) {
    if (runtimeId) {
      if (parsed.protocol === 'chrome-extension:') {
        if (parsed.hostname !== String(runtimeId)) return 'unknown';
      } else if (!sender || sender.id !== runtimeId) {
        return 'unknown';
      }
    }
    return 'extension';
  }
  if (sender && sender.tab && typeof sender.tab.id === 'number') return 'content';
  return 'unknown';
}

/**
 * L4: may this sender drive a broadcast listener (popup, options, the
 * worker NOTICE rebroadcast)? Broadcasts were checked only by
 * sender.id, which content scripts share, so a page could spoof
 * NOTICE/QUEUE_UPDATE/HISTORY_THUMB toasts and state. Only extension
 * senders may broadcast, except SCAN_PROGRESS, which legitimately
 * arrives from the content scanner (and from the worker).
 */
export function isTrustedBroadcastSender(sender, runtimeId, msgType) {
  if (!sender || (runtimeId && sender.id !== runtimeId)) return false;
  const kind = senderKind(sender, runtimeId);
  if (kind === 'extension') return true;
  return msgType === 'SCAN_PROGRESS' && kind === 'content';
}

/**
 * Least-privilege inbound routing (M6): which sender kinds may send each
 * message type to the service worker. Anything not listed here is denied.
 */
export const SENDER_RULES = {
  SCAN_PROGRESS: ['content'],
  GET_SETTINGS: ['extension'],
  SAVE_SETTINGS: ['extension'],
  RESET_SETTINGS: ['extension'],
  SCAN_PAGE: ['extension'],
  GET_LAST_SCAN: ['extension'],
  GET_SCAN_STATE: ['extension'],
  DOWNLOAD_IMAGE: ['extension'],
  DOWNLOAD_ZIP: ['extension'],
  DOWNLOAD_STRIPPED: ['extension'],
  DOWNLOAD_MANY: ['extension'],
  GET_QUEUE: ['extension'],
  RETRY_QUEUE: ['extension'],
  CANCEL_QUEUE: ['extension'],
  CLEAR_QUEUE: ['extension'],
  GET_HISTORY: ['extension'],
  CLEAR_HISTORY: ['extension'],
  QUEUE_CAPTURE_AFTER_PERMISSION: ['extension'],
  CAPTURE_VISIBLE: ['extension'],
  CAPTURE_AREA: ['extension'],
  CAPTURE_ELEMENT: ['extension'],
  CAPTURE_FULL: ['extension'],
  CANCEL_CAPTURE: ['extension'],
  SAVE_CAPTURE: ['extension'],
  DISCARD_CAPTURE: ['extension'],
  DISCARD_CAPTURE_GROUP: ['extension'],
  SAVE_ANNOTATED: ['extension'],
  SUGGEST_FILENAME: ['extension'],
  GET_CAPTURE: ['extension'],
  GET_CAPTURE_PROGRESS: ['extension'],
  CAPTURE_PROGRESS: ['extension'],
  GET_IMAGE_INFO: ['extension'],
  OPEN_ORIGINAL: ['extension'],
  OPEN_OPTIONS: ['extension'],
  GET_FORMAT_SUPPORT: ['extension'],
  RESOLVE_BLOB: ['extension'],
  SHOW_DOWNLOAD: ['extension'],
  BACKFILL_HISTORY_THUMBS: ['extension'],
};

/**
 * Capture record ids are minted by the worker as
 * `cap-<epochMs>-<crypto random>` (makeCaptureId, L9) and group ids as
 * `grp-<epochMs>-<crypto random>`. The suffix is a 32-bit value (up to
 * 10 digits); ids minted by older builds (below 1e6) still match.
 * Anything else is not an id this extension issued and must never
 * reach the storage layer.
 */
export function isValidCaptureId(v) {
  return typeof v === 'string' && /^cap-\d{10,16}-\d{1,10}$/.test(v);
}

/** Group-id counterpart of isValidCaptureId (same minting shape). */
export function isValidCaptureGroupId(v) {
  return typeof v === 'string' && /^grp-\d{10,16}-\d{1,10}$/.test(v);
}

/** True when v is 'auto' or one of the 21 supported locale codes. */
export function isValidLanguage(v) {
  return v === 'auto' || LOCALES.includes(v);
}

/** Optional translator for friendlyError(). Set by the UI layer once
 *  i18n is ready; the default (null) keeps the English strings below. */
let errorTranslator = null;
export function setErrorTranslator(fn) {
  errorTranslator = (typeof fn === 'function') ? fn : null;
}

/** Human-friendly error mapping. Never leaks raw technical errors. */
export function friendlyError(code) {
  if (errorTranslator) {
    try {
      const translated = errorTranslator(code);
      if (typeof translated === 'string' && translated) return translated;
    } catch {}
  }
  const map = {
    'no-tab': 'Open a normal web page first, then try again.',
    'bad-url': 'This image link looks unsafe, so ImgFetch skipped it.',
    'not-image': 'ImgFetch could not find a usable image here.',
    'blocked': 'The website did not allow this image to be saved.',
    'convert-failed': 'ImgFetch could not convert this image. The original was saved instead.',
    'gif-unavailable': "ImgFetch couldn't encode this image as GIF. Nothing was saved.",
    'avif-unavailable': "AVIF encoding is not available in this browser. A PNG was saved instead.",
    'page-too-large': 'This page is too large to capture in one image.',
    'original-unknown': 'ImgFetch could not confidently find the original. The best available version was used.',
    'scan-failed': 'ImgFetch could not scan this page. Try reloading the page and scanning again.',
    'capture-failed': 'ImgFetch could not capture this page.',
    'download-failed': 'The download did not start. Please try again.',
    'show-failed': 'The file could not be shown. It may have been moved or deleted.',
    'cancelled': 'Cancelled.',
    'timeout': 'This took too long. Please try again.',
    'private-network': 'ImgFetch blocked a request to a private network address (like localhost or a router page) to protect your local network.',
    'disabled-site': 'ImgFetch is paused on this site. Re-enable it in Settings → Site Preferences.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}
