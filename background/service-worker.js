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
 * ImgFetch, background/service-worker.js
 * The extension's engine: context menus, message routing, download queue,
 * screenshots, history and the offscreen conversion pipeline.
 *
 * Thin by design: all pure logic lives in ../core/*.js so it can be unit
 * tested in Node. This file only touches chrome.* APIs.
 */
import { idb } from './idb.js';
import {
  normalizeUrl,
  getExtensionFromUrl,
  getHostLabel,
  filenameHintFromUrl,
  normalizeHost,
  isPrivateNetworkFetchBlocked,
  isRedirectBlocked,
  fetchGuardedRedirects,
  lensUrlBlocked,
} from '../core/urls.js';
import {
  buildFilename,
  joinDownloadPath,
  safeExtension,
  sanitizeSegment,
} from '../core/filenames.js';
import {
  normalizeExportFormat,
  qualityForFormat,
  formatLabel,
} from '../core/export.js';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  qualityModeForHost,
  shouldProbeBestSources,
} from '../core/settings.js';
import { DownloadQueue } from '../core/queue.js';
import {
  planFullPageCapture,
  pickScrollTarget,
  tilesCoveringRegion,
  shiftPlanParts,
  repairOffsets,
  PART_MAX_AREA,
  PART_MAX_SIDE,
  PART_PROVEN_AREA,
  CAPTURE_MAX_DURATION_MS,
  CAPTURE_AREA_FLOOR,
  PART_MAX_COUNT,
} from '../core/fullpage-capture.js';
import { captureRecordMeta, pruneCaptureRecords } from '../core/capture-storage.js';
import { decideCaptureStep } from '../core/capture-decision.js';
import { cropPngDataUrl } from '../core/crop-image.js';
import {
  isValidMessage,
  senderKind,
  isTrustedBroadcastSender,
  SENDER_RULES,
  friendlyError,
  setErrorTranslator,
  isValidCaptureId,
  isValidCaptureGroupId,
} from '../core/validation.js';
import {
  addRecord, pruneRecords, MAX_RECORDS, makeHistoryThumb, enforceThumbBudget,
  createSerialQueue, selectBackfillTargets, fetchThumbForRecord,
  sanitizeHistoryRecord, sanitizeHistoryThumb, thumbByteSize,
  HIST_THUMB_MAX_TOTAL_BYTES,
} from '../core/history.js';
import { dedupeImages } from '../core/dedupe.js';
import { pickBestImageUrl } from '../core/image-url.js';
import { coerceScanState } from '../core/scan-state.js';
import { bulkItemPayload, singleItemPayload, pickUpgrade } from '../core/bulk-payload.js';
import { resolveFolder } from '../core/folders.js';
import { initI18n, t } from '../shared/i18n.js';
import { createOffscreenBridge, openPopupBestEffort } from '../shared/offscreen-bridge.js';

const OFFSCREEN_PATH = 'offscreen/offscreen.html';

/**
 * L9: id suffixes from crypto.getRandomValues, not Math.random.
 * Capture/group/view/zip ids name stored records and session-storage
 * payloads, so they must not be predictable from other ids. Returns
 * a 32-bit unsigned value (up to 10 digits).
 */
function cryptoIdSuffix() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0];
}
const SETTINGS_KEY = 'imgfetch.settings';

/* ------------------------------------------------------------------ */
/* B: runtime localization                                             */
/* ------------------------------------------------------------------ */
// No top-level await: it kills the MV3 worker. Handlers await i18nReady.
let i18nReady = initI18n(); // reassigned when the language setting changes (storage.onChanged below)

/**
 * Localize friendlyError() codes through the loaded locale. Codes are
 * kebab-case ('bad-url'); message keys are camelCase ('error_badUrl').
 * Registered once at startup; the closure resolves t() lazily so it
 * always uses the current locale.
 */
function errorKeyFor(code) {
  const parts = String(code || '').split('-');
  return 'error_' + parts.map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join('');
}
setErrorTranslator((code) => {
  const key = errorKeyFor(code);
  const text = t(key);
  // t() returns the key itself when the locale is not loaded yet;
  // fall back to the built-in English strings instead of a raw key.
  if (text !== key) return text;
  const generic = t('ui_somethingWrong');
  return generic === 'ui_somethingWrong' ? null : generic;
});

/**
 * t() with an English fallback. t() returns the key itself when the
 * locale is not loaded yet; that must never reach the user. Used where
 * the worker cannot await i18nReady (e.g. startup queue triage).
 */
function tx(key, english) {
  const s = t(key);
  return s === key ? english : s;
}

/**
 * shared/i18n.js reads the language from chrome.storage.local under the
 * key 'settings', but this worker keeps settings under SETTINGS_KEY
 * ('imgfetch.settings'). Mirror the normalized settings there so
 * initI18n()/setLanguage() in pages and in this worker see the same
 * language. The mirror is written on every saveSettings() and persists
 * across worker restarts.
 */
const I18N_SETTINGS_KEY = 'settings';
function mirrorI18nSettings() {
  try {
    if (settingsCache) chrome.storage.local.set({ [I18N_SETTINGS_KEY]: settingsCache }).catch(() => {});
  } catch { /* storage unavailable; pages fall back to browser language */ }
}
const HISTORY_KEY = 'imgfetch.history';
/** D4: one writer for every history store write, so two downloads finishing at once cannot overwrite each other. */
const historyWriteQueue = createSerialQueue();
/** B1: one thumbnail fetch at a time, never during the download itself. */
const thumbFetchQueue = createSerialQueue();
const LAST_SCAN_KEY = 'imgfetch.lastScan';
const COUNTER_KEY = 'imgfetch.fileCounter';

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
/* Pending screenshots (memory first, session storage as backup)        */
/* ------------------------------------------------------------------ */

let settingsCache = null;
const CAPS_SESSION_KEY = 'imgfetch.caps'; // legacy session backup key (removed on write)
const pendingCompletions = new Map(); // chrome downloadId -> { resolve, reject }

const queue = new DownloadQueue({
  concurrency: 3,
  maxAttempts: 2,
  starter: (item) => performDownload(item),
  onUpdate: (snapshot) => {
    broadcastQueueUpdate(snapshot); // M11: throttled
    scheduleQueuePersist(); // H5
  },
});

/**
 * M11: throttle queue broadcasts. A 500-item bulk fires an update per item
 * state change, thousands of messages. Send at most one per 200 ms, with
 * a trailing send so the final state always lands.
 */
let queueBroadcastTimer = null;
let queueBroadcastPending = null;
function broadcastQueueUpdate(snapshot) {
  queueBroadcastPending = snapshot;
  if (queueBroadcastTimer) return;
  broadcast({ type: 'QUEUE_UPDATE', snapshot });
  queueBroadcastPending = null;
  queueBroadcastTimer = setTimeout(() => {
    queueBroadcastTimer = null;
    const snap = queueBroadcastPending;
    queueBroadcastPending = null;
    if (snap) broadcast({ type: 'QUEUE_UPDATE', snapshot: snap });
  }, 200);
}

/**
 * H5: persist unfinished queue items to session storage (throttled) so a
 * service-worker restart mid-bulk doesn't lose the user's work.
 * N4: flush() persists immediately when a chromeDownloadId is assigned.
 */
import { createQueuePersister, QUEUE_SESSION_KEY } from '../core/queue-persist.js';

const queuePersister = createQueuePersister({
  getState: () => queue.serialize(),
  storage: chrome.storage.session,
});
function scheduleQueuePersist() {
  queuePersister.schedule();
}
// N4: immediate persist, called by trackDownload() the moment a
// chromeDownloadId is assigned, so a restart can adopt the download.
function persistQueueNow() {
  queuePersister.flush();
}

/**
 * H5: rebuild queue state after a worker restart. Items that never
 * started (or died before reaching chrome.downloads) are re-queued;
 * downloads still running in the browser are adopted, tracked to
 * completion instead of being duplicated or lost.
 */
async function restoreQueueState() {
  let saved = null;
  try {
    saved = (await chrome.storage.session.get(QUEUE_SESSION_KEY))[QUEUE_SESSION_KEY];
  } catch {
    return;
  }
  if (!Array.isArray(saved) || !saved.length) return;
  let downloads = [];
  try {
    downloads = (await chrome.downloads.search({})) || [];
  } catch {
    downloads = [];
  }
  const byId = new Map(downloads.map((d) => [d.id, d]));
  const triaged = [];
  const adopted = [];
  for (const s of saved) {
    if (!s || !s.id) continue;
    if (s.state === 'failed') {
      triaged.push({ ...s, state: 'failed' });
      continue;
    }
    if (s.state !== 'active' && s.state !== 'pending') continue; // done/cancelled stay gone
    const dl = s.chromeDownloadId != null ? byId.get(s.chromeDownloadId) : null;
    if (dl && dl.state === 'complete') continue; // finished while we were gone
    if (dl && dl.state === 'in_progress') {
      adopted.push(s);
      triaged.push({ ...s, state: 'pending' });
      continue;
    }
    if (dl) {
      triaged.push({ ...s, state: 'failed', error: tx('queue_downloadInterrupted', 'The download was interrupted.') });
      continue;
    }
    triaged.push({ ...s, state: 'pending' });
  }
  if (!triaged.length) return;
  // B1: adopted ids go straight into restore() as ACTIVE, the starter is
  // never called for them, so a restart can't duplicate a running download.
  queue.restore(
    triaged,
    adopted.map((s) => s.id),
  );
  for (const s of adopted) {
    // Re-attach to the still-running browser download (source of truth).
    pendingCompletions.set(s.chromeDownloadId, {
      resolve: async () => {
        const done = queue.settleAdopted(s.id, true);
        // Best-effort: history is a log, not the download itself, a failed
        // write must not break adoption of the running download.
        if (done && done.history) {
          done.history.bytes = await downloadFileSize(s.chromeDownloadId);
          done.history.dlId = s.chromeDownloadId;
          const storedId = await recordHistory(done.history).catch(() => null);
          // The worker died before any thumbnail was made; the record
          // URL survived in the persisted queue, so fetch one now.
          if (storedId && done.history.url && !done.history.thumb) {
            done.history.id = storedId;
            thumbFetchQueue.enqueue(() => fetchAndStoreThumb(done.history)).catch(() => {});
          }
        }
      },
      reject: (err) => {
        queue.settleAdopted(s.id, false, err && err.message);
      },
    });
  }
  const resumed = triaged.filter((t) => t.state === 'pending').length;
  const failed = triaged.filter((t) => t.state === 'failed').length;
  if (resumed > 0 || failed > 0) {
    broadcast({
      type: 'NOTICE_TEXT',
      text: t('sw_restarted', { count: resumed, resumed, failedPart: failed > 0 ? t('sw_restartFailed', { failed }) : '' }),
    });
  }
}

/* ------------------------------------------------------------------ */
/* Download launcher                                                  */
/* ------------------------------------------------------------------ */

/**
 * The one shared way to start a browser download: caller-built filename,
 * the user's save-as preference, always uniquify on conflict.
 * Returns the download id, or null when the download could not be started.
 * M10: extracted from 4 duplicated call sites.
 */
async function saveToDownloads({ url, path, saveAs }) {
  const direct = await chrome.downloads.download({
    url,
    filename: path,
    saveAs: !!saveAs,
    conflictAction: 'uniquify',
  }).catch(() => null);
  if (direct != null) return direct;
  // D2: a very large data: URL can be refused by chrome.downloads even
  // though normalizeUrl allows it (50 MB decoded cap). Convert it to a
  // blob URL in the offscreen document and download that instead; the
  // blob URL is revoked once Chrome has the download on record, so the
  // blob cannot be pulled out from under a download that just started.
  // Direct downloads stay the only path for every other URL.
  if (typeof url !== 'string' || !url.startsWith('data:image/')) return null;
  let blobUrl = null;
  try {
    const converted = await offscreenCall({ type: 'DATA_URL_TO_BLOB_URL', srcUrl: url });
    if (!converted || !converted.ok || typeof converted.url !== 'string') return null;
    blobUrl = converted.url;
    const id = await chrome.downloads.download({
      url: blobUrl,
      filename: path,
      saveAs: !!saveAs,
      conflictAction: 'uniquify',
    }).catch(() => null);
    if (id == null) return null;
    for (let i = 0; i < 10; i += 1) {
      try {
        const [d] = await chrome.downloads.search({ id });
        if (d) break;
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return id;
  } catch {
    return null;
  } finally {
    if (blobUrl) await offscreenCall({ type: 'REVOKE_URL', url: blobUrl }).catch(() => {});
  }
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

async function getSettings() {
  if (settingsCache) return settingsCache;
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  settingsCache = normalizeSettings(stored[SETTINGS_KEY]);
  return settingsCache;
}

async function saveSettings(next) {
  settingsCache = normalizeSettings(next);
  await chrome.storage.local.set({ [SETTINGS_KEY]: settingsCache });
  mirrorI18nSettings();
  return settingsCache;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[SETTINGS_KEY]) {
    const oldLang = settingsCache && settingsCache.language;
    settingsCache = normalizeSettings(changes[SETTINGS_KEY].newValue);
    queue.concurrency = settingsCache.maxConcurrent;
    mirrorI18nSettings();
    // B: rebuild menu titles when the language changed.
    if (settingsCache.language !== oldLang) {
      i18nReady = initI18n(); // re-read the new language before rebuilding
      buildMenus();
    }
  } else if (changes[I18N_SETTINGS_KEY]) {
    // B: written directly by shared/i18n.js setLanguage() (options page).
    // Adopt the language into the canonical settings and rebuild menus;
    // the debounced SAVE_SETTINGS lands the full object right after.
    const next = normalizeSettings(changes[I18N_SETTINGS_KEY].newValue);
    if (settingsCache && next.language === settingsCache.language) return;
    settingsCache = next;
    queue.concurrency = settingsCache.maxConcurrent;
    i18nReady = initI18n(); // pick up the new language
    buildMenus();
    chrome.storage.local.set({ [SETTINGS_KEY]: settingsCache }).catch(() => {});
  }
});

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function broadcast(msg) {
  chrome.runtime.sendMessage(msg).catch(() => {
    /* no listener, popup/options not open */
  });
}

/**
 * Google Lens direct search (2026-10-13).
 * lens.google.com/uploadbyurl?url= takes the image URL and redirects
 * straight into the Lens results page: one click, Google Lens searches the
 * image directly, no dialog, no pasting.
 *
 * Safety guard: lensUrlBlocked (core/urls.js) rejects page-local data:/blob:
 * URLs and private-network URLs before anything is sent to Google.
 */
async function openLensWithUrl(imageUrl) {
  // Direct upload-by-URL: one click, Google Lens searches the image directly.
  const url = `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}`;
  const tab = await chrome.tabs.create({ url });
  if (!tab || !Number.isInteger(tab.id)) throw new Error('lens-tab-failed');
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

function isScannableTab(tab) {
  return !!tab && typeof tab.id === 'number' && /^https?:\/\//.test(tab.url || '');
}

async function nextFileNumber() {
  const stored = await chrome.storage.local.get(COUNTER_KEY);
  const n = (Number(stored[COUNTER_KEY]) || 0) + 1;
  await chrome.storage.local.set({ [COUNTER_KEY]: n });
  return n;
}

/** Peek the next number without consuming it (for rename suggestions). */
async function peekFileNumber() {
  const stored = await chrome.storage.local.get(COUNTER_KEY);
  return (Number(stored[COUNTER_KEY]) || 0) + 1;
}

/** Pick the download filename: user-typed name wins, else the naming mode. */
async function pickFilename(item, settings, parts) {
  const custom = item && item.payload && sanitizeCustomName(item.payload.customName, parts.ext);
  if (custom) return custom;
  return buildFilename(settings.filenameMode, {
    site: parts.site,
    name: parts.name,
    ext: parts.ext,
    date: new Date(),
    num: await nextFileNumber(),
    width: parts.width,
    height: parts.height,
    custom: settings.customTemplate,
  });
}

/** Sanitize a user-typed filename; enforce the target extension. */
function sanitizeCustomName(raw, ext) {
  let name = String(raw || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  if (!name) return '';
  const wantExt = String(ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const dot = name.lastIndexOf('.');
  const curExt = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (wantExt && curExt !== wantExt) {
    name = (dot > 0 ? name.slice(0, dot) : name) + '.' + wantExt;
  }
  return name || '';
}

/** Run a function inside the page's content-script world. */
async function runInPage(tabId, func, args = []) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/scanner.js'],
  });
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'ISOLATED',
    func,
    args,
  });
  return result && result.result;
}

/**
 * blob: URLs only exist inside the page that created them, the offscreen
 * document and chrome.downloads cannot touch them. Fetch one in-page and
 * return a data URL everyone downstream can consume. With {thumb:true},
 * returns a small JPEG preview instead (for popup thumbnails).
 * Returns null when the blob cannot be resolved.
 */
async function resolveBlobUrl(tabId, blobUrl, opts = {}) {
  if (!blobUrl || !blobUrl.startsWith('blob:')) return blobUrl;
  if (!Number.isInteger(tabId)) return null;
  const thumb = !!opts.thumb;
  try {
    const dataUrl = await runInPage(
      tabId,
      (url, wantThumb) =>
        fetch(url)
          .then((res) => {
            if (!res.ok) throw new Error('fetch-failed');
            return res.blob();
          })
          .then(
            (blob) =>
              new Promise((resolve, reject) => {
                if (!blob || !String(blob.type || '').startsWith('image/')) {
                  reject(new Error('not-image'));
                  return;
                }
                if (blob.size > 25_000_000) {
                  reject(new Error('too-large'));
                  return;
                }
                if (!wantThumb) {
                  // Chunked Blob to data URL (no FileReader anywhere
                  // in background/ or core/, even in injected code).
                  blob.arrayBuffer().then((ab) => {
                    const buf = new Uint8Array(ab);
                    let bin = '';
                    const CHUNK = 0x8000;
                    for (let i = 0; i < buf.length; i += CHUNK) {
                      bin += String.fromCharCode.apply(null, buf.subarray(i, i + CHUNK));
                    }
                    resolve(`data:${blob.type || 'image/png'};base64,${btoa(bin)}`);
                  }, () => reject(new Error('read-failed')));
                  return;
                }
                // Thumbnail path: decode and downscale to keep the
                // popup light, a 320px JPEG preview is plenty.
                const objUrl = URL.createObjectURL(blob);
                const img = new Image();
                img.onload = () => {
                  try {
                    const scale = Math.min(1, 320 / Math.max(img.width || 1, img.height || 1));
                    const w = Math.max(1, Math.round((img.width || 320) * scale));
                    const h = Math.max(1, Math.round((img.height || 320) * scale));
                    const c = document.createElement('canvas');
                    c.width = w;
                    c.height = h;
                    c.getContext('2d').drawImage(img, 0, 0, w, h);
                    resolve(c.toDataURL('image/jpeg', 0.72));
                  } catch (e) {
                    reject(e);
                  } finally {
                    URL.revokeObjectURL(objUrl);
                  }
                };
                img.onerror = () => {
                  URL.revokeObjectURL(objUrl);
                  reject(new Error('decode-failed'));
                };
                img.src = objUrl;
              }),
          ),
      [blobUrl, thumb],
    );
    return typeof dataUrl === 'string' && dataUrl.startsWith('data:') ? dataUrl : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Offscreen document (conversion, crop, clipboard)                     */
/* ------------------------------------------------------------------ */

const offscreenBridge = createOffscreenBridge({
  offscreenPath: OFFSCREEN_PATH,
  // The justification string is user visible in chrome://extensions,
  // so it is localized the same way the old ensure step did: wait for
  // i18n first, then read the string.
  getJustification: async () => {
    await i18nReady;
    return t('sw_offscreenJustification');
  },
});

/**
 * Thin wrappers kept so every existing offscreenCall() site is
 * untouched. All document handling, idle reaping, retry, and the
 * in-process route live in shared/offscreen-bridge.js.
 */

async function offscreenCall(message) {
  return offscreenBridge.call(message);
}

/* ------------------------------------------------------------------ */
/* Ranked-source cache: probing costs network round-trips, so repeat       */
/* downloads of the same image reuse the last ranking for 3 minutes.       */
/* ------------------------------------------------------------------ */
const rankedCache = new Map(); // srcUrl -> { at, ranked }

async function findRankedSourcesCached(srcUrl, pageUrl, tabId, candidates) {
  const hit = rankedCache.get(srcUrl);
  if (hit && Date.now() - hit.at < 180_000) return hit.ranked;
  const ranked = await findRankedSources(srcUrl, pageUrl, tabId, candidates);
  rankedCache.set(srcUrl, { at: Date.now(), ranked });
  if (rankedCache.size > 200) {
    const oldest = rankedCache.keys().next();
    if (!oldest.done) rankedCache.delete(oldest.value);
  }
  return ranked;
}

/**
 * M11: screenshot storage. Captures live in IndexedDB (primary), not worker
 * memory, a full-page capture can be tens of MB as a data URL. A tiny
 * in-memory LRU (2 entries) covers the hot path; IndexedDB survives worker
 * restarts and has a far larger quota than chrome.storage.session (~10 MB).
 */
const CAP_CACHE_SIZE = 2;
const capCache = new Map(); // id -> data (LRU, hot path only)

/** Groups whose capture is still running: their records are never pruned. */
const openCaptureGroups = new Set();

/**
 * Round 4 pruning: age + total-bytes + count caps from
 * core/capture-storage.js (the caps themselves live there, once).
 * Open groups are protected; closed groups are pruned whole, never
 * part by part. Metadata comes from the records themselves; blob
 * payloads stay in IndexedDB (a Blob handle is not its bytes).
 */
async function pruneCaptures() {
  try {
    const all = await idb.all('captures');
    if (!all.length) return;
    const metas = all.map((r) => captureRecordMeta(r));
    const drop = pruneCaptureRecords(metas, {
      now: Date.now(),
      openGroupIds: [...openCaptureGroups],
    });
    for (const id of drop) {
      capCache.delete(id);
      await idb.del('captures', id).catch(() => {});
    }
  } catch {
    /* pruning is housekeeping; a failure never breaks a capture */
  }
}

async function rememberCapture(id, data) {
  capCache.set(id, data);
  if (capCache.size > CAP_CACHE_SIZE) {
    const oldest = [...capCache.keys()][0];
    capCache.delete(oldest);
  }
  try {
    await idb.put('captures', { id, ...data });
    await pruneCaptures();
  } catch {
    /* IndexedDB unavailable, the memory cache covers the normal case */
  }
  // Drop the legacy session-storage backup (superseded by IndexedDB).
  try {
    await chrome.storage.session.remove(CAPS_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Register a capture record the offscreen document already wrote to
 * IndexedDB as a Blob (a stitched part). The worker keeps only the
 * metadata; the image bytes never pass through the worker.
 */
async function registerStoredCapture(id, meta) {
  capCache.set(id, { ...meta, blobStored: true });
  if (capCache.size > CAP_CACHE_SIZE) {
    const oldest = [...capCache.keys()][0];
    capCache.delete(oldest);
  }
  await pruneCaptures();
}

/** Chunked Blob -> data URL (service workers have no FileReader). */
async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, buf.subarray(i, i + CHUNK));
  }
  const type = blob.type || 'image/png';
  return `data:${type};base64,${btoa(bin)}`;
}

async function recallCapture(id) {
  const mem = capCache.get(id);
  if (mem && (mem.dataUrl || mem.blob)) return mem;
  try {
    const rec = await idb.get('captures', id);
    if (rec) {
      const { id: _id, ...data } = rec;
      capCache.set(id, data);
      // F1: recall is the one capCache writer that never trimmed the
      // 2-entry LRU, so repeated recalls of distinct captures grew
      // worker memory without bound (each entry can hold tens of MB).
      if (capCache.size > CAP_CACHE_SIZE) {
        const oldest = [...capCache.keys()][0];
        capCache.delete(oldest);
      }
      return data;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Round 4: discarding a parts group removes ALL of its records, so a
 * multi-part capture never leaves orphaned parts behind. Also used
 * when a group is saved and closed.
 */
async function discardCaptureGroup(groupId) {
  const gid = String(groupId || '');
  if (!gid) return { removed: 0 };
  openCaptureGroups.delete(gid);
  let removed = 0;
  try {
    const all = await idb.all('captures');
    for (const r of all) {
      if (r && r.groupId === gid) {
        capCache.delete(r.id);
        await idb.del('captures', r.id).catch(() => {});
        removed += 1;
      }
    }
  } catch {
    /* IndexedDB unavailable: nothing else to clean up */
  }
  return { removed };
}

/**
 * Round 4 (Parts overview): discarding ONE part of a group. The id
 * and group id must both be in the worker-minted formats, and the
 * stored record must really belong to that group, so a page can
 * never delete a capture outside the group it is showing. Returns
 * how many records remain in the group.
 */
async function discardCapture(id, groupId) {
  if (!isValidCaptureId(id) || !isValidCaptureGroupId(groupId)) {
    throw new Error(friendlyError('capture-failed'));
  }
  const cap = await recallCapture(id);
  if (!cap || String(cap.groupId || '') !== groupId) {
    throw new Error(friendlyError('capture-failed'));
  }
  await forgetCapture(id);
  let remaining = 0;
  try {
    const all = await idb.all('captures');
    remaining = all.filter((r) => r && r.groupId === groupId).length;
  } catch {
    remaining = 0;
  }
  return { removed: 1, remaining };
}

async function forgetCapture(id) {
  capCache.delete(id);
  try {
    await idb.del('captures', id);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Downloads                                                           */
/* ------------------------------------------------------------------ */

/**
 * Perform one queued download. Resolves when the file is fully saved,
 * rejects with a friendly error code when it cannot be saved.
 */
async function performDownload(item) {
  if (item.payload && item.payload.kind === 'zip') {
    return performZipDownload(item);
  }
  if (item.payload && item.payload.mode === 'smart') {
    return performSmartDownload(item);
  }
  const { srcUrl, mode, format, pageUrl, kind } = item.payload;
  checkPublicFetch(srcUrl, pageUrl); // M7
  const settings = await getSettings();
  // Page blob: URLs must be resolved in-page to a data URL first,
  // nothing outside the page can fetch them.
  let src = srcUrl;
  if (typeof src === 'string' && src.startsWith('blob:')) {
    const resolved = await resolveBlobUrl(item.payload.tabId, src);
    if (!resolved) throw new Error(friendlyError('blocked'));
    src = resolved;
  }
  const url = normalizeUrl(src, pageUrl);
  if (!url) throw new Error(friendlyError('bad-url'));

  let finalUrl = url;
  let targetExt = getExtensionFromUrl(url) || 'png';
  let width = 0;
  let height = 0;
  let usedMode = mode;
  let didConvert = false; // L11: skip sniffing when we encoded it ourselves

  if (mode === 'normal' && settings.qualityPreference !== 'original') {
    // M4b: 'normal' bulk downloads also attempt a cheap upgrade from the
    // scan-time candidates already collected in-page, bounded probing,
    // no discovery round-trip. 'original' keeps its exact-URL contract,
    // and qualityPreference 'original' opts out of probing entirely.
    const upgraded = await tryScanCandidateUpgrade(
      url, pageUrl, item.payload.tabId, item.payload.candidates);
    if (upgraded) {
      checkPublicFetch(upgraded.url, pageUrl); // M1: upgraded candidate
      finalUrl = upgraded.url;
      width = upgraded.width;
      height = upgraded.height;
    }
  } else if (mode === 'best' || mode === 'original') {
    const found = await findValidatedSource(url, pageUrl, mode, item.payload.tabId);
    if (found && found.url) {
      finalUrl = found.url;
      // The validated source may be a different URL (and format) than the
      // clicked one, track its extension; SNIFF_TYPE below confirms bytes.
      targetExt = getExtensionFromUrl(found.url) || targetExt;
      width = found.width || 0;
      height = found.height || 0;
    } else if (mode === 'original') {
      // Honest fallback: best available instead of a wrong "original".
      usedMode = 'best-fallback';
    }
  }

  if (format && format !== 'as-is') {
    const want = safeExtension(format);
    const have = safeExtension(targetExt);
    if (want !== have) {
      // Route through convertSource so every format uses its real encoder:
      // GIF/BMP/SVG have dedicated converters, while CONVERT_IMAGE only
      // handles png/jpg/webp/avif and rejects the rest (which used to
      // fall back to the source URL saved as PNG).
      try {
        const converted = await convertSource(finalUrl, want, settings, pageUrl);
        finalUrl = converted.dataUrl;
        targetExt = converted.ext;
        didConvert = true;
        width = converted.width || width;
        height = converted.height || height;
      } catch {
        // Conversion failed: fall back to the plain source URL instead of
        // failing the whole download; the user gets a notice.
        broadcast({ type: 'NOTICE', code: 'convert-failed' });
        finalUrl = url;
        targetExt = getExtensionFromUrl(url) || 'png';
      }
    }
  }

  // L11: for direct downloads the URL's extension is a claim, not a fact.
  // Sniff the real type from the first bytes (cheap Range request) BEFORE
  // the SVG decision, so a mislabeled SVG is sanitized as one; on any
  // ordinary failure keep the URL's extension.
  if (/^https?:\/\//i.test(finalUrl) && !didConvert) {
    targetExt = await sniffDirectExt(finalUrl, pageUrl, targetExt);
  }
  // H1: only our own converted wrapper is exempt, by flag, not scheme.
  finalUrl = await maybeSanitizeSvg(finalUrl, targetExt, pageUrl, { internal: didConvert });

  const filename = await pickFilename(item, settings, {
    site: getHostLabel(pageUrl || url),
    name: filenameHintFromUrl(finalUrl.startsWith('data:') ? url : finalUrl),
    ext: targetExt,
    width: '',
    height: '',
  });
  const folder = resolveFolder(settings, pageUrl, url, targetExt);
  const path = joinDownloadPath(folder, filename);

  const downloadId = await saveToDownloads({ url: finalUrl, path, saveAs: settings.saveAsDialog });
  if (downloadId == null) throw new Error(friendlyError('download-failed'));

  // Wait for the download to actually finish so the queue reflects reality.
  // The source URL kept for history is the file that was actually
  // downloaded (an upgraded source, not the smaller original it
  // replaced; a converted data: download keeps the original web URL
  // for Copy and thumbnail backfill). addRecord validates it to
  // http(s); the thumbnail source is image data already in memory
  // when there is any, otherwise trackDownload fetches one thumbnail
  // after completion (fetchThumbForRecord policy).
  await trackDownload(item, downloadId, {
    filename: path.split('/').pop(),
    site: sanitizeSegment(getHostLabel(pageUrl || url)),
    pageHost: safePageHost(pageUrl),
    format: targetExt,
    width,
    height,
    kind: kind || 'single',
    url: /^https?:\/\//i.test(finalUrl) ? finalUrl : url,
  }, finalUrl.startsWith('data:image/') ? finalUrl : null);

  if (settings.afterDownload === 'notify') {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-48.png'),
      title: 'ImgFetch',
      message: t('notify_saved', { filename: path.split('/').pop() }),
      // Cosmetic: the download already succeeded; a denied notification
      // permission must not surface as an error.
    }).catch(() => {});
  }

  return { downloadId, filename: path, mode: usedMode };
}

/**
 * Ask the page to gather + validate candidates for a source URL.
 * Prefers the tab the download came from; falls back to the active tab.
 * Returns { url, width, height, confidence } or null.
 */
async function findValidatedSource(srcUrl, pageUrl, mode, tabId) {
  // Probe ONLY the tab the image came from. If that tab is gone or
  // unscriptable, return null and let the caller use the original URL;
  // probing whatever tab happens to be active could validate sources
  // from a different page (1.4.0). No tabId means the caller is the
  // popup acting on the active tab, which is then the intended page.
  let tab = null;
  if (Number.isInteger(tabId)) {
    tab = await chrome.tabs.get(tabId).catch(() => null);
  } else {
    tab = await activeTab();
  }
  if (!isScannableTab(tab)) return null;
  try {
    const pageResult = await runInPage(tab.id, (src, wantOriginal) => {
      const api = window.__imgfetch;
      if (!api || typeof api.findBestSource !== 'function') return null;
      return api.findBestSource(src, { original: wantOriginal });
    }, [srcUrl, mode === 'original']);
    if (!pageResult || !pageResult.url) return null;
    // M1: the page-reported winner is still a candidate URL. It must
    // pass the same private-network guard as the clicked source
    // before it can replace it (upgraded/smart downloads).
    const winner = normalizeUrl(pageResult.url, pageUrl || undefined);
    if (!winner || isPrivateNetworkFetchBlocked(winner, pageUrl)) return null;
    return { ...pageResult, url: winner };
  } catch {
    return null;
  }
}


/**
 * Ask the page for ALL validated sources for a URL, ranked best-first.
 * This is the Smart Download engine's raw material: only genuinely
 * loadable images, never URL-pattern guesses.
 * Returns [{ url, width, height }] (best first).
 */
async function findRankedSources(srcUrl, pageUrl, tabId, candidates) {
  // Same rule as findValidatedSource: never probe a different tab.
  let tab = null;
  if (Number.isInteger(tabId)) {
    tab = await chrome.tabs.get(tabId).catch(() => null);
  } else {
    tab = await activeTab();
  }
  if (!isScannableTab(tab)) return [];
  try {
    // M4: scan-time candidates ride along, one in-page call, no
    // separate discovery round-trip per image.
    // M1: never even probe a private-network candidate in-page, and
    // never return one: probing is an extension-initiated request and
    // the winner is downloaded with extension privileges.
    const safeCandidates = Array.isArray(candidates)
      ? candidates.filter((c) => {
        const u = c && normalizeUrl(c.u, pageUrl || undefined);
        return u && !isPrivateNetworkFetchBlocked(u, pageUrl);
      })
      : null;
    const res = await runInPage(tab.id, (src, cands) => {
      const api = window.__imgfetch;
      if (!api || typeof api.findRankedSources !== 'function') return [];
      return api.findRankedSources(src, cands);
    }, [srcUrl, safeCandidates]);
    if (!Array.isArray(res)) return [];
    return res
      .filter((r) => r && r.url)
      .map((r) => ({ ...r, url: normalizeUrl(r.url, pageUrl || undefined) }))
      .filter((r) => r.url && !isPrivateNetworkFetchBlocked(r.url, pageUrl))
      .slice(0, 8);
  } catch {
    return [];
  }
}

/**
 * M4b: cheap best-quality attempt for 'normal' bulk downloads.
 * Uses only the scan-time candidates already collected in-page during the
 * scan, no second discovery round-trip. Probing is bounded (top 4 by
 * width hint; full probing is what the explicit best-quality path does),
 * and it never "upgrades" to a smaller source. Returns
 * { url, width, height } or null. Never throws.
 */
async function tryScanCandidateUpgrade(srcUrl, pageUrl, tabId, candidates) {
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const trimmed = candidates
    .filter((c) => c && typeof c.u === 'string' && c.u)
    .sort((a, b) => (b.w || 0) - (a.w || 0))
    .slice(0, 4);
  if (!trimmed.length) return null;
  let ranked;
  try {
    ranked = await findRankedSourcesCached(srcUrl, pageUrl, tabId, trimmed);
  } catch {
    return null;
  }
  if (!ranked || !ranked.length) return null;
  return pickUpgrade(srcUrl, ranked);
}

/** Resolve when a chrome download actually finishes; reject on failure. */
function waitForDownloadComplete(downloadId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCompletions.delete(downloadId);
      reject(new Error(friendlyError('timeout')));
    }, 10 * 60 * 1000);
    pendingCompletions.set(downloadId, {
      resolve: () => {
        clearTimeout(timer);
        pendingCompletions.delete(downloadId);
        resolve();
      },
      reject: (err) => {
        clearTimeout(timer);
        pendingCompletions.delete(downloadId);
        reject(err);
      },
    });
  });
}

/**
 * Actual on-disk size of a finished download, for history records.
 * chrome.downloads.search reports fileSize once the download completes,
 * this is the exact size the user got, not an estimate.
 */
async function downloadFileSize(downloadId) {
  // fileSize may not be populated immediately after download completes;
  // retry a few times before giving up.
  for (let i = 0; i < 5; i++) {
    try {
      const [d] = await chrome.downloads.search({ id: downloadId });
      const n = d && Number(d.fileSize);
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    } catch {
      return 0;
    }
    if (i < 4) await new Promise((r) => setTimeout(r, 200));
  }
  return 0;
}

/**
 * H5: tie a chrome.downloads id to its queue item and wait for it.
 * If the worker restarts mid-download, restoreQueueState() re-attaches
 * to the still-running browser download instead of losing the work,
 * and records the history entry the dead worker never got to write.
 */
function trackDownload(item, downloadId, historyEntry, thumbSource, thumbUrl) {
  queue.updateItem(item.id, { chromeDownloadId: downloadId, history: historyEntry || null });
  persistQueueNow(); // N4: the id must be on disk before the worker can die
  return waitForDownloadComplete(downloadId)
    .then(async () => {
      if (historyEntry) {
        historyEntry.bytes = await downloadFileSize(downloadId);
        historyEntry.dlId = downloadId;
        // Thumbnail last, after the download has succeeded: a failure
        // here must never break or slow the download itself. For data:
        // and converted downloads the source is only ever image data
        // already in memory (B1 fetches direct downloads once more,
        // after the record below is stored). The source stays in this
        // closure, never in the persisted queue item.
        if (thumbSource) {
          try {
            const thumb = await makeHistoryThumb(thumbSource);
            if (thumb) historyEntry.thumb = thumb;
          } catch {
            /* fall through to the URL fetch below */
          }
        }
        const storedId = await recordHistory(historyEntry);
        if (storedId) historyEntry.id = storedId;
        // B1: no thumbnail yet (a direct http(s) download had no image
        // data in memory, or the in-memory encode failed or did not
        // fit). Fetch one now, in the background, one at a time, after
        // the download has finished, while a signed URL is still
        // fresh. thumbUrl is a representative image for records whose
        // own file is not an image (ZIP). Fire and forget: a failure
        // here must never surface to the download.
        const fetchUrl = thumbUrl || historyEntry.url;
        if (storedId && !historyEntry.thumb && fetchUrl) {
          const target = { ...historyEntry, url: fetchUrl };
          thumbFetchQueue.enqueue(() => fetchAndStoreThumb(target)).catch(() => {});
        }
      }
    })
    .finally(() => {
      // B6: keep chromeDownloadId on finished items so the popup can offer
      // "Show in folder" (chrome.downloads.show). Done items are never
      // re-serialized for restart recovery, so the id can't go stale there.
      queue.updateItem(item.id, { history: null });
    });
}

/**
 * L11/M2: sniff a direct download's real type. Ordinary sniff
 * failures keep the URL-derived extension, but a redirect to a
 * private address (blocked-redirect from the manual-redirect fetch)
 * refuses the download: chrome.downloads cannot be intercepted
 * per-hop, so this preflight is the mitigation, and handing the URL
 * to it anyway would follow the same bounce (see security-model).
 */
async function sniffDirectExt(finalUrl, pageUrl, currentExt) {
  try {
    const sniffed = await offscreenCall({ type: 'SNIFF_TYPE', srcUrl: finalUrl, pageUrl });
    if (sniffed && sniffed.ok && sniffed.ext) return sniffed.ext;
    if (sniffed && String(sniffed.error || '').includes('blocked-redirect')) {
      throw new Error(friendlyError('private-network'));
    }
  } catch (err) {
    if (String((err && err.message) || err).includes('blocked-redirect')) {
      throw new Error(friendlyError('private-network'));
    }
    if (err && err.message === friendlyError('private-network')) throw err;
    /* keep URL-derived extension */
  }
  return currentExt;
}

/**
 * M3/H1: SVGs are sanitized before saving, a saved .svg opened in a
 * browser could run embedded scripts. This covers network SVGs AND
 * page-supplied data:image/svg+xml payloads (inline <svg> serialized
 * by the scanner). The one exemption is ImgFetch's own generated SVG
 * wrapper, distinguished by the caller's internal flag, never by
 * scheme: a page payload is also a data: URL. Sanitization failure
 * FAILS CLOSED (the download is refused, like a ZIP entry that
 * cannot be sanitized is skipped); the old fall-through saved the
 * raw, possibly scripted, original.
 */
async function maybeSanitizeSvg(finalUrl, targetExt, pageUrl, opts = {}) {
  if (targetExt !== 'svg' || opts.internal) return finalUrl;
  const clean = await offscreenCall({ type: 'SANITIZE_SVG', srcUrl: finalUrl, pageUrl }).catch(() => null);
  if (!clean || !clean.ok || !clean.dataUrl) {
    throw new Error(friendlyError('convert-failed'));
  }
  return clean.dataUrl;
}

/**
 * Convert one source to the requested format: decode once, encode once,
 * directly into the target format. Throws a friendly error on failure.
 * GIF is encoded by ImgFetch's own pure-JS encoder (core/gif.js); AVIF
 * requires browser support.
 */
async function convertSource(srcUrl, format, settings, pageUrl) {
  const want = normalizeExportFormat(format);
  if (want === 'gif') {
    const res = await offscreenCall({ type: 'CONVERT_GIF', srcUrl, pageUrl });
    if (!res || !res.ok || !res.dataUrl) throw new Error(friendlyError('convert-failed'));
    return { ...res, ext: 'gif' };
  }
  if (want === 'bmp') {
    const res = await offscreenCall({ type: 'CONVERT_BMP', srcUrl, pageUrl });
    if (!res || !res.ok || !res.dataUrl) throw new Error(friendlyError('convert-failed'));
    return { ...res, ext: 'bmp' };
  }
  if (want === 'svg') {
    const res = await offscreenCall({ type: 'CONVERT_SVG', srcUrl, pageUrl });
    if (!res || !res.ok || !res.dataUrl) throw new Error(friendlyError('convert-failed'));
    return { ...res, ext: 'svg' };
  }
  if (want === 'avif') {
    // The fast probe can misfire, so a "not supported" verdict is verified
    // with one real encode before giving up, the offscreen encoder
    // MIME-verifies its output, so a silent fallback can't slip through.
    if (!(await avifReallyAvailable(srcUrl, settings, pageUrl))) {
      throw new Error(friendlyError('avif-unavailable'));
    }
  }
  try {
    return await encodeImageFormat(srcUrl, want, settings, pageUrl);
  } catch (err) {
    if (String((err && err.message) || err).includes('encode-unsupported')) {
      throw new Error(friendlyError('avif-unavailable'));
    }
    throw err;
  }
}

/** Raw offscreen encode with output verification. Throws on any failure. */
async function encodeImageFormat(srcUrl, format, settings, pageUrl) {
  const want = normalizeExportFormat(format);
  let res;
  try {
    res = await offscreenCall({
      type: 'CONVERT_IMAGE',
      srcUrl,
      format: want,
      quality: qualityForFormat(want, settings),
      pageUrl,
    });
  } catch {
    res = null;
  }
  if (!res || !res.ok || !res.dataUrl) {
    const code = res && res.error ? String(res.error) : '';
    if (code.includes('encode-unsupported')) throw new Error('encode-unsupported');
    throw new Error(friendlyError('convert-failed'));
  }
  return { ...res, ext: want };
}

/**
 * Is AVIF really encodable? Fast probe first; on failure, one real encode
 * attempt (its output is MIME-verified) before concluding it isn't.
 */
async function avifReallyAvailable(srcUrl, settings, pageUrl) {
  if (await supportsAvif()) return true;
  try {
    await encodeImageFormat(srcUrl, 'avif', settings, pageUrl);
    return true;
  } catch {
    return false;
  }
}

/**
 * Download one ranked candidate. When a target format is requested, the best
 * valid source is found first and only then converted, never the reverse.
 * Returns the download result or throws a friendly error.
 */
async function attemptSmartCandidate(item, candidate, wantFormat, settings, say) {
  const { pageUrl, kind } = item.payload;
  checkPublicFetch(candidate.url, pageUrl); // M1: smart candidate
  let finalUrl = candidate.url;
  let didConvert = false;
  let targetExt = getExtensionFromUrl(candidate.url) || 'png';
  let width = candidate.width || 0;
  let height = candidate.height || 0;

  if (wantFormat && wantFormat !== targetExt) {
    say(t('sw_converting', { format: formatLabel(wantFormat) }));
    const converted = await convertSource(candidate.url, wantFormat, settings, pageUrl);
    finalUrl = converted.dataUrl;
    targetExt = converted.ext;
    didConvert = true;
    width = converted.width || width;
    height = converted.height || height;
    if (getExtensionFromUrl(candidate.url) === 'gif') {
      say(t('sw_stillFrameNote'));
    }
  }

  say(t('sw_downloading'));
  // L11: direct (unconverted) smart downloads get the same sniff check,
  // before the SVG decision (see performDownload).
  if (/^https?:\/\//i.test(finalUrl) && finalUrl === candidate.url) {
    targetExt = await sniffDirectExt(finalUrl, pageUrl, targetExt);
  }
  finalUrl = await maybeSanitizeSvg(finalUrl, targetExt, pageUrl, { internal: didConvert });
  const filename = await pickFilename(item, settings, {
    site: getHostLabel(pageUrl || candidate.url),
    name: filenameHintFromUrl(finalUrl.startsWith('data:') ? candidate.url : finalUrl),
    ext: targetExt,
    width: '',
    height: '',
  });
  const folder = resolveFolder(settings, pageUrl, candidate.url, targetExt);
  const path = joinDownloadPath(folder, filename);

  const downloadId = await saveToDownloads({ url: finalUrl, path, saveAs: settings.saveAsDialog });
  if (downloadId == null) throw new Error(friendlyError('download-failed'));
  await trackDownload(item, downloadId, {
    filename: path.split('/').pop(),
    site: sanitizeSegment(getHostLabel(pageUrl || candidate.url)),
    pageHost: safePageHost(pageUrl),
    format: targetExt,
    width,
    height,
    kind: kind || 'single',
    url: candidate.url,
  }, finalUrl.startsWith('data:image/') ? finalUrl : null);

  if (settings.afterDownload === 'notify') {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-48.png'),
      title: 'ImgFetch',
      message: t('notify_saved', { filename: path.split('/').pop() }),
      // Cosmetic: the download already succeeded; a denied notification
      // permission must not surface as an error.
    }).catch(() => {});
  } else if (kind !== 'bulk') {
    say(t('sw_downloadedOk'));
  }

  return { downloadId, filename: path };
}

/* ------------------------------------------------------------------ */
/* ZIP download: pack many images into one .zip file.                   */
/* ------------------------------------------------------------------ */
async function performZipDownload(item) {
  const settings = await getSettings();
  const { files, pageUrl, tabId } = item.payload;
  const say = (text) => {
    queue.updateItem(item.id, { label: text });
    broadcast({ type: 'NOTICE_TEXT', text });
  };
  if (!Array.isArray(files) || !files.length) throw new Error(friendlyError('bad-url'));

  // H3: resolve page blob: URLs in-page first (nothing outside the page
  // can fetch them). Unresolvable ones count as skipped, not silent.
  const capped = files.slice(0, 200);
  const cappedNote = files.length > 200 ? t('sw_zipCapped', { total: files.length }) : '';
  let skipped = 0;
  const resolved = [];
  for (const f of capped) {
    const url = String((f && f.url) || '');
    if (url.startsWith('blob:')) {
      const dataUrl = Number.isInteger(tabId) ? await resolveBlobUrl(tabId, url, {}) : null;
      if (dataUrl && dataUrl.startsWith('data:')) {
        resolved.push({ url: dataUrl, name: String((f && f.name) || 'image') });
      } else {
        skipped += 1;
      }
    } else {
      try {
        checkPublicFetch(url, pageUrl); // M7
        resolved.push({ url, name: String((f && f.name) || 'image') });
      } catch {
        skipped += 1;
      }
    }
  }

  say(t('sw_preparingZip', { count: resolved.length, cappedNote }));
  // B6: blob: URLs were resolved to data URLs in-page, those can be huge,
  // so split the payload into small messages (no single runtime message
  // near the size limit). The offscreen side accumulates the chunks.
  const ZIP_MSG_BUDGET = 12_000_000;
  const chunks = [];
  let cur = [];
  let curBytes = 0;
  for (const f of resolved) {
    const est = f.url.startsWith('data:') ? f.url.length : 512;
    if (cur.length && curBytes + est > ZIP_MSG_BUDGET) {
      chunks.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(f);
    curBytes += est;
  }
  if (cur.length) chunks.push(cur);
  let res = null;
  // B6: one token per ZIP so concurrent bulk ZIPs accumulate independently.
  const zipToken = `zip-${Date.now()}-${cryptoIdSuffix()}`;
  try {
    for (let i = 0; i < chunks.length; i += 1) {
      // N2: stop a cancelled build between chunks, the catch below sends
      // ZIP_ABORT so accumulated chunks are released, not finished in vain.
      if (queue.cancelled) throw new Error(friendlyError('cancelled'));
      res = await offscreenCall({
        type: 'BUILD_ZIP',
        files: chunks[i],
        pageUrl,
        zipToken,
        more: i < chunks.length - 1,
      });
      if (!res || !res.ok) throw new Error(friendlyError('convert-failed'));
    }
  } catch (err) {
    // N2: release the offscreen accumulator's chunks immediately, do not
    // leak them until the offscreen document closes. Best-effort: the
    // offscreen may be gone already.
    try {
      await offscreenCall({ type: 'ZIP_ABORT', zipToken });
    } catch { /* offscreen gone, nothing to release */ }
    throw err;
  }
  if (!res || !res.url) throw new Error(friendlyError('convert-failed'));
  skipped += Number(res.skipped) || 0;

  say(t('sw_downloadingZip'));
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  const folder = resolveFolder(settings, pageUrl, '', 'zip');
  const path = joinDownloadPath(folder, `imgfetch-images-${stamp}.zip`, ['zip']);
  let downloadId;
  const zipHistory = {
    filename: path.split('/').pop(),
    site: sanitizeSegment(getHostLabel(pageUrl || '')),
    pageHost: safePageHost(pageUrl),
    format: 'zip',
    width: 0,
    height: 0,
    kind: 'bulk',
    count: res.count,
  };
  // Representative thumbnail for the ZIP row: the first packed image
  // that can be thumbnailed (a resolved data: image from memory, else
  // the first http(s) image fetched once after completion). The ZIP
  // record itself keeps no url, so Copy never copies one packed image
  // as if it were the whole archive.
  const repFile = resolved.find((f) => f.url.startsWith('data:image/')
    && !f.url.startsWith('data:image/svg'))
    || resolved.find((f) => /^https?:\/\//i.test(f.url)
      && !/\.(svg|ico)([?#]|$)/i.test(f.url))
    || null;
  const repSource = repFile && repFile.url.startsWith('data:image/') ? repFile.url : null;
  const repUrl = repFile && !repSource ? repFile.url : null;
  try {
    downloadId = await saveToDownloads({ url: res.url, path, saveAs: settings.saveAsDialog });
    if (downloadId == null) throw new Error(friendlyError('download-failed'));
    await trackDownload(item, downloadId, zipHistory, repSource, repUrl); // H3: don't report "done" early
  } finally {
    // Best-effort cleanup: the offscreen document may already be gone.
    await offscreenCall({ type: 'REVOKE_URL', url: res.url }).catch(() => {});
  }
  const doneMsg = skipped > 0
    ? t('sw_zipDonePartial', { count: res.count, total: capped.length, skipped })
    : t('sw_zipDoneFull', { count: res.count });
  say(doneMsg);
  return { downloadId };
}

/**
 * Smart Download: find every genuinely available source, rank them,
 * take the best valid one (converting only if a target format was asked
 * for), and walk down the list automatically when a source fails.
 * Never upscales; never claims quality it has not measured.
 */
async function performSmartDownload(item) {
  const settings = await getSettings();
  const { srcUrl, pageUrl, kind } = item.payload;
  checkPublicFetch(srcUrl, pageUrl); // M7
  const single = kind !== 'bulk';
  const say = (text) => {
    queue.updateItem(item.id, { label: text });
    if (single) broadcast({ type: 'NOTICE_TEXT', text });
  };

  let wantFormat = item.payload.format && item.payload.format !== 'as-is'
    ? normalizeExportFormat(item.payload.format)
    : null;

  // Page blob: URLs are resolved in-page first; the blob itself is the
  // source, so best-source probing is skipped for them.
  let smartSrc = srcUrl;
  let isBlobSource = false;
  if (typeof smartSrc === 'string' && smartSrc.startsWith('blob:')) {
    const resolved = await resolveBlobUrl(item.payload.tabId, smartSrc);
    if (!resolved) throw new Error(friendlyError('blocked'));
    smartSrc = resolved;
    isBlobSource = true;
  }

  const url = normalizeUrl(smartSrc, pageUrl);
  if (!url) throw new Error(friendlyError('bad-url'));

  say(t('sw_findingBest'));
  // B3: qualityPreference 'original' skips best-source probing entirely,
  // the exact source URL is used (fewer requests, faster, more private).
  const ranked = isBlobSource || !shouldProbeBestSources(settings, 'smart')
    ? []
    : await findRankedSourcesCached(url, pageUrl, item.payload.tabId, item.payload.candidates);
  const attempts = ranked.length ? ranked : [{ url, width: 0, height: 0 }];
  if (!attempts.some((a) => a.url === url)) attempts.push({ url, width: 0, height: 0 });

  // When a specific format is requested, prefer the candidate that is already
  // in that format: it downloads directly with zero conversion, this keeps
  // animated GIFs animated instead of pointlessly re-encoding a sibling.
  if (wantFormat) {
    attempts.sort((a, b) => {
      const am = getExtensionFromUrl(a.url) === wantFormat ? 0 : 1;
      const bm = getExtensionFromUrl(b.url) === wantFormat ? 0 : 1;
      return am - bm;
    });
  }

  // GIF requests are genuinely encoded by ImgFetch (core/gif.js), so any
  // source can satisfy them, animated sources still download directly to
  // preserve their animation (see the sort above + attemptSmartCandidate).
  if (wantFormat === 'avif' && !(await avifReallyAvailable(url, settings, pageUrl))) {
    say(friendlyError('avif-unavailable'));
    wantFormat = 'png';
  }

  const tried = new Set();
  let lastError = null;
  for (const candidate of attempts.slice(0, 5)) {
    if (tried.has(candidate.url)) continue;
    tried.add(candidate.url);
    try {
      return await attemptSmartCandidate(item, candidate, wantFormat, settings, say);
    } catch (err) {
      lastError = err;
      say(t('sw_retryingSource'));
    }
  }
  const final = lastError || new Error(friendlyError('download-failed'));
  if (single) broadcast({ type: 'NOTICE_TEXT', text: final.message });
  throw final;
}

/**
 * History thumbnails live in IndexedDB ('historyThumbs', keyed by
 * record id), not inside the chrome.storage.local history list: the
 * list is rewritten on every history write, and base64 previews made
 * each write megabytes. Records written by older builds still carry
 * an inline `thumb`; those are migrated to IndexedDB on the next
 * history write or read and stripped from the list only after the
 * IndexedDB put succeeds. When IndexedDB is unavailable the inline
 * form is kept, so thumbnails degrade to the old behaviour instead
 * of disappearing.
 */
const THUMB_STORE = 'historyThumbs';

/** All stored thumbnails as a Map of record id to data URL (sanitised). */
async function loadThumbMap() {
  const map = new Map();
  try {
    for (const row of await idb.all(THUMB_STORE)) {
      const thumb = row && sanitizeHistoryThumb(row.thumb);
      if (row && typeof row.id === 'string' && thumb) map.set(row.id, thumb);
    }
  } catch { /* IndexedDB unavailable: inline thumbs still work */ }
  return map;
}

/** Store one thumbnail in IndexedDB. False when it could not be stored. */
async function storeThumb(id, thumb, at) {
  if (!id || !sanitizeHistoryThumb(thumb)) return false;
  try {
    await idb.put(THUMB_STORE, { id, thumb, at: Number(at) || Date.now() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Drop thumbnails that no longer belong to a kept record (pruned,
 * cleared, over the record cap), thumbnails older than the retention
 * period, and the oldest thumbnails past the total byte budget.
 * `records` is the kept list, newest first. Best-effort: a cleanup
 * failure never fails the history write that triggered it.
 */
async function pruneThumbStore(records, retentionDays) {
  try {
    const keep = new Map((records || []).map((r) => [r.id, r]));
    const cutoff = Date.now() - Math.max(1, retentionDays || 30) * 86_400_000;
    const rows = await idb.all(THUMB_STORE);
    let total = 0;
    const sized = [];
    for (const row of rows) {
      if (!row || typeof row.id !== 'string') continue;
      const rec = keep.get(row.id);
      if (!rec || (Number(row.at) || 0) < cutoff || (Number(rec.at) || 0) < cutoff) {
        await idb.del(THUMB_STORE, row.id).catch(() => {});
        continue;
      }
      const bytes = thumbByteSize(row.thumb);
      total += bytes;
      sized.push({ id: row.id, at: Number(row.at) || 0, bytes });
    }
    if (total > HIST_THUMB_MAX_TOTAL_BYTES) {
      sized.sort((a, b) => a.at - b.at); // oldest first
      for (const row of sized) {
        if (total <= HIST_THUMB_MAX_TOTAL_BYTES) break;
        await idb.del(THUMB_STORE, row.id).catch(() => {});
        total -= row.bytes;
      }
    }
  } catch { /* cleanup is best-effort */ }
}

/**
 * Move inline record thumbnails into IndexedDB in place: a record's
 * `thumb` is deleted only after its IndexedDB put succeeds, so a
 * failed migration loses nothing. Returns true when any record changed.
 */
async function migrateInlineThumbs(records) {
  let changed = false;
  for (const r of records || []) {
    if (r && r.thumb && sanitizeHistoryThumb(r.thumb)) {
      if (await storeThumb(r.id, r.thumb, r.at)) {
        delete r.thumb;
        changed = true;
      }
    } else if (r && r.thumb) {
      delete r.thumb; // unusable thumb (wrong type / oversized): drop it
      changed = true;
    }
  }
  return changed;
}

/**
 * D4: the single history writer. Every history store write goes through
 * historyWriteQueue, so two downloads finishing at the same time can no
 * longer read the same list and overwrite each other. Returns the stored
 * record id (or null when history is disabled), so the caller can attach
 * a thumbnail to the same record afterwards (B1). Retention pruning
 * (30 days by default) removes records and their thumbnails together.
 */
async function recordHistory(entry) {
  return historyWriteQueue.enqueue(async () => {
    const settings = await getSettings();
    if (!settings.historyEnabled) return null;
    const stored = await chrome.storage.local.get(HISTORY_KEY);
    let records = addRecord(stored[HISTORY_KEY] || [], { ...entry, at: Date.now() });
    records = pruneRecords(records, settings.historyRetentionDays);
    await migrateInlineThumbs(records);
    enforceThumbBudget(records); // inline fallback thumbs only
    await chrome.storage.local.set({ [HISTORY_KEY]: records.slice(0, MAX_RECORDS) });
    await pruneThumbStore(records, settings.historyRetentionDays);
    return records[0] ? records[0].id : null;
  });
}

/**
 * B1: fetch one image once more, after its download completed (or as
 * backfill for an older record), build a 120 px thumbnail and store
 * it in IndexedDB under the record id. The fetch policy (no cookies
 * first, one same-site credentialed retry for login-walled hosts,
 * private-network and redirect guards, 10 s timeout, 25 MB cap) is
 * fetchThumbForRecord in core/history.js. Serial through
 * thumbFetchQueue, silent on any failure: the row keeps its icon
 * tile and the download is never affected. A real fetch failure is
 * recorded on the record (thumbFailAt/thumbFailCount) so backfill
 * backs off instead of re-trying the same failing URLs on every
 * history open and starving older records; success clears it. Never
 * called while the setting is off, so a disabled setting means zero
 * requests.
 */
async function fetchAndStoreThumb(record) {
  const settings = await getSettings();
  const { thumb, attempted } = await fetchThumbForRecord(record, {
    fetcher: (u, init) => fetch(u, init),
    makeThumb: makeHistoryThumb,
    settings,
  });
  if (!attempted) return;
  if (!thumb) {
    await historyWriteQueue.enqueue(async () => {
      const stored = await chrome.storage.local.get(HISTORY_KEY);
      const records = stored[HISTORY_KEY] || [];
      const target = records.find((r) => r && r.id === record.id);
      if (!target || sanitizeHistoryThumb(target.thumb)) return;
      target.thumbFailAt = Date.now();
      target.thumbFailCount = Math.min(10, (Number(target.thumbFailCount) || 0) + 1);
      await chrome.storage.local.set({ [HISTORY_KEY]: records.slice(0, MAX_RECORDS) });
    }).catch(() => {});
    return;
  }
  const storedInIdb = await storeThumb(record.id, thumb, record.at);
  await historyWriteQueue.enqueue(async () => {
    const stored = await chrome.storage.local.get(HISTORY_KEY);
    const records = stored[HISTORY_KEY] || [];
    const target = records.find((r) => r && r.id === record.id);
    if (!target) return;
    delete target.thumbFailAt;
    delete target.thumbFailCount;
    // IndexedDB is the home; inline only as the unavailable fallback.
    if (storedInIdb) delete target.thumb;
    else target.thumb = thumb;
    enforceThumbBudget(records);
    await chrome.storage.local.set({ [HISTORY_KEY]: records.slice(0, MAX_RECORDS) });
  });
  broadcast({ type: 'HISTORY_THUMB', id: record.id, thumb });
}

chrome.downloads.onChanged.addListener((delta) => {
  const pending = pendingCompletions.get(delta.id);
  if (!pending) return;
  if (delta.state && delta.state.current === 'complete') {
    pending.resolve();
  } else if (delta.state && delta.state.current === 'interrupted') {
    pending.reject(new Error(friendlyError('download-failed')));
  } else if (delta.error && delta.error.current) {
    pending.reject(new Error(friendlyError('download-failed')));
  }
});

/* ------------------------------------------------------------------ */
/* Page scanning                                                       */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Scan lifecycle: idle -> scanning -> results | error                   */
/* The state lives in session storage so the popup can pick up a scan    */
/* that was started by the global shortcut while it was closed.          */
/* ------------------------------------------------------------------ */

const SCAN_STATE_KEY = 'imgfetch.scanState';

/* Pending capture after first-time permission grant: showing the
 * optional-permission prompt closes the popup, destroying the click
 * handler that would have started the capture. The popup queues its
 * intent here before requesting; permissions.onAdded then starts the
 * capture itself, so Allow alone is enough, no second click. */
const PENDING_CAPTURE_KEY = 'imgfetch.pendingCapture';
const PENDING_CAPTURE_TYPES = new Set(['CAPTURE_VISIBLE', 'CAPTURE_AREA', 'CAPTURE_ELEMENT', 'CAPTURE_FULL']);

async function queuePendingCapture(captureType) {
  if (!PENDING_CAPTURE_TYPES.has(captureType)) {
    await chrome.storage.session.remove(PENDING_CAPTURE_KEY).catch(() => {});
    return { queued: false };
  }
  const tab = await activeTab().catch(() => null);
  await chrome.storage.session.set({
    [PENDING_CAPTURE_KEY]: {
      type: captureType,
      tabId: tab && Number.isInteger(tab.id) ? tab.id : null,
      windowId: tab && Number.isInteger(tab.windowId) ? tab.windowId : null,
      at: Date.now(),
    },
  }).catch(() => {});
  return { queued: true };
}

async function resumePendingCapture() {
  let pending = null;
  try {
    pending = (await chrome.storage.session.get(PENDING_CAPTURE_KEY))[PENDING_CAPTURE_KEY];
  } catch { return; }
  if (!pending || !PENDING_CAPTURE_TYPES.has(pending.type)) return;
  await chrome.storage.session.remove(PENDING_CAPTURE_KEY).catch(() => {});
  if (Date.now() - (Number(pending.at) || 0) > 2 * 60 * 1000) return; // stale intent
  // Bring the page the user was on back to the front: captureVisibleTab
  // and the pickers act on the active tab of the focused window.
  try {
    if (Number.isInteger(pending.windowId)) await chrome.windows.update(pending.windowId, { focused: true });
    if (Number.isInteger(pending.tabId)) await chrome.tabs.update(pending.tabId, { active: true });
  } catch { /* tab may be gone; capture falls back to the active tab */ }
  try {
    if (pending.type === 'CAPTURE_VISIBLE') await captureVisible();
    else if (pending.type === 'CAPTURE_AREA') await captureArea();
    else if (pending.type === 'CAPTURE_ELEMENT') await captureElement();
    else await captureFullPage();
  } catch (err) {
    shotError(err);
  }
}

if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener((perms) => {
    const origins = (perms && perms.origins) || [];
    // Chrome may report the granted all-sites origin normalized
    // ('*://*/*') instead of the literal '<all_urls>' that was asked for.
    if (origins.some((o) => o === '<all_urls>' || o === '*://*/*')) resumePendingCapture();
  });
}

const scanInflight = new Map(); // tabId -> Promise (debounce/lock)

async function setScanState(patch) {
  const cur = (await chrome.storage.session.get(SCAN_STATE_KEY))[SCAN_STATE_KEY] || { status: 'idle' };
  const next = { ...cur, ...patch };
  // Ephemeral UI state: if session storage is unavailable the scan still
    // ran, the popup just won't show its progress.
    await chrome.storage.session.set({ [SCAN_STATE_KEY]: next }).catch(() => {});
  return next;
}

async function getScanState() {
  const stored = (await chrome.storage.session.get(SCAN_STATE_KEY))[SCAN_STATE_KEY];
  return coerceScanState(stored);
}

/**
 * Start (or join) a scan for a tab. Rapid double-presses of the shortcut
 *, or the popup's Scan button racing the shortcut, share one inflight
 * scan instead of starting duplicates.
 */
function requestScan(tabId) {
  const id = Number(tabId);
  const existing = scanInflight.get(id);
  if (existing) return existing;
  // Mark SCANNING synchronously (the storage write is kicked off now) so a
  // popup opened in the next tick already sees the live state.
  const marked = setScanState({ status: 'scanning', tabId: id, at: Date.now(), error: '' });
  const p = (async () => {
    await marked;
    // Wake a popup that is already open on its dashboard: it switches to
    // the scanning pane on progress events (no new message type needed).
    broadcast({ type: 'SCAN_PROGRESS', done: 0, total: 1 });
    try {
      const scan = await scanPage(id);
      await setScanState({ status: 'results', tabId: id, at: Date.now(), error: '' });
      return scan;
    } catch (err) {
      const msg = String((err && err.message) || err).slice(0, 200);
      await setScanState({ status: 'error', tabId: id, at: Date.now(), error: msg });
      throw err;
    } finally {
      scanInflight.delete(id);
    }
  })();
  scanInflight.set(id, p);
  // Every caller attaches its own handlers; this guards the shared promise
  // itself against unhandled rejections between attach points.
  p.catch(() => {});
  return p;
}

/**
 * Pages the browser will never let an extension script: browser-internal
 * pages, the web stores and the built-in PDF viewer. Used only to pick
 * the honest error message after injection has already failed; the
 * injection attempt itself is the ground truth (a file:// page scans
 * fine when the user granted file access, and must not be refused by a
 * URL guess).
 */
function isKnownRestrictedPage(tab) {
  const url = String((tab && tab.url) || '');
  if (!url) return true; // restricted pages often expose no URL at all
  let u;
  try {
    u = new URL(url);
  } catch {
    return true;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return u.protocol !== 'file:';
  const host = u.hostname.toLowerCase();
  if (host === 'chromewebstore.google.com' || host === 'microsoftedge.microsoft.com'
    || host === 'addons.mozilla.org') return true;
  if (host === 'chrome.google.com' && u.pathname.startsWith('/webstore')) return true;
  if (/\.pdf$/i.test(u.pathname)) return true; // built-in PDF viewer
  return false;
}

async function scanPage(tabId) {
  await i18nReady;
  const tab = tabId
    ? await chrome.tabs.get(tabId).catch(() => null)
    : await activeTab();
  if (!tab || !Number.isInteger(tab.id)) throw new Error(friendlyError('no-tab'));

  const settings = await getSettings();
  if (/^https?:\/\//i.test(tab.url || '')) assertSiteAllowed(settings, tab.url);
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true }, // M5: images inside iframes
      files: ['content/scanner.js'],
    });
  } catch {
    // Restricted page (new tab, chrome://, web store, PDF viewer) or a
    // page that navigated away mid-scan. Never surface the raw
    // "Cannot access contents of url..." scripting error.
    throw new Error(isKnownRestrictedPage(tab) ? t('sw_scanOffLimits') : friendlyError('scan-failed'));
  }
  // Optional: scroll through the page so lazy-loaded images reveal
  // themselves, then restore the user's scroll position before scanning.
  // scanDepth 'loaded' skips this for speed; 'scroll' (default) does it.
  const scrollScan = settings.scanDepth
    ? settings.scanDepth !== 'loaded'
    : settings.detectLazyScroll !== false;
  if (scrollScan) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: () => new Promise((resolve) => {
        try {
          const doc = document.documentElement;
          const vh = Math.max(window.innerHeight || 1, 1);
          const y0 = window.scrollY || 0;
          let i = 0;
          const tick = () => {
            try {
              // Re-read height each step: infinite-scroll pages grow.
              const total = Math.max(doc.scrollHeight || 0, 1);
              const steps = Math.min(16, Math.max(2, Math.ceil(total / vh)));
              if (i >= steps) {
                window.scrollTo(0, y0);
                // Let freshly revealed images decode before scanning.
                setTimeout(() => resolve(true), 600);
                return;
              }
              window.scrollTo(0, Math.round((total / steps) * i));
              i += 1;
              setTimeout(tick, 400);
            } catch {
              resolve(false);
            }
          };
          tick();
        } catch {
          resolve(false);
        }
      }),
    }).catch(() => null);
  }
  const scanResults = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true }, // M5: scan inside iframes too
    world: 'ISOLATED',
    func: (options) => window.__imgfetch.scanPage(options),
    args: [{
      includeBackgrounds: settings.includeBackgrounds,
      minLongest: { any: 0, medium: 400, large: 1200, xlarge: 2000 }[settings.minSizePreset] ?? 400,
    }],
  }).catch(() => []);
  // Merge per-frame results (frames that failed to inject return nothing).
  let images = [];
  let droppedBySize = 0;
  let droppedTooLarge = 0;
  let droppedByRelevance = 0;
  let inPageDeduped = 0;
  let frameCount = 0;
  for (const r of scanResults || []) {
    const s = r && r.result;
    if (!s || !Array.isArray(s.images)) continue;
    frameCount += 1;
    images.push(...s.images);
    droppedBySize += Number(s.droppedBySize) || 0;
    droppedTooLarge += Number(s.droppedTooLarge) || 0;
    droppedByRelevance += Number(s.droppedByRelevance) || 0;
    // D5: each frame reports the exact-URL duplicates its scanner dropped;
    // without this the results summary showed 0 duplicates whenever the
    // in-page dedup had already removed them before this worker ran.
    inPageDeduped += Number(s.deduped) || 0;
  }
  if (!images.length && frameCount === 0) throw new Error(friendlyError('scan-failed'));
  // Hard cap so a pathological page can't blow up memory/storage. The
  // truncated count rides along so the summary can stay honest about
  // images that were found but not shown.
  const MAX_SCAN_IMAGES = 3000;
  let truncated = 0;
  if (images.length > MAX_SCAN_IMAGES) {
    truncated = images.length - MAX_SCAN_IMAGES;
    images = images.slice(0, MAX_SCAN_IMAGES);
  }

  // Duplicate removal: same image in several sizes → keep the largest only.
  let deduped = 0;
  if (settings.dedupeScan) {
    try {
      const r = dedupeImages(images.map((img) => ({
        url: img.src || img.url || '',
        width: img.width || 0,
        height: img.height || 0,
        ref: img,
      })));
      images = r.images.map((d) => d.ref);
      deduped = r.removed;
    } catch {
      /* dedupe is best-effort; keep the original list on failure */
    }
  }

  const payload = {
    tabId: tab.id,
    url: tab.url,
    title: tab.title || '',
    pageHost: (() => { try { return new URL(tab.url).hostname; } catch { return ''; } })(),
    at: Date.now(),
    images,
    // D5: in-page exact-URL duplicates plus this worker's size-variant
    // duplicates. The two layers never double count: the in-page dedup
    // runs inside one frame, the worker dedup runs on the merged list,
    // so a duplicate counted in-page is already gone when the worker runs.
    deduped: inPageDeduped + deduped,
    truncated,
    droppedBySize,
    droppedTooLarge,
    droppedByRelevance,
  };
  // Session storage is only a restore cache, the popup already received the
  // full scan via SCAN_DONE. If the payload is too large, store a trimmed
  // copy rather than failing the whole scan.
  try {
    await chrome.storage.session.set({ [LAST_SCAN_KEY]: payload });
  } catch {
    try {
      const trimmed = {
        ...payload,
        images: payload.images.filter((img) => {
          const src = img.src || '';
          return !src.startsWith('data:') || src.length <= 200_000;
        }),
      };
      await chrome.storage.session.set({ [LAST_SCAN_KEY]: trimmed });
    } catch {
      /* popup already has the data */
    }
  }
  broadcast({ type: 'SCAN_DONE', scan: payload });
  return payload;
}

/* ------------------------------------------------------------------ */
/* Screenshots                                                         */
/* ------------------------------------------------------------------ */

/**
 * FIX 3: every capture targets the REAL active tab of the current window,
 * whatever its URL (http, https, chrome://, edge://, about:,
 * chrome-extension://, data:, file:// when allowed). The silent fallback to
 * "the most recently used web tab" is gone: capturing a different tab than
 * the one the user sees is never acceptable.
 *
 * Modes that need script injection (area, element, full page) are driven
 * through the pure decision table in core/capture-decision.js: injection is
 * attempted inside try/catch and its failure (a restricted page, or an
 * empty tab.url on one) is the signal, tab.url itself is never consulted.
 * 1.4.0: where the browser forbids injection (new tab, chrome://, the
 * web stores), the requested capture is REFUSED with a clear localized
 * error. It no longer falls back to capturing the visible area: that is
 * a different action than the user asked for, and its notice was a popup
 * toast that shortcut users never saw, so Ctrl+Shift+X appeared to
 * capture the whole window. Never a silent failure, never a raw error
 * string, never another tab, never a substitute capture.
 */
const CAPTURE_MODE_LABEL_KEYS = {
  visible: 'menu_shotVisible',
  area: 'menu_shotArea',
  element: 'menu_shotElement',
  full: 'menu_shotFull',
};

/**
 * Run one capture request through the FIX 3 decision table.
 * @param {'visible'|'area'|'element'|'full'} requestedMode
 * @param {(tab) => Promise} runMode the requested mode, run after a
 *   successful injection (null for 'visible', which needs no injection)
 */
async function captureWithFallback(requestedMode, runMode) {
  await i18nReady;
  const tab = await activeTab();
  if (!tab || !Number.isInteger(tab.id) || typeof tab.windowId !== 'number') {
    throw new Error(friendlyError('no-tab'));
  }
  // H8: paused sites block captures, but only http/https pages have site
  // preferences; other URL types skip the check instead of failing it.
  if (/^https?:\/\//i.test(tab.url || '')) {
    assertSiteAllowed(await getSettings(), tab.url);
  }
  const outcomes = { injection: null, visible: null };
  let visibleDataUrl = null;
  for (;;) {
    const d = decideCaptureStep(requestedMode, outcomes, { allowVisibleFallback: false });
    if (d.step === 'inject') {
      let ok = false;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content/scanner.js'],
        });
        ok = true;
      } catch {
        /* restricted page (or an empty URL on one): the fallback signal */
      }
      outcomes.injection = ok ? 'ok' : 'failed';
    } else if (d.step === 'capture-visible') {
      visibleDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }).catch(() => null);
      outcomes.visible = visibleDataUrl ? 'ok' : 'failed';
    } else if (d.step === 'proceed') {
      if (typeof runMode !== 'function') throw new Error(friendlyError('capture-failed'));
      return runMode(tab);
    } else if (d.step === 'done' || d.step === 'fallback-done') {
      if (d.step === 'fallback-done') {
        const labelKey = CAPTURE_MODE_LABEL_KEYS[d.noticeVars.mode] || CAPTURE_MODE_LABEL_KEYS.visible;
        broadcast({ type: 'NOTICE_TEXT', text: t(d.noticeKey, { mode: t(labelKey) }) });
      }
      return finishCapture(visibleDataUrl, 0, 0);
    } else if (d.step === 'refuse') {
      throw new Error(t(d.errorKey));
    } else {
      throw new Error(friendlyError('capture-failed'));
    }
  }
}

/** Visible-area capture of the active tab, whatever its URL. */
async function captureVisible() {
  return captureWithFallback('visible', null);
}

/**
 * Shared tail for single screenshots: store the record and open the
 * preview/annotate page. M10: extracted from captureVisible/Area/Element
 * (3 identical tails). Split full-page captures do NOT come through
 * here: the full-page loop stores each part as a Blob record and opens
 * one Parts overview tab when the last part lands.
 */
/** Capture record ids embed their creation time; the pruner reads it back. */
function makeCaptureId() {
  return `cap-${Date.now()}-${cryptoIdSuffix()}`;
}

async function finishCapture(dataUrl, width, height, opts = {}) {
  const id = makeCaptureId();
  const record = { dataUrl, width, height, at: Date.now() };
  const partIndex = Number(opts.partIndex) || 0;
  const partTotal = Number(opts.partTotal) || 0;
  if (partIndex > 0 && partTotal > 1) {
    record.partIndex = partIndex;
    record.partTotal = partTotal;
  }
  await rememberCapture(id, record);
  const st = await getSettings();
  const page = st.annotateAfterCapture ? 'pages/annotate.html' : 'pages/capture.html';
  await openResultTab(page, id);
  return { id };
}

/**
 * Result tab for a screenshot. Every capture opens its OWN tab.
 *
 * The old code reused one result tab by updating only the URL hash
 * (annotate.html#<new-id>) and immediately reloading it. That is a
 * race: the reload can win over the hash commit, so the tab comes
 * back showing the PREVIOUS capture even though the new capture was
 * stored fine (reproduced in Chromium: CAPTURE_VISIBLE returned a
 * new id while the editor tab still showed the old hash and image;
 * the same happened for CAPTURE_FULL). Reuse also destroyed any
 * annotations in the previous editor. A fresh tab per capture has
 * neither problem. Returns the tab id.
 */
async function openResultTab(page, id) {
  const url = chrome.runtime.getURL(`${page}#${id}`);
  const tab = await chrome.tabs.create({ url });
  return tab.id;
}

/**
 * B: localized overlay picker hints. Resolved after i18nReady and passed
 * into the classic content script via executeScript args, because
 * content/overlay.js cannot use a static import.
 */
async function overlayHints() {
  await i18nReady;
  return {
    select: t('overlay_selectHint'),
    capture: t('overlay_captureHint'),
    inspect: t('overlay_inspectHint'),
  };
}

/**
 * Capture a region chosen with the overlay picker (area or element).
 * M10: captureArea() and captureElement() merged, their bodies were
 * identical except for the picker function.
 * FIX 3: the tab comes from captureWithFallback (always the real active
 * tab, whatever its URL); content/scanner.js is already injected there.
 */
async function captureRegion(tab, mode, pick) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content/overlay.js'],
    });
  } catch {
    // Scanner injected fine but the overlay did not (vanishingly rare,
    // or the page navigated to a restricted one in between). Refuse
    // clearly; never substitute a visible-area capture (1.4.0).
    throw new Error(t('cap_captureRefused'));
  }
  const hints = await overlayHints();
  let result;
  try {
    [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: pick,
      args: [hints],
    });
  } catch {
    // The page became unscriptable while picking (navigation, tab
    // closed): a clear refusal, never the raw scripting error.
    throw new Error(t('cap_captureRefused'));
  }
  const rect = result && result.result;
  if (!rect) return { cancelled: true };
  // The screenshot must be taken while the source tab is still active, so
  // capture first; the result tab (which steals focus) opens right after.
  const full = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }).catch(() => null);
  if (!full) throw new Error(t('cap_captureRefused'));
  // Open the result tab early: the user sees the editor loading state while
  // the crop and the store finish. The page retries its record read briefly
  // (shared/capture-io.js), so opening before the store lands is safe.
  const id = makeCaptureId();
  const st = await getSettings();
  const page = st.annotateAfterCapture ? 'pages/annotate.html' : 'pages/capture.html';
  const tabId = await openResultTab(page, id);
  try {
    // FIX 4.6: the overlay reports device-pixel rects; the crop cuts 1:1
    // with no resampling. Cropping in the worker (createImageBitmap plus
    // OffscreenCanvas) is lossless by construction: no quality parameter
    // exists. It also skips the offscreen cold start and both base64
    // message round trips of the old offscreen crop path.
    const cropped = await cropPngDataUrl(full, rect);
    await rememberCapture(id, {
      dataUrl: cropped.dataUrl, width: cropped.width, height: cropped.height, at: Date.now(),
    });
  } catch (err) {
    // Never leave a stuck loading page: close the tab we just opened,
    // then surface the original error exactly like before.
    await chrome.tabs.remove(tabId).catch(() => {});
    throw err;
  }
  // The user may have closed the result tab mid-flight; drop the capture
  // instead of leaking it until the hourly prune.
  const stillThere = await chrome.tabs.get(tabId).catch(() => null);
  if (!stillThere) {
    await forgetCapture(id);
    return { id, closed: true };
  }
  // L4: the element picker clamps to the viewport, say so when it cut the element.
  if (rect.clipped) {
    broadcast({
      type: 'NOTICE_TEXT',
      text: t('sw_elementClipped'),
    });
  }
  return { id };
}

async function captureArea() {
  return captureWithFallback('area', (tab) => captureRegion(tab, 'area', (hints) => window.__imgfetch.selectArea(hints)));
}

/** Capture a single page element chosen with the picker. */
async function captureElement() {
  return captureWithFallback('element', (tab) => captureRegion(tab, 'element', (hints) => window.__imgfetch.selectElement(hints)));
}

async function saveCapture(id) {
  const cap = await recallCapture(id);
  if (!cap) throw new Error(friendlyError('capture-failed'));
  const settings = await getSettings();
  let dataUrl = cap.dataUrl;
  if (!dataUrl && cap.blob) {
    // Round 4: stitched parts are stored as Blobs; the Save flow works
    // on the real bytes, converted here in the worker.
    dataUrl = await blobToDataUrl(cap.blob);
  }
  if (!dataUrl) throw new Error(friendlyError('capture-failed'));
  // H7: the extension follows the actual bytes, only claim JPG after a
  // successful conversion, otherwise the file stays an honest PNG.
  let ext = 'png';
  if (settings.screenshotFormat === 'jpg') {
    const converted = await offscreenCall({
      type: 'CONVERT_IMAGE',
      srcUrl: dataUrl,
      format: 'jpg',
      quality: settings.screenshotQuality,
    });
    if (converted && converted.ok) {
      dataUrl = converted.dataUrl;
      ext = 'jpg';
    }
  }
  const filename = buildFilename(settings.filenameMode, {
    site: 'screenshot',
    name: 'imgfetch-screenshot',
    ext,
    date: new Date(),
    num: await nextFileNumber(),
    width: cap.width,
    height: cap.height,
    custom: settings.customTemplate,
  });
  const path = joinDownloadPath(settings.useSubfolder ? settings.subfolder : '', filename);
  const downloadId = await saveToDownloads({ url: dataUrl, path, saveAs: settings.saveAsDialog });
  if (downloadId == null) throw new Error(friendlyError('download-failed'));
  await forgetCapture(id);
  // Thumbnail from the capture data already in memory; the download
  // is queued already, so a failure here only drops the thumbnail.
  const thumb = await makeHistoryThumb(dataUrl).catch(() => null);
  await recordHistory({
    filename: path.split('/').pop(),
    site: 'screenshot',
    pageHost: '',
    format: ext,
    width: cap.width,
    height: cap.height,
    bytes: await downloadFileSize(downloadId),
    kind: 'screenshot',
    dlId: downloadId,
    ...(thumb ? { thumb } : {}),
  });
  return { filename: path };
}

/**
 * Full-page screenshot (FIX 4): scroll through the page capturing each
 * viewport tile, then stitch the tiles in the offscreen document.
 *
 * - The capture target is the page's largest scrollable region: the
 *   document, a large inner element, or a same-origin iframe (FIX 4.1).
 * - No truncation, no downscaling: a page taller than the safe canvas
 *   limits is captured WHOLE at full device resolution, split into
 *   numbered parts ("Part i of N"), each part within the limits (FIX 4.2).
 * - Tiles are processed one at a time and their bitmaps released
 *   immediately; only the finished part PNG exists transiently before it
 *   moves to IndexedDB (FIX 4.3). Tile offsets are exact integers in
 *   device px, scroll positions device-aligned (FIX 4.4).
 * - After each scroll the capture waits for viewport stability (in-view
 *   lazy images, bounded) instead of a fixed delay; fixed AND sticky
 *   elements are hidden after the first tile; every page change is
 *   restored in the finally, even on failure or tab close (FIX 4.5).
 * - Cancellable via CANCEL_CAPTURE: safe, the finally still restores the
 *   page and STITCH_ABORT releases the offscreen canvas.
 */
/* FIX 4: full-page capture limits live in core/fullpage-capture.js (pure,
 * tested). Tiles are captured at full device resolution; pages that need
 * more than one part are split, never truncated, never downscaled. */
const TILE_GAP_MS = 520; // captureVisibleTab is rate-limited (~2/s); 520 ms keeps a small headroom

/**
 * One viewport tile. A quota rejection
 * (MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND) is waited out with a
 * small bounded backoff and retried: a tile is NEVER silently skipped.
 * Other failures keep the original one-retry behaviour, then the
 * caller fails the capture honestly instead of stitching a hole.
 */
async function captureTile(windowId) {
  let failures = 0;
  let quotaWaits = 0;
  for (;;) {
    let shot = null;
    let errText = '';
    try {
      shot = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    } catch (err) {
      errText = String((err && err.message) || err);
    }
    if (shot) return shot;
    if (/all_urls|activeTab/i.test(errText)) {
      // Missing capture permission: retrying cannot help, and the
      // generic "could not capture" hid the real cause. Refuse clearly.
      throw new Error(t('cap_captureRefused'));
    }
    if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(errText) && quotaWaits < 4) {
      quotaWaits += 1;
      await new Promise((res) => setTimeout(res, 350 * quotaWaits));
      continue;
    }
    failures += 1;
    if (failures >= 2) return null;
    await new Promise((res) => setTimeout(res, TILE_GAP_MS));
  }
}

/**
 * Run func in the page WITHOUT re-injecting the content script.
 * captureWithFallback injects content/scanner.js once; the tile loop uses
 * this lighter path (dozens of tiles per capture).
 */
async function runInPageFunc(tabId, func, args = []) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'ISOLATED',
    func,
    args,
  });
  return result && result.result;
}

/** Set by CANCEL_CAPTURE while a full-page capture is in flight. */
let fullCaptureCancel = false;

/**
 * Round 5: the last full-page capture progress, memory only. The
 * popup renders CAPTURE_PROGRESS broadcasts as one live status row
 * (never a toast per tile) and asks GET_CAPTURE_PROGRESS when it
 * opens mid-capture. Cleared by endCaptureProgress at capture end.
 */
let lastCaptureProgress = null;

function setCaptureProgress(progress) {
  lastCaptureProgress = progress;
  broadcast({ type: 'CAPTURE_PROGRESS', ...progress });
}

function endCaptureProgress(phase) {
  if (!lastCaptureProgress) return;
  const last = lastCaptureProgress;
  lastCaptureProgress = null;
  broadcast({
    type: 'CAPTURE_PROGRESS',
    part: last.part, partTotal: last.partTotal,
    tile: last.tile, tileCount: last.tileCount, phase,
  });
}

async function captureFullPage() {
  try {
    return await captureWithFallback('full', (tab) => captureFullPageInner(tab));
  } catch (err) {
    // Round 5: a failed or cancelled capture must still release a
    // popup waiting on progress (the no-parts cancel lands here).
    endCaptureProgress('error');
    throw err;
  }
}

async function captureFullPageInner(tab) {
  const tabId = tab.id;
  const windowId = tab.windowId;
  fullCaptureCancel = false;
  const startedAt = Date.now();

  // Stage-tagged failure: the user sees the same honest message, the
  // worker console names the exact stage that failed.
  const fail = (stage, err) => {
    console.error('[ImgFetch capture] failed at stage:', stage, err || '');
    try { chrome.storage.local.set({ lastCaptureError: { stage, at: Date.now(), detail: String((err && err.message) || err || '').slice(0, 200) } }); } catch { /* diagnostics only */ }
    return new Error(friendlyError('capture-failed'));
  };
  // Freeze motion BEFORE describing/scrolling: smooth-scroll pages
  // otherwise animate every programmatic scroll and read back stale
  // positions. Restored by restoreCaptureTarget on every path below.
  await runInPageFunc(tabId, () => window.__imgfetch.setCaptureStyleLock(true)).catch(() => {});
  const unlockPage = async () => {
    await runInPageFunc(tabId, () => window.__imgfetch.restoreCaptureTarget()).catch(() => {});
  };
  // FIX 4.1: describe the page's scrollable regions and pick the capture
  // target (document, inner container, or same-origin iframe).
  let ctx;
  try {
    ctx = await runInPageFunc(tabId, () => window.__imgfetch.describeScrollContext());
  } catch (err) {
    await unlockPage();
    throw fail('describe', err);
  }
  if (!ctx || !ctx.doc) { await unlockPage(); throw fail('describe-empty'); }
  const picked = pickScrollTarget(ctx);
  const target = picked.target;
  const notices = picked.notices || {};
  const dpr = Number(ctx.dpr) > 0 ? Number(ctx.dpr) : 1;

  // Content size (CSS px) and visible box size of the target.
  let fullW, fullH, boxW, boxH;
  if (target.kind === 'document') {
    fullW = ctx.doc.scrollW; fullH = ctx.doc.scrollH;
    boxW = ctx.viewportW; boxH = ctx.viewportH;
  } else {
    const list = target.kind === 'frame' ? (ctx.frames || []) : (ctx.containers || []);
    const rep = list.find((c) => c.token === target.token);
    if (!rep) { await unlockPage(); throw fail('target-report'); }
    fullW = rep.scrollW; fullH = rep.scrollH;
    boxW = rep.clientW; boxH = rep.clientH;
  }
  let currentFullW = fullW;
  let currentFullH = fullH;

  // H2: never capture the wrong tab. This only READS tab state; our own
  // capture work opens no tab and takes no focus until the very end, so
  // a false here always means the USER really switched away.
  const tabStillActive = async () => {
    const live = await chrome.tabs.get(tabId).catch(() => null);
    if (!live || live.windowId !== windowId) return false;
    const active = await activeTab().catch(() => null);
    return !!active && active.id === tabId;
  };
  const setFixedHidden = (hide) =>
    runInPageFunc(tabId, (h) => window.__imgfetch.setFixedHidden(h), [hide]).catch(() => 0);

  // Original page state, restored in the finally no matter what happens.
  const origWinScroll = await runInPageFunc(tabId, () => ({ x: window.scrollX || 0, y: window.scrollY || 0 }));
  let box = null; // CSS px crop box for container/frame targets
  if (target.kind !== 'document') {
    box = await runInPageFunc(tabId, (t) => window.__imgfetch.ensureTargetVisible(t), [target])
      .catch(async (err) => { await unlockPage(); throw fail('ensure-visible', err); });
    if (!box) { await unlockPage(); throw fail('ensure-visible-empty'); }
    // The tile shows the box/window intersection; plan the tile grid on
    // what is actually visible so tiles and crops agree exactly.
    const visW = Math.min(box.x + box.w, ctx.viewportW) - Math.max(box.x, 0);
    const visH = Math.min(box.y + box.h, ctx.viewportH) - Math.max(box.y, 0);
    if (!(visW >= 50 && visH >= 50)) { await unlockPage(); throw fail('target-box'); }
    boxW = visW;
    boxH = visH;
  }

  // Round 4 allocation fallback: above the round-3 proven area, probe
  // the largest planned part in the offscreen document first. If the
  // canvas cannot be allocated and encoded there, halve the area
  // budget and replan, before a single tile is captured.
  let areaBudget = PART_MAX_AREA;
  let plan = planFullPageCapture({
    fullW, fullH, viewportW: boxW, viewportH: boxH, dpr, maxArea: areaBudget,
  });
  let allocNoticeShown = false;
  const noteAllocFallback = () => {
    if (allocNoticeShown) return;
    allocNoticeShown = true;
    broadcast({ type: 'NOTICE_TEXT', text: t('parts_allocFallback') });
  };
  {
    const largest = plan.parts.reduce((m, pt) => Math.max(m, pt.w * pt.h), 0);
    if (largest > PART_PROVEN_AREA) {
      let ok = false;
      while (areaBudget > CAPTURE_AREA_FLOOR) {
        // F1: the largest part is re-picked from the CURRENT plan on
        // every pass. The old code probed the first plan's largest part
        // forever, so a failed probe could never succeed after the
        // replan shrank the parts (e.g. 12000x12000: 144M -> 76.8M ->
        // 48M px as the budget halves) and the capture always failed.
        const big = plan.parts.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a), plan.parts[0]);
        if (!big) break;
        const probe = await offscreenCall({ type: 'STITCH_PROBE', width: big.w, height: big.h }).catch(() => null);
        if (probe && probe.ok) { ok = true; break; }
        areaBudget = Math.max(CAPTURE_AREA_FLOOR, Math.floor(areaBudget / 2));
        noteAllocFallback();
        plan = planFullPageCapture({
          fullW, fullH, viewportW: boxW, viewportH: boxH, dpr, maxArea: areaBudget,
        });
      }
      if (!ok) throw fail('alloc-probe');
    }
  }

  if (notices.innerCaptured) {
    broadcast({ type: 'NOTICE_TEXT', text: t('scroll_innerCaptured') });
  }
  if (notices.nestedClipped) {
    broadcast({ type: 'NOTICE_TEXT', text: t('scroll_nestedClipped') });
  }
  if (notices.crossOriginClipped) {
    broadcast({ type: 'NOTICE_TEXT', text: t('scroll_crossOriginClipped') });
  }
  if (plan.parts.length > 1) {
    broadcast({ type: 'NOTICE_TEXT', text: t('part_splitting', { count: plan.parts.length }) });
  }
  if (plan.sanityCapped) {
    broadcast({ type: 'NOTICE_TEXT', text: t('part_sanityCapped', { count: plan.parts.length }) });
  }

  const origTargetScroll = await runInPageFunc(tabId, (t) => window.__imgfetch.readCaptureTargetScroll(t), [target]);
  // Device-px crop of the target's visible box inside each viewport tile
  // (container/frame targets; the document needs no crop). The box does
  // not move while its content scrolls, so one crop fits every tile.
  const crop = box ? {
    x: Math.max(0, Math.round(Math.max(box.x, 0) * dpr)),
    y: Math.max(0, Math.round(Math.max(box.y, 0) * dpr)),
    w: Math.max(1, Math.round(boxW * dpr)),
    h: Math.max(1, Math.round(boxH * dpr)),
  } : null;
  // CSS px box for the stability wait.
  const stableBox = box
    ? { x: Math.max(box.x, 0), y: Math.max(box.y, 0), w: boxW, h: boxH }
    : { x: 0, y: 0, w: ctx.viewportW, h: ctx.viewportH };

  const groupId = `grp-${Date.now()}-${cryptoIdSuffix()}`;
  openCaptureGroups.add(groupId);
  const partIds = [];
  let tileNo = 0;
  let lastCaptureAt = 0;
  let stopped = null; // { reason: 'cancel'|'tab'|'cap'|'alloc', total }
  let pendingGrowthDevH = 0;

  const singleColumn = () => plan.parts.every((pt) => pt.x0 === 0 && pt.w === plan.devW);
  const renumber = () => {
    plan.parts.forEach((pt, i) => { pt.index = i + 1; pt.total = plan.parts.length; });
  };
  const readTargetSize = async () => {
    const sz = await runInPageFunc(tabId, (t) => window.__imgfetch.readCaptureTargetSize(t), [target]).catch(() => null);
    return sz && Number(sz.scrollH) > 0 ? sz : null;
  };
  // Replace the parts from index `fromIdx` on with a fresh plan of the
  // region [regionY0Dev, newTotalDevH), planned as its own page and
  // shifted down. Single-column layouts only (tall pages, the growing
  // and fallback cases that matter); anything else keeps its plan.
  const replanRegion = (fromIdx, regionY0Dev, newTotalDevH) => {
    const regionDevH = Math.max(1, newTotalDevH - regionY0Dev);
    const sub = planFullPageCapture({
      fullW: currentFullW, fullH: regionDevH / dpr,
      viewportW: boxW, viewportH: boxH, dpr, maxArea: areaBudget,
    });
    if (sub.sanityCapped) plan.sanityCapped = true;
    plan.parts = [
      ...plan.parts.slice(0, fromIdx),
      ...shiftPlanParts(sub.parts, regionY0Dev, dpr),
    ];
    if (plan.parts.length > PART_MAX_COUNT) {
      plan.parts = plan.parts.slice(0, PART_MAX_COUNT);
      plan.sanityCapped = true;
    }
    plan.devH = regionY0Dev + sub.devH;
    renumber();
  };
  // Extend the part currently being stitched (its session is open in
  // the offscreen document) to cover a grown page height, adding the
  // new tile rows; anything past the part limits becomes new parts.
  const extendCurrentPart = async (part, newDevH) => {
    const maxH = Math.max(part.h, Math.min(plan.maxSide || PART_MAX_SIDE, Math.floor(areaBudget / plan.devW)));
    const wantH = Math.min(newDevH - part.y0, maxH);
    if (wantH > part.h) {
      const ext = await offscreenCall({ type: 'STITCH_EXTEND', height: wantH }).catch(() => null);
      if (ext && ext.ok) {
        const existing = new Set(part.tiles.map((t) => `${t.dx},${t.dy}`));
        const region = { x0: part.x0, y0: part.y0, w: part.w, h: wantH };
        for (const t of tilesCoveringRegion(region, plan.devW, newDevH, plan.tileW, plan.tileH, dpr)) {
          if (!existing.has(`${t.dx},${t.dy}`)) part.tiles.push(t);
        }
        part.h = wantH;
        part.cssH = part.h / dpr;
      }
    }
    if (part.y0 + part.h < newDevH) {
      const remY0 = part.y0 + part.h;
      const sub = planFullPageCapture({
        fullW: currentFullW, fullH: (newDevH - remY0) / dpr,
        viewportW: boxW, viewportH: boxH, dpr, maxArea: areaBudget,
      });
      plan.parts.push(...shiftPlanParts(sub.parts, remY0, dpr));
      if (plan.parts.length > PART_MAX_COUNT) {
        plan.parts = plan.parts.slice(0, PART_MAX_COUNT);
        plan.sanityCapped = true;
      }
    }
    plan.devH = Math.max(plan.devH, Math.min(newDevH, plan.parts.reduce((m, pt) => Math.max(m, pt.y0 + pt.h), 0)));
    renumber();
  };
  // Largest device-px Y whose rows are COMPLETELY captured in a part:
  // every tile row above it finished across the part's full width.
  // A stopped part is only saved cropped to this safe end.
  const safeCropEnd = (part, doneTiles) => {
    const rows = [...new Set(part.tiles.map((t) => t.dy))].sort((a, b) => a - b);
    let end = 0;
    for (const dy of rows) {
      if (dy > end) break;
      let x = 0;
      const iv = part.tiles
        .filter((t, i) => t.dy === dy && doneTiles.has(i))
        .map((t) => [t.dx, t.dx + plan.tileW])
        .sort((a, b) => a[0] - b[0]);
      let covered = iv.length > 0;
      for (const [a, b] of iv) {
        if (a > x) { covered = false; break; }
        x = Math.max(x, b);
      }
      if (!covered || x < part.w) break;
      // 1.5.2: a stopped part crops to the rows really painted. A
      // tile that came back short (or with a white unpainted strip)
      // records its effective height; cropping to the full planned
      // tile height delivered that strip as a white band at the
      // bottom of the stopped screenshot.
      const rowTiles = part.tiles.filter((t, i) => t.dy === dy && doneTiles.has(i));
      const effH = Math.min(...rowTiles.map((t) => t.effectiveH || plan.tileH));
      end = Math.max(end, Math.min(dy + effH, part.h));
    }
    return end;
  };

  try {
    for (let pi = 0; pi < plan.parts.length; pi += 1) {
      const part = plan.parts[pi];
      const begin = await offscreenCall({ type: 'STITCH_BEGIN', width: part.w, height: part.h }).catch(() => null);
      if (!begin || !begin.ok) {
        // Allocation failure on a later part: halve the area budget
        // and replan what is left (or the whole page when nothing has
        // been captured yet); never crash the worker.
        if (areaBudget > CAPTURE_AREA_FLOOR && (pi === 0 || singleColumn())) {
          areaBudget = Math.max(CAPTURE_AREA_FLOOR, Math.floor(areaBudget / 2));
          noteAllocFallback();
          if (pi === 0 && partIds.length === 0) {
            plan = planFullPageCapture({
              fullW: currentFullW, fullH: currentFullH,
              viewportW: boxW, viewportH: boxH, dpr, maxArea: areaBudget,
            });
          } else {
            replanRegion(pi, part.y0, plan.devH);
          }
          pi -= 1;
          continue;
        }
        stopped = { reason: 'alloc', total: plan.parts.length };
        break;
      }
      const doneTiles = new Set();
      let pendingStitch = null;
      let pendingTileIndex = -1;
      const flushStitch = async () => {
        if (!pendingStitch) return true;
        const r = await pendingStitch;
        pendingStitch = null;
        if (!r || !r.ok) return false;
        if (pendingTileIndex >= 0) {
          doneTiles.add(pendingTileIndex);
          const doneTile = part.tiles[pendingTileIndex];
          if (doneTile && !crop && r.bitmapH > 0) {
            // Effective painted height of this tile. A white strip
            // of 16px+ at the bottom is the cut band: first retry
            // the same tile once after a longer paint wait; if it
            // persists (or the bitmap itself is short), re-plan the
            // remaining rows from the covered end so the next tile
            // starts exactly where the painted content ended.
            const white = Math.max(0, Math.min(r.whiteStrip || 0, r.bitmapH));
            const effH = Math.max(1, Math.min(plan.tileH, r.bitmapH - (white >= 16 ? white : 0)));
            doneTile.effectiveH = effH;
            const coveredEnd = doneTile.dy + effH;
            if (white >= 16 && !doneTile.retriedWhite && coveredEnd < part.h) {
              doneTile.retriedWhite = true;
              part.tiles.splice(pendingTileIndex + 1, 0, { ...doneTile, effectiveH: undefined, retriedWhite: true });
            } else if (effH < plan.tileH - 4 && coveredEnd < part.h && part.w <= plan.tileW) {
              const rest = repairOffsets(coveredEnd, part.h, effH)
                .map((dy) => ({ sx: doneTile.sx, sy: (part.y0 + dy) / dpr, dx: doneTile.dx, dy }));
              part.tiles = [...part.tiles.slice(0, pendingTileIndex + 1), ...rest];
            }
          }
        }
        pendingTileIndex = -1;
        return true;
      };
      try {
        let ti = 0;
        let settleWaits = 0;
        for (;;) {
          while (ti < part.tiles.length) {
            if (fullCaptureCancel) { stopped = { reason: 'cancel', total: plan.parts.length }; break; }
            if (Date.now() - startedAt > CAPTURE_MAX_DURATION_MS) { stopped = { reason: 'cap', total: plan.parts.length }; break; }
            if (!(await tabStillActive())) { stopped = { reason: 'tab', total: plan.parts.length }; break; }
            // Flush the previous tile BEFORE scrolling: its measured
            // effective height may re-plan the remaining rows (white
            // cut band repair), and that must happen before the next
            // scroll position is chosen.
            if (!(await flushStitch())) throw fail('stitch-flush');
            const tile = part.tiles[ti];
            if (!tile) break;
            // Scroll the target; read back the ACTUAL position and derive
            // exact integer device-px offsets from it, so even a browser
            // that snaps fractional scrolls stitches without gaps.
            let actual = await runInPageFunc(
              tabId,
              (t, x, y) => window.__imgfetch.scrollCaptureTarget(t, x, y),
              [target, tile.sx, tile.sy],
            );
            if (!actual) throw fail('scroll-target');
            // A target that does not move when asked (wrong scroller,
            // virtual list still rendering) would stitch the same tile
            // repeatedly. Retry once after a settle wait; if it is
            // still stuck well before the bottom, fail honestly with
            // the stage named instead of delivering a repeated image.
            if (tile.sy > 4 && (actual.y || 0) < tile.sy - boxH / 2 && tile.sy < currentFullH - boxH - 4) {
              await new Promise((r) => setTimeout(r, 400));
              const retry = await runInPageFunc(
                tabId,
                (t, x, y) => window.__imgfetch.scrollCaptureTarget(t, x, y),
                [target, tile.sx, tile.sy],
              ).catch(() => null);
              if (retry) actual = retry;
              if ((actual.y || 0) < tile.sy - boxH / 2) throw fail('scroll-stuck', { want: tile.sy, got: actual.y });
            }
            const ax = Math.round((actual.x || 0) * dpr);
            const ay = Math.round((actual.y || 0) * dpr);
            // After the first tile, hide fixed AND sticky headers/banners
            // so they don't repeat in every tile (restored in finally).
            if (tileNo === 1) await setFixedHidden(true);
            // FIX 4.5: viewport stability instead of a fixed delay, then
            // respect the captureVisibleTab rate limit. The previous
            // tile's stitch (below) runs DURING this wait: the pipeline
            // overlaps, and at most one tile bitmap is ever in flight.
            await runInPageFunc(
              tabId,
              (b, ms) => window.__imgfetch.waitForViewportStable(b, ms),
              [stableBox, 2500],
            ).catch(() => null);
            if (tile.retriedWhite) await new Promise((r) => setTimeout(r, 600));
            const sinceLast = Date.now() - lastCaptureAt;
            if (sinceLast < TILE_GAP_MS) {
              await new Promise((r) => setTimeout(r, TILE_GAP_MS - sinceLast));
            }
            // The stability wait and the rate-limit gap are exactly
            // when a user switch or cancel lands, so re-check BEFORE
            // the screenshot and again AFTER it. A bitmap grabbed
            // across a switch can show the OTHER tab (captureVisibleTab
            // photographs the active tab, not necessarily ours), so
            // such a tile is discarded, never stitched: the part is
            // cropped to the complete tiles before it instead.
            if (fullCaptureCancel) { stopped = { reason: 'cancel', total: plan.parts.length }; break; }
            if (!(await tabStillActive())) { stopped = { reason: 'tab', total: plan.parts.length }; break; }
            const shot = await captureTile(windowId);
            lastCaptureAt = Date.now();
            if (!shot) throw fail('tile-capture');
            if (fullCaptureCancel) { stopped = { reason: 'cancel', total: plan.parts.length }; break; }
            if (!(await tabStillActive())) { stopped = { reason: 'tab', total: plan.parts.length }; break; }
            tileNo += 1;
            const futureTiles = plan.parts.slice(pi + 1).reduce((n, pt) => n + pt.tiles.length, 0);
            const tileCount = tileNo + (part.tiles.length - ti - 1) + futureTiles;
            if (tileCount > 1) {
              // Round 5: tile progress is a live status broadcast,
              // not a toast per tile (NOTICE_TEXT stays for one-off
              // notices like capped, stopped and captured).
              setCaptureProgress({
                part: plan.parts.length > 1 ? part.index : 1,
                partTotal: plan.parts.length,
                tile: tileNo,
                tileCount,
                phase: 'capturing',
              });
            }
            if (!(await flushStitch())) throw fail('stitch-flush');
            const tileMsg = {
              type: 'STITCH_TILE',
              dataUrl: shot,
              dx: ax - part.x0,
              dy: ay - part.y0,
            };
            if (crop) {
              tileMsg.sx = crop.x;
              tileMsg.sy = crop.y;
              tileMsg.sw = crop.w;
              tileMsg.sh = crop.h;
            }
            pendingTileIndex = ti;
            pendingStitch = offscreenCall(tileMsg).catch(() => null);
            ti += 1;
            // Growing pages: sample the target size periodically; the
            // remaining plan is replanned between parts, and the last
            // part is extended in the settle phase below.
            if (tileNo % 8 === 0) {
              const sz = await readTargetSize();
              if (sz) {
                currentFullH = sz.scrollH;
                currentFullW = sz.scrollW;
                const nd = Math.round(sz.scrollH * dpr);
                if (nd > pendingGrowthDevH) pendingGrowthDevH = nd;
              }
            }
          }
          if (stopped) break;
          if (pi !== plan.parts.length - 1) break;
          // Last part: the page must have stopped growing. Re-read the
          // height; growth extends this part (or appends new parts),
          // a settled height (two reads, a short bounded wait apart)
          // ends the capture.
          const sz = await readTargetSize();
          if (sz) {
            currentFullH = sz.scrollH;
            currentFullW = sz.scrollW;
            const nd = Math.round(sz.scrollH * dpr);
            const ndw = Math.round(sz.scrollW * dpr);
            if (ndw === plan.devW && nd >= plan.devH + plan.tileH && singleColumn()) {
              if (!(await flushStitch())) throw fail('stitch-flush-grow');
              const beforeTiles = part.tiles.length;
              await extendCurrentPart(part, nd);
              if (part.tiles.length > beforeTiles) continue;
              break; // at a part limit: remainder parts were appended
            }
          }
          if (settleWaits >= 1) break;
          settleWaits += 1;
          await new Promise((r) => setTimeout(r, 350));
        }
        if (!(await flushStitch())) throw fail('stitch-flush-end');
      } catch (err) {
        await offscreenCall({ type: 'STITCH_ABORT' }).catch(() => null);
        throw err;
      }
      if (stopped) {
        // Deliver the finished parts, plus this part cropped to the
        // rows really captured when that is safe. Nothing is lost and
        // nothing half-stitched is presented as complete.
        const cropEnd = safeCropEnd(part, doneTiles);
        let savedPartial = false;
        if (cropEnd > 0) {
          const end = await offscreenCall({
            type: 'STITCH_END_BLOB', format: 'png', cropHeight: cropEnd,
            record: {
              id: makeCaptureId(), partIndex: part.index, partTotal: plan.parts.length,
              groupId, groupOpen: true, at: Date.now(),
            },
          }).catch(() => null);
          if (end && end.ok) {
            await registerStoredCapture(end.id, {
              width: end.width, height: end.height, partIndex: part.index,
              partTotal: plan.parts.length, groupId, at: Date.now(), bytes: end.bytes,
            });
            partIds.push(end.id);
            savedPartial = true;
          }
        }
        if (!savedPartial) {
          await offscreenCall({ type: 'STITCH_ABORT' }).catch(() => null);
        }
        break;
      }
      // The part is encoded with canvas.toBlob in the offscreen
      // document and written straight into IndexedDB as a Blob record;
      // only its id and byte size come back here.
      const end = await offscreenCall({
        type: 'STITCH_END_BLOB', format: 'png',
        record: {
          id: makeCaptureId(), partIndex: part.index, partTotal: plan.parts.length,
          groupId, groupOpen: true, at: Date.now(),
        },
      }).catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
      if (!end || !end.ok) throw fail('stitch-end', end && end.error);
      await registerStoredCapture(end.id, {
        width: end.width, height: end.height, partIndex: part.index,
        partTotal: plan.parts.length, groupId, at: Date.now(), bytes: end.bytes,
      });
      partIds.push(end.id);
      // Growth noticed while this part ran: replan the parts that have
      // not started yet so the new tail is captured too.
      if (pi < plan.parts.length - 1 && pendingGrowthDevH >= plan.devH + plan.tileH && singleColumn()) {
        const nextY0 = plan.parts[pi + 1].y0;
        replanRegion(pi + 1, nextY0, pendingGrowthDevH);
        pendingGrowthDevH = 0;
      }
    }
  } finally {
    // FIX 4.5: always restore the page, even on failure, cancellation,
    // or abort. Best-effort: the tab may be closed already.
    fullCaptureCancel = false;
    const ox = (origTargetScroll && origTargetScroll.x) || 0;
    const oy = (origTargetScroll && origTargetScroll.y) || 0;
    await runInPageFunc(tabId, (t, x, y) => window.__imgfetch.scrollCaptureTarget(t, x, y),
      [target, ox, oy]).catch(() => {});
    await runInPageFunc(tabId, () => window.__imgfetch.restoreCaptureTarget()).catch(() => {});
    const wx = (origWinScroll && origWinScroll.x) || 0;
    const wy = (origWinScroll && origWinScroll.y) || 0;
    await runInPageFunc(tabId, (x, y) => window.scrollTo(x, y), [wx, wy]).catch(() => {});
    await setFixedHidden(false);
  }

  // The capture is over and the page is restored. Only NOW may a tab
  // open: the group's records get their final partTotal, then exactly
  // one tab appears (the editor for a single part, the Parts overview
  // for several parts or for a stopped multi-part capture).
  try {
    if (partIds.length) {
      await offscreenCall({
        type: 'CAPTURE_GROUP_FINALIZE', groupId, partTotal: partIds.length,
      }).catch(() => null);
    }
  } finally {
    openCaptureGroups.delete(groupId);
  }
  if (!partIds.length) {
    if (stopped && stopped.reason === 'cancel') throw new Error(friendlyError('cancelled'));
    throw fail('no-parts');
  }
  if (stopped) {
    if (stopped.reason === 'cap') {
      broadcast({ type: 'NOTICE_TEXT', text: t('parts_capped') });
    } else {
      if (stopped.reason === 'alloc') noteAllocFallback();
      broadcast({
        type: 'NOTICE_TEXT',
        text: t('parts_stopped', { count: partIds.length, total: Math.max(stopped.total || 0, partIds.length) }),
      });
    }
    await openResultTab('pages/parts.html', groupId);
    endCaptureProgress('stopped');
    return { id: partIds[0], partIds, groupId, stopped: true };
  }
  if (partIds.length === 1) {
    const st = await getSettings();
    const page = st.annotateAfterCapture ? 'pages/annotate.html' : 'pages/capture.html';
    await openResultTab(page, partIds[0]);
    if (tileNo > 1) {
      broadcast({
        type: 'NOTICE_TEXT',
        text: t('sw_fullPageCaptured', { width: plan.parts[0].w, height: plan.parts[0].h }),
      });
    }
    endCaptureProgress('done');
    return { id: partIds[0], partIds, groupId };
  }
  await openResultTab('pages/parts.html', groupId);
  endCaptureProgress('done');
  return { id: partIds[0], partIds, groupId };
}
/**
 * Copy an image to the clipboard from inside the page itself. The page owns
 * blob: URLs and sends its own referrer/cookies, so this succeeds where the
 * offscreen copy fails (page blobs, hotlink-protected images). Returns true
 * when something image-like landed on the clipboard.
 */
/**
 * Copy Image URL support: read the right-clicked <img> straight from the
 * page so we can prefer its currentSrc (what the browser actually rendered
 * for srcset/<picture>), then its src attribute, <source> srcsets and the
 * page's own lazy-load attributes. Matches the element by the context
 * menu's srcUrl; returns null when the element can't be reached (restricted
 * page, shadow DOM, …) and the caller falls back to info.srcUrl.
 */
async function readImageDescriptor(tabId, srcUrl) {
  if (!Number.isInteger(tabId) || tabId < 0 || !srcUrl) return null;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      func: (wantedSrc) => {
        try {
          const norm = (u) => {
            try {
              return new URL(String(u), location.href).href;
            } catch {
              return '';
            }
          };
          const target = norm(wantedSrc);
          if (!target) return null;
          const imgs = Array.from(document.querySelectorAll('img'));
          const el =
            imgs.find((i) => norm(i.currentSrc) === target) ||
            imgs.find((i) => norm(i.getAttribute('src') || '') === target);
          if (!el) return null;
          const pic = el.closest('picture');
          const sourceSrcsets = [];
          if (pic) {
            for (const s of pic.querySelectorAll('source')) {
              const ss = s.getAttribute('srcset');
              if (ss) sourceSrcsets.push(ss);
            }
          }
          const lazy = {};
          for (const a of [
            'data-src',
            'data-original',
            'data-lazy-src',
            'data-srcset',
            'data-original-src',
            'data-full-src',
            'data-hi-res-src',
            'data-large-src',
          ]) {
            const v = el.getAttribute(a);
            if (v) lazy[a] = v;
          }
          return {
            currentSrc: el.currentSrc || '',
            srcAttr: el.getAttribute('src') || '',
            sourceSrcsets,
            lazy,
            naturalWidth: el.naturalWidth || 0,
            naturalHeight: el.naturalHeight || 0,
          };
        } catch {
          return null;
        }
      },
      args: [String(srcUrl)],
    });
    return (res && res.result) || null;
  } catch {
    return null;
  }
}

/**
 * Copy a URL as plain text inside the page (ISOLATED world). The context
 * menu click carries user activation, which is why this succeeds where the
 * offscreen document's clipboard write can fail ("Document is not focused").
 * Same pattern as copyImageInPage, which is why Copy Image already works.
 */
async function copyLinkTextInPage(tabId, text) {
  if (!Number.isInteger(tabId) || tabId < 0 || !text) return false;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      func: (t) =>
        (async () => {
          try {
            await navigator.clipboard.writeText(t);
            return true;
          } catch {
            try {
              const ta = document.createElement('textarea');
              ta.value = t;
              ta.setAttribute('readonly', '');
              ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
              document.documentElement.appendChild(ta);
              ta.select();
              const ok = document.execCommand('copy');
              ta.remove();
              return !!ok;
            } catch {
              return false;
            }
          }
        })(),
      args: [String(text)],
    });
    return !!(res && res.result === true);
  } catch {
    return false;
  }
}

/**
 * Small non-blocking toast inside the page (auto-fades, never navigates,
 * never opens anything). Used for the Copy Image URL confirmations.
 */
async function showPageToast(tabId, text, isError) {
  if (!Number.isInteger(tabId) || tabId < 0 || !text) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      func: (msg, err) => {
        try {
          const prev = document.querySelector('[data-imgfetch-toast]');
          if (prev) prev.remove();
          const el = document.createElement('div');
          el.setAttribute('data-imgfetch-toast', '1');
          el.textContent = msg;
          el.style.cssText =
            'position:fixed;bottom:22px;left:50%;transform:translateX(-50%);' +
            'z-index:2147483647;background:' +
            (err ? '#b3261e' : '#171a2e') +
            ';color:#fff;font:13px/1.4 system-ui,sans-serif;padding:10px 16px;' +
            'border-radius:999px;box-shadow:0 6px 24px rgba(0,0,0,.4);' +
            'pointer-events:none;opacity:0;transition:opacity .18s ease;';
          document.documentElement.appendChild(el);
          requestAnimationFrame(() => {
            el.style.opacity = '1';
          });
          setTimeout(() => {
            el.style.opacity = '0';
            setTimeout(() => el.remove(), 300);
          }, 2200);
        } catch {
          /* never break the page */
        }
      },
      args: [String(text), !!isError],
    });
  } catch {
    /* toast is best-effort */
  }
}

async function copyImageInPage(tabId, srcUrl) {
  if (!Number.isInteger(tabId) || tabId < 0 || !srcUrl) return false;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'ISOLATED',
    func: (src) => (async () => {
      try {
        let blob = null;
        let redirectBlocked = false;
        try {
          // H3: cookies go only to the same origin as the page. A
          // cross-origin image host that opts into credentialed CORS
          // must never receive the user's cookies for that site from
          // this fetch; the canvas fallback below covers those images.
          let sameOrigin = false;
          try {
            sameOrigin = new URL(src, location.href).origin === location.origin;
          } catch {
            sameOrigin = false;
          }
          // L3: this fetch used to be uncapped (res.blob() buffered
          // whatever the host sent) and followed redirects blindly.
          // Now: manual redirects with each hop re-checked against
          // the private-network rule (same-host page exception),
          // credentials dropped on a cross-origin hop, and the body
          // streamed under a 50 MB cap. This runs in-page, so the
          // private-host check is a compact local copy of the
          // core/urls.js rule (no imports in injected code).
          const isPrivateHost = (host) => {
            const h = String(host || '').toLowerCase().replace(/\.$/, '');
            if (!h) return true;
            if (h === 'localhost' || h.endsWith('.localhost')
              || h.endsWith('.local') || h.endsWith('.internal')
              || h.endsWith('.lan') || h.endsWith('.home.arpa')) return true;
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
              if (inner === '::1' || inner === '::') return true;
              if (/^f[cd][0-9a-f]{2}:/.test(inner) || /^fe[89ab][0-9a-f]:/.test(inner)) return true;
              const mapped = /^::ffff:(\d{1,3})\.(\d{1,3})\./.exec(inner);
              if (mapped) return isPrivateHost(`${mapped[1]}.${mapped[2]}.0.0`);
              return false;
            }
            return !h.includes('.');
          };
          const MAX_COPY_BYTES = 50_000_000;
          let current = new URL(src, location.href).toString();
          let credentials = sameOrigin ? 'include' : 'omit';
          let res = null;
          for (let hop = 0; hop <= 5; hop += 1) {
            res = await fetch(current, { credentials, redirect: 'manual' });
            if (![301, 302, 303, 307, 308].includes(res.status)) break;
            const locationHeader = res.headers.get('location');
            try { if (res.body) await res.body.cancel(); } catch { /* closed */ }
            if (!locationHeader || hop === 5) { redirectBlocked = true; res = null; break; }
            const next = new URL(locationHeader, current);
            const sameHostAsPage = next.hostname.toLowerCase()
              === location.hostname.toLowerCase();
            if ((next.protocol !== 'http:' && next.protocol !== 'https:')
              || next.username || next.password
              || (isPrivateHost(next.hostname) && !sameHostAsPage)) {
              redirectBlocked = true;
              res = null;
              break;
            }
            if (next.origin !== new URL(current).origin) credentials = 'omit';
            current = next.toString();
            res = null;
          }
          if (res && res.ok) {
            const declared = Number(res.headers.get('content-length'));
            if (Number.isFinite(declared) && declared > MAX_COPY_BYTES) {
              try { if (res.body) await res.body.cancel(); } catch { /* closed */ }
            } else if (res.body && typeof res.body.getReader === 'function') {
              const reader = res.body.getReader();
              const chunks = [];
              let total = 0;
              let tooLarge = false;
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value && value.length) {
                  total += value.length;
                  if (total > MAX_COPY_BYTES) {
                    tooLarge = true;
                    try { await reader.cancel(); } catch { /* closed */ }
                    break;
                  }
                  chunks.push(value);
                }
              }
              if (!tooLarge) {
                const type = String(res.headers.get('content-type') || '').split(';')[0].trim();
                if (type.startsWith('image/')) blob = new Blob(chunks, { type });
              }
            } else {
              const b = await res.blob();
              if (b && b.size <= MAX_COPY_BYTES
                && String(b.type || '').startsWith('image/')) blob = b;
            }
          }
        } catch {
          blob = null;
        }
        // L3: a blocked redirect must not fall through to the canvas
        // <img> route, which would load the same private target.
        if (redirectBlocked) return false;
        if (!blob) {
          // Canvas route: load via <img>, re-export as PNG. Needs a
          // CORS-clean image; a tainted canvas throws and we bail out.
          const img = await new Promise((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error('load-failed'));
            if (!src.startsWith('blob:') && !src.startsWith('data:')) {
              im.crossOrigin = 'anonymous';
            }
            im.referrerPolicy = 'no-referrer';
            im.src = src;
          });
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          // Phase 5 item C: the clipboard-safe size is the conservative
          // canvas limit (16384 px per side, 268,435,456 total pixels),
          // not the old 8000 px / 32 MP cap; a long screenshot past the
          // old cap was refused outright instead of copied.
          if (!(w > 0 && h > 0) || w > 16384 || h > 16384 || w * h > 268_435_456) {
            return false;
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d').drawImage(img, 0, 0);
          blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
        }
        if (!blob) return false;
        const type = String(blob.type || '').startsWith('image/') ? blob.type : 'image/png';
        await navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
        return true;
      } catch {
        return false;
      }
    })(),
    args: [String(srcUrl)],
  }).catch(() => null);
  return !!(results && results[0] && results[0].result === true);
}

/* ------------------------------------------------------------------ */
/* Open Original                                                       */
/* ------------------------------------------------------------------ */

/** Tell the user something even when the popup is closed. */
function notifyUser(message) {
  broadcast({ type: 'NOTICE_TEXT', text: message });
  chrome.notifications
    .create({ type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-48.png'), title: 'ImgFetch', message })
    .catch(() => {});
}

/** URL parameters that ask the server for a download, not a view. */
function hasDownloadHint(url) {
  try {
    const q = new URL(url).searchParams;
    for (const key of ['download', 'dl', 'attachment']) {
      const v = q.get(key);
      if (v !== null && !/^(0|false|no)$/i.test(v)) return true;
    }
    for (const key of ['disposition', 'content-disposition', 'response-content-disposition']) {
      if (/attachment/i.test(q.get(key) || '')) return true;
    }
  } catch {
    /* not a parseable URL; no hint */
  }
  return false;
}

/**
 * Best-effort HEAD probe: would a direct tab navigation download this
 * image instead of showing it (Content-Disposition: attachment, or a
 * download content type)? Returns null when inconclusive (HEAD refused,
 * hotlink protection, timeout, private-network guard): the caller then
 * opens the tab directly, which is the browser's own navigation with
 * the user's cookies and always the more compatible path. A probe must
 * never block opening the image.
 */
async function probeDownloadForcing(url, pageUrl) {
  if (isPrivateNetworkFetchBlocked(url, pageUrl)) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 2500);
  try {
    // M2: manual redirects, each hop vetted before it is requested;
    // a bounce to a private address makes the probe inconclusive
    // (null) instead of issuing the HEAD there.
    const res = await fetchGuardedRedirects(fetch, url, {
      method: 'HEAD',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctl.signal,
    }, pageUrl);
    if (!res || !res.ok) return null;
    if (res.url && isRedirectBlocked(res.url, pageUrl)) return null;
    const disposition = res.headers.get('content-disposition') || '';
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const downloadType = /^(application\/(octet-stream|x-download|force-download)|binary\/octet-stream)\b/.test(type);
    return { forcing: /^\s*attachment\b/i.test(disposition) || downloadType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Open the extension viewer page for an http(s) image URL. An <img>
 * subresource ignores Content-Disposition, so attachment-served images
 * display instead of downloading. */
async function openOriginalViewer(srcUrl, pageUrl) {
  try {
    const q = new URLSearchParams({ src: srcUrl });
    if (pageUrl) q.set('pageUrl', pageUrl);
    const tab = await chrome.tabs.create({
      url: chrome.runtime.getURL(`pages/view.html?${q.toString()}`),
    });
    return !!tab;
  } catch {
    return false;
  }
}

/** Open the viewer for image bytes already in hand (data:/page blob:),
 * handed over through session storage; a top-level data: tab is the
 * fallback for payloads too large to store. */
async function openOriginalDataViewer(dataUrl) {
  if (dataUrl.length <= 7_000_000) {
    const id = `view-${Date.now()}-${cryptoIdSuffix()}`;
    try {
      await chrome.storage.session.set({ [`imgfetch.${id}`]: { dataUrl, at: Date.now() } });
      const tab = await chrome.tabs.create({ url: chrome.runtime.getURL(`pages/view.html#${id}`) });
      if (tab) return true;
    } catch {
      /* fall through to the direct data: tab */
    }
  }
  // H1: never open a page-supplied SVG as a top-level data: document;
  // its script would run. The viewer page shows it as an <img>
  // (scriptless); when that path is unavailable, fail honestly.
  if (/^data:image\/svg\+xml[;,]/i.test(dataUrl)) return false;
  try {
    const tab = await chrome.tabs.create({ url: dataUrl });
    return !!tab;
  } catch {
    return false;
  }
}

/**
 * Open Original (1.4.0): reliably open the image in a NEW TAB, never
 * download it and never fail silently.
 * - http(s): tabs.create with the URL, unless the URL or a HEAD probe
 *   says the server forces a download, in which case the extension
 *   viewer page displays the same URL as an <img> (which ignores
 *   Content-Disposition).
 * - blob: resolved in its own page first (only that page can read it);
 *   when that page cannot be scripted, a clear message is shown.
 * - data: shown in the viewer page.
 * Returns true when a tab was opened. With opts.notify !== false the
 * failure message is shown here; message-route callers surface it
 * themselves and pass notify:false.
 */
async function openOriginalImage(rawUrl, pageUrl, tabId, opts = {}) {
  await i18nReady;
  const fail = () => {
    if (opts.notify !== false) notifyUser(t('info_cannotOpenTab'));
    return false;
  };
  const url = normalizeUrl(String(rawUrl || ''), String(pageUrl || ''));
  if (!url) return fail();
  let opened = false;
  if (url.startsWith('blob:')) {
    const dataUrl = Number.isInteger(tabId)
      ? await resolveBlobUrl(tabId, url, { thumb: false }).catch(() => null)
      : null;
    opened = dataUrl ? await openOriginalDataViewer(dataUrl) : false;
  } else if (url.startsWith('data:')) {
    opened = await openOriginalDataViewer(url);
  } else if (hasDownloadHint(url)) {
    opened = await openOriginalViewer(url, pageUrl);
  } else {
    const probe = await probeDownloadForcing(url, pageUrl);
    if (probe && probe.forcing) {
      opened = await openOriginalViewer(url, pageUrl);
    } else {
      try {
        const tab = await chrome.tabs.create({ url });
        opened = !!tab;
      } catch {
        opened = await openOriginalViewer(url, pageUrl);
      }
    }
  }
  return opened ? true : fail();
}

/* ------------------------------------------------------------------ */
/* Context menus                                                       */
/* ------------------------------------------------------------------ */

const MENU_IDS = {
  rootImage: 'imgfetch-image',
  smart: 'imgfetch-smart',
  saveAs: 'imgfetch-saveas',
  saveOriginal: 'imgfetch-save-original',
  savePng: 'imgfetch-save-png',
  saveJpg: 'imgfetch-save-jpg',
  saveWebp: 'imgfetch-save-webp',
  saveAvif: 'imgfetch-save-avif',
  saveGif: 'imgfetch-save-gif',
  saveSvg: 'imgfetch-save-svg',
  saveBmp: 'imgfetch-save-bmp',
  sepImage1: 'imgfetch-sep-image-1',
  openOriginal: 'imgfetch-open-original',
  copyLink: 'imgfetch-copy-link',
  copyImage: 'imgfetch-copy-image',
  lensSearch: 'imgfetch-lens-search',
  imageInfo: 'imgfetch-info',
  sepImage2: 'imgfetch-sep-image-2',
  sepImage3: 'imgfetch-sep-image-3',
  sepImage4: 'imgfetch-sep-image-4',
  scanPage: 'imgfetch-scan-page',
  shotVisible: 'imgfetch-shot-visible',
  shotArea: 'imgfetch-shot-area',
  shotFull: 'imgfetch-shot-full',
  shotElement: 'imgfetch-shot-element',
  openSettings: 'imgfetch-open-settings',
  rootPage: 'imgfetch-page',
  pageScan: 'imgfetch-page-scan',
  pageShotVisible: 'imgfetch-page-shot-visible',
  pageShotArea: 'imgfetch-page-shot-area',
  pageShotFull: 'imgfetch-page-shot-full',
  pageShotElement: 'imgfetch-page-shot-element',
  sepPage1: 'imgfetch-sep-page-1',
  sepPage2: 'imgfetch-sep-page-2',
  pageSettings: 'imgfetch-page-settings',
};

function hostOfPageUrl(pageUrl) {
  try {
    return normalizeHost(new URL(pageUrl).hostname);
  } catch {
    return '';
  }
}

/**
 * F1: the raw hostname of a page URL, never throwing. Three history
 * entries built it with `new URL(pageUrl).hostname` after the download
 * had already started, so a malformed pageUrl orphaned the download
 * (untracked, no history, queue reporting failure for a saved file).
 * Unlike hostOfPageUrl this keeps the exact hostname (no www strip),
 * so the same-private-host exception for intranets is unchanged.
 */
function safePageHost(pageUrl) {
  try {
    return pageUrl ? new URL(pageUrl).hostname : '';
  } catch {
    return '';
  }
}

/**
 * H8: single choke point for site preferences and global quality defaults.
 * Returns the effective download mode for a page.
 * Precedence: per-site preference > the action's requested mode >
 * qualityPreference (B3: defaultAction was removed, every action names its
 * mode explicitly, so there is no generic case left for it).
 * Throws when ImgFetch is paused on the site ('disabled').
 */
function sitePrefFor(settings, host) {
  const h = String(host || '').toLowerCase();
  const raw = h && settings.sitePrefs[h];
  if (!raw) return '';
  return raw === 'best' ? 'smart' : raw; // legacy installs stored 'best'
}

function resolveDownloadMode(settings, pageUrl, requested) {
  const host = hostOfPageUrl(pageUrl);
  const pref = sitePrefFor(settings, host);
  if (pref === 'disabled') throw new Error(friendlyError('disabled-site'));
  if (pref === 'smart' || pref === 'normal') return pref;
  const req = String(requested || '');
  if (req === 'smart' || req === 'normal' || req === 'original' || req === 'best') return req;
  const q = qualityModeForHost(settings, host); // 'smart' | 'original' here
  return q === 'disabled' ? 'smart' : q; // unreachable, safety net
}

/** Throw when ImgFetch is paused on the page's site (H8). */
function assertSiteAllowed(settings, pageUrl) {
  if (sitePrefFor(settings, hostOfPageUrl(pageUrl)) === 'disabled') {
    throw new Error(friendlyError('disabled-site'));
  }
}

/** Apply concurrency + retry settings to the queue before enqueuing (H8). */
function prepareQueue(settings) {
  queue.concurrency = settings.maxConcurrent;
  queue.maxAttempts = settings.autoRetryOnce ? 2 : 1;
}

/**
 * M7: block extension-privileged fetches (no CORS) to private networks,
 * loopback, link-local, RFC-1918, unless the page itself is on that host.
 * A malicious page could otherwise make the browser GET internal URLs.
 * Throws a friendly error; the queue surfaces it like any download failure.
 * B2: the rule lives in core/urls.js so offscreen.js and info.js apply
 * the identical check.
 */
function checkPublicFetch(url, pageUrl) {
  if (!isPrivateNetworkFetchBlocked(url, pageUrl)) return;
  throw new Error(friendlyError('private-network'));
}

let menuBuildChain = Promise.resolve();
async function buildMenus() {
  // F6: serialize overlapping calls so removeAll/create cannot interleave
  // and produce duplicate-id errors.
  const run = menuBuildChain.then(() => buildMenusInner());
  menuBuildChain = run.catch(() => {});
  return run;
}

async function buildMenusInner() {
  // B: menu titles come from the loaded locale.
  await i18nReady;
  chrome.contextMenus.removeAll(() => {
    const img = ['image'];
    const page = ['page'];
    const M = MENU_IDS;

    // ---- Image menu: ImgFetch ----
    // Flat top level grouped by separators; Save Image As is the only
    // submenu. Capture actions sit directly in the main menu (no More
    // or Screenshot nesting). Site preferences live in Settings.
    chrome.contextMenus.create({ id: M.rootImage, title: 'ImgFetch', contexts: img });
    chrome.contextMenus.create({
      id: M.smart, parentId: M.rootImage, title: t('popup_qualitySmart'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.saveAs, parentId: M.rootImage, title: t('menu_saveAs'), contexts: img,
    });
    for (const [id, label] of [
      [M.saveOriginal, t('popup_formatOriginal')],
      [M.savePng, 'PNG'],
      [M.saveJpg, 'JPG'],
      [M.saveWebp, 'WebP'],
      [M.saveAvif, 'AVIF'],
      [M.saveGif, 'GIF'],
      [M.saveSvg, t('menu_svgEmbedded')],
      [M.saveBmp, 'BMP'],
    ]) {
      chrome.contextMenus.create({ id, parentId: M.saveAs, title: label, contexts: img });
    }
    chrome.contextMenus.create({
      id: M.copyImage, parentId: M.rootImage, title: t('menu_copyImage'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.copyLink, parentId: M.rootImage, title: t('menu_copyLink'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.openOriginal, parentId: M.rootImage, title: t('menu_openOriginal'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.sepImage1, type: 'separator', parentId: M.rootImage, contexts: img,
    });
    chrome.contextMenus.create({
      id: M.imageInfo, parentId: M.rootImage, title: t('menu_imageInfo'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.lensSearch, parentId: M.rootImage, title: t('menu_lens'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.sepImage2, type: 'separator', parentId: M.rootImage, contexts: img,
    });
    for (const [id, label] of [
      [M.shotVisible, t('menu_shotVisible')],
      [M.shotArea, t('menu_shotArea')],
      [M.shotElement, t('menu_shotElement')],
      [M.shotFull, t('menu_shotFull')],
    ]) {
      chrome.contextMenus.create({ id, parentId: M.rootImage, title: label, contexts: img });
    }
    chrome.contextMenus.create({
      id: M.sepImage3, type: 'separator', parentId: M.rootImage, contexts: img,
    });
    chrome.contextMenus.create({
      id: M.scanPage, parentId: M.rootImage, title: t('menu_scanPage'), contexts: img,
    });
    chrome.contextMenus.create({
      id: M.sepImage4, type: 'separator', parentId: M.rootImage, contexts: img,
    });
    chrome.contextMenus.create({
      id: M.openSettings, parentId: M.rootImage, title: t('menu_settings'), contexts: img,
    });

    // ---- Page menu ----
    chrome.contextMenus.create({ id: M.rootPage, title: 'ImgFetch', contexts: page });
    chrome.contextMenus.create({
      id: M.pageShotVisible, parentId: M.rootPage, title: t('menu_shotVisible'), contexts: page,
    });
    chrome.contextMenus.create({
      id: M.pageShotArea, parentId: M.rootPage, title: t('menu_shotArea'), contexts: page,
    });
    chrome.contextMenus.create({
      id: M.pageShotElement, parentId: M.rootPage, title: t('menu_shotElement'), contexts: page,
    });
    chrome.contextMenus.create({
      id: M.pageShotFull, parentId: M.rootPage, title: t('menu_shotFull'), contexts: page,
    });
    chrome.contextMenus.create({
      id: M.sepPage1, type: 'separator', parentId: M.rootPage, contexts: page,
    });
    chrome.contextMenus.create({
      id: M.pageScan, parentId: M.rootPage, title: t('menu_scanPage'), contexts: page,
    });
    chrome.contextMenus.create({
      id: M.sepPage2, type: 'separator', parentId: M.rootPage, contexts: page,
    });
    chrome.contextMenus.create({
      id: M.pageSettings, parentId: M.rootPage, title: t('menu_settings'), contexts: page,
    });
  });
}

/** Surface capture errors even when the popup is already closed. */
function shotError(err) {
  const msg = String((err && err.message) || err).slice(0, 200);
  broadcast({ type: 'NOTICE', detail: msg });
  chrome.notifications
    .create({ type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-48.png'), title: 'ImgFetch', message: msg })
    .catch(() => {});
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    await handleMenuClick(info, tab);
  } catch (err) {
    broadcast({ type: 'NOTICE', code: 'download-failed', detail: String(err && err.message || err).slice(0, 200) });
  }
});

async function handleMenuClick(info, tab) {
  const settings = await getSettings();
  const pageUrl = (tab && tab.url) || '';
  const host = hostOfPageUrl(pageUrl);
  const siteAllowed = [
    MENU_IDS.openSettings,
    MENU_IDS.pageSettings,
  ];
  // H8: paused sites are honored here; Settings stays available so the
  // user can re-enable the site under Settings > Site preferences.
  try {
    assertSiteAllowed(settings, pageUrl);
  } catch {
    if (!siteAllowed.includes(info.menuItemId)) {
      broadcast({ type: 'NOTICE', code: 'disabled-site' });
      return;
    }
  }

  const enqueueOne = (srcUrl, mode, format) => {
    const effMode = resolveDownloadMode(settings, pageUrl, mode); // H8
    // "Ask for filename", open the rename sheet instead of downloading.
    if (settings.askFilename) {
      const q = new URLSearchParams({
        src: srcUrl || '',
        mode: effMode,
        format: format || 'as-is',
        pageUrl: pageUrl || '',
        tabId: tab && typeof tab.id === 'number' ? String(tab.id) : '',
      });
      chrome.tabs.create({ url: chrome.runtime.getURL(`pages/rename.html?${q.toString()}`) });
      return;
    }
    prepareQueue(settings);
    queue.enqueue([{
      id: `m-${Date.now()}-${cryptoIdSuffix()}`,
      label: filenameHintFromUrl(srcUrl) || 'image',
      payload: {
        srcUrl, mode: effMode, format, pageUrl,
        pageTitle: (tab && tab.title) || '',
        tabId: tab && typeof tab.id === 'number' ? tab.id : null,
        kind: 'single',
      },
    }]);
    broadcast({ type: 'NOTICE', code: 'queued' });
    // Show the popup with the download progress (best-effort: needs a user
    // gesture and Chrome 127+; silently ignored otherwise).
    openPopupBestEffort();
  };



  switch (info.menuItemId) {
    case MENU_IDS.smart:
      enqueueOne(info.srcUrl, 'smart', 'as-is');
      break;
    case MENU_IDS.saveOriginal:
      // Exact source, no probing, no conversion: the file keeps its
      // original format. A per-site preference still takes precedence
      // inside resolveDownloadMode (H8), as for every menu download.
      enqueueOne(info.srcUrl, 'original', 'as-is');
      break;
    case MENU_IDS.savePng:
      enqueueOne(info.srcUrl, 'smart', 'png');
      break;
    case MENU_IDS.saveJpg:
      enqueueOne(info.srcUrl, 'smart', 'jpg');
      break;
    case MENU_IDS.saveWebp:
      enqueueOne(info.srcUrl, 'smart', 'webp');
      break;
    case MENU_IDS.saveAvif:
      enqueueOne(info.srcUrl, 'smart', 'avif');
      break;
    case MENU_IDS.saveGif:
      enqueueOne(info.srcUrl, 'smart', 'gif');
      break;
    case MENU_IDS.saveSvg:
      enqueueOne(info.srcUrl, 'smart', 'svg');
      break;
    case MENU_IDS.saveBmp:
      enqueueOne(info.srcUrl, 'smart', 'bmp');
      break;
    case MENU_IDS.openOriginal: {
      // Ranked probing is best-effort and never throws (an unscriptable
      // page yields no candidates); the menu's own srcUrl is the
      // fallback, and openOriginalImage handles download-forcing
      // servers, blob:/data: URLs and clear failure messages.
      const ranked = await findRankedSourcesCached(info.srcUrl, pageUrl, tab && typeof tab.id === 'number' ? tab.id : null)
        .catch(() => []);
      // M1: an open-original candidate gets the same private-network
      // guard; a blocked winner falls back to the clicked source.
      const winner = ranked[0] && ranked[0].url;
      const target = (winner && !isPrivateNetworkFetchBlocked(winner, pageUrl))
        ? winner : info.srcUrl;
      await openOriginalImage(target, pageUrl, tab && typeof tab.id === 'number' ? tab.id : null);
      break;
    }
    case MENU_IDS.imageInfo: {
      const src = encodeURIComponent(info.srcUrl || '');
      const tabParam = tab && typeof tab.id === 'number' ? `&tabId=${tab.id}` : '';
      const pageParam = pageUrl ? `&pageUrl=${encodeURIComponent(pageUrl)}` : '';
      chrome.tabs.create({ url: chrome.runtime.getURL(`pages/info.html?src=${src}${tabParam}${pageParam}`) });
      break;
    }
    case MENU_IDS.copyLink: {
      // Copy Image URL: the image URL as plain text ONLY. Never opens a
      // tab, never navigates the page, never copies image data. Kept
      // strictly separate from Copy Image (which copies the bitmap).
      const tabId = tab && typeof tab.id === 'number' ? tab.id : -1;
      // 1-2. Best URL from the actual element (currentSrc first), else the
      // menu's own srcUrl as the validated fallback.
      let raw = null;
      const desc = await readImageDescriptor(tabId, info.srcUrl);
      if (desc) raw = pickBestImageUrl(desc);
      const url = normalizeUrl(raw || '', pageUrl) || normalizeUrl(info.srcUrl, pageUrl);
      if (!url) {
        await showPageToast(tabId, t('sw_copyLinkFailed'), true);
        broadcast({ type: 'NOTICE_TEXT', text: t('sw_copyLinkFailed') });
        break;
      }
      // 3. Clipboard: in-page first (the menu click's user activation makes
      // this the reliable path), offscreen document as backup.
      let copied = await copyLinkTextInPage(tabId, url);
      if (!copied) {
        try {
          const res = await offscreenCall({ type: 'CLIPBOARD_WRITE', text: url });
          copied = !!(res && res.ok);
        } catch (err) {
          console.debug('[imgfetch] copy-link failed:', err);
          copied = false;
        }
      }
      if (copied) {
        await showPageToast(tabId, t('notice_copiedLink'), false);
        broadcast({ type: 'NOTICE', code: 'copied' });
      } else {
        await showPageToast(tabId, t('sw_copyLinkFailed'), true);
        broadcast({ type: 'NOTICE_TEXT', text: t('sw_copyLinkFailed') });
      }
      break;
    }
    case MENU_IDS.copyImage: {
      const url = normalizeUrl(info.srcUrl, pageUrl);
      if (!url) {
        broadcast({ type: 'NOTICE', code: 'bad-url' });
        break;
      }
      try {
        checkPublicFetch(url, pageUrl); // M7
      } catch (err) {
        broadcast({ type: 'NOTICE_TEXT', text: err.message });
        break;
      }
      // Fallback chain: (1) offscreen copy, (2) in-page copy, the page
      // owns blob: URLs and sends its own cookies only for same-origin
      // images, fixing hotlink-protected and page-blob images, (3) copy
      // the link as text so the clipboard never ends up empty.
      try {
        const res = await offscreenCall({ type: 'CLIPBOARD_IMAGE', srcUrl: url, pageUrl });
        if (!res || !res.ok) throw new Error('copy-failed');
        broadcast({ type: 'NOTICE', code: 'copied' });
      } catch {
        let done = false;
        try {
          done = await copyImageInPage(tab && tab.id, url);
        } catch {
          done = false;
        }
        if (done) {
          broadcast({ type: 'NOTICE', code: 'copied' });
          break;
        }
        try {
          const res = await offscreenCall({ type: 'CLIPBOARD_WRITE', text: url });
          if (res && res.ok) {
            broadcast({
              type: 'NOTICE_TEXT',
              text: t('sw_linkCopiedInstead'),
            });
          } else {
            broadcast({ type: 'NOTICE', code: 'copy-failed' });
          }
        } catch {
          broadcast({ type: 'NOTICE', code: 'copy-failed' });
        }
      }
      break;
    }
    case MENU_IDS.lensSearch: {
      const url = normalizeUrl(info.srcUrl, pageUrl);
      if (!url) {
        broadcast({ type: 'NOTICE', code: 'bad-url' });
        break;
      }
      // J1 safety guard: never send page-local or private-network URLs to Google.
      const blocked = lensUrlBlocked(url, pageUrl);
      if (blocked) {
        broadcast({ type: 'NOTICE', code: blocked });
        break;
      }
      // Direct Lens search: uploadbyurl redirects straight into results.
      openLensWithUrl(url).catch(() => {
        broadcast({ type: 'NOTICE', code: 'lens-failed' });
      });
      break;
    }
    case MENU_IDS.openSettings:
    case MENU_IDS.pageSettings:
      chrome.runtime.openOptionsPage();
      break;
    case MENU_IDS.scanPage:
    case MENU_IDS.pageScan:
      if (tab && typeof tab.id === 'number') {
        scanPage(tab.id).catch((err) => notifyScanIssue(String(err.message || err).slice(0, 200)));
        // Best-effort: openPopup needs a user gesture and can be denied; the
        // requested action itself already ran or surfaced its own notice.
        openPopupBestEffort();
      }
      break;
    case MENU_IDS.shotVisible:
    case MENU_IDS.pageShotVisible:
      captureVisible().catch(shotError);
      break;
    case MENU_IDS.shotArea:
    case MENU_IDS.pageShotArea:
      captureArea().catch(shotError);
      break;
    case MENU_IDS.shotFull:
    case MENU_IDS.pageShotFull:
      captureFullPage().catch(shotError);
      break;
    case MENU_IDS.shotElement:
    case MENU_IDS.pageShotElement:
      captureElement().catch(shotError);
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Message router                                                      */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Offscreen document messages are handled by the offscreen page itself;
  // never route or answer them here (answering 'invalid-message' could win
  // a response race against the offscreen's real handler).
  if (msg && msg.target === 'offscreen') return false;
  if (!isValidMessage(msg)) {
    sendResponse({ ok: false, error: 'invalid-message' });
    return false;
  }
  // M6: only accept messages from our own extension, and only the message
  // types each sender kind is allowed to send. Fail closed.
  if (!sender || sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: 'foreign-sender' });
    return false;
  }
  const kind = senderKind(sender, chrome.runtime.id); // M4: verify identity
  const allowed = SENDER_RULES[msg.type];
  if (!allowed || !allowed.includes(kind)) {
    sendResponse({ ok: false, error: 'forbidden' });
    return false;
  }
  (async () => {
    try {
      const result = await routeMessage(msg, kind, sender);
      sendResponse({ ok: true, ...result });
    } catch (err) {
      sendResponse({ ok: false, error: String((err && err.message) || err).slice(0, 300) });
    }
  })();
  return true; // async response
});

async function routeMessage(msg, kind, sender) {
  // B: never surface a raw message key; wait for the locale first.
  await i18nReady;
  const settings = await getSettings();
  switch (msg.type) {
    case 'GET_SETTINGS':
      return { settings };

    case 'SAVE_SETTINGS': {
      if (kind !== 'extension') throw new Error('forbidden');
      const next = await saveSettings(msg.settings || {});
      return { settings: next };
    }

    case 'RESET_SETTINGS': {
      if (kind !== 'extension') throw new Error('forbidden');
      const next = await saveSettings({ ...DEFAULT_SETTINGS });
      return { settings: next };
    }

    case 'SCAN_PAGE': {
      const tab = await activeTab();
      if (!tab || !Number.isInteger(tab.id)) throw new Error(friendlyError('no-tab'));
      // H8: paused sites block scanning too. scanPage() itself decides
      // scriptability by trying to inject, so restricted pages get the
      // clear off-limits message and file:// pages scan when allowed.
      if (/^https?:\/\//i.test(tab.url || '')) assertSiteAllowed(settings, tab.url);
      // Shared inflight lock: racing the global shortcut never double-scans.
      const scan = await requestScan(tab.id);
      return { scan };
    }

    case 'GET_SCAN_STATE': {
      const tab = await activeTab();
      const scanState = await getScanState();
      return {
        state: scanState,
        forCurrentTab: !!(tab && scanState.tabId === tab.id),
      };
    }

    case 'GET_LAST_SCAN': {
      const stored = await chrome.storage.session.get(LAST_SCAN_KEY);
      const tab = await activeTab();
      const last = stored[LAST_SCAN_KEY];
      const fresh = last && tab && last.tabId === tab.id && last.url === tab.url
        && Date.now() - last.at < 5 * 60 * 1000;
      return { scan: fresh ? last : null };
    }

    case 'SUGGEST_FILENAME': {
      const srcUrl = normalizeUrl(msg.srcUrl, msg.pageUrl);
      const ext = msg.format && msg.format !== 'as-is'
        ? normalizeExportFormat(msg.format)
        : (getExtensionFromUrl(srcUrl) || 'png');
      const name = buildFilename(settings.filenameMode, {
        site: getHostLabel(msg.pageUrl || srcUrl),
        name: filenameHintFromUrl(srcUrl) || 'image',
        ext,
        date: new Date(),
        num: await peekFileNumber(),
        width: 0,
        height: 0,
        custom: settings.customTemplate,
      });
      return { name };
    }

    case 'DOWNLOAD_IMAGE': {
      // H6: prefer the originating context's page/tab (rename and info
      // pages are extension tabs, activeTab() would point at them).
      const explicitTabId = Number.parseInt(msg.tabId, 10);
      const tab = Number.isInteger(explicitTabId) && explicitTabId >= 0
        ? await chrome.tabs.get(explicitTabId).catch(() => null)
        : await activeTab();
      const pageUrl = typeof msg.pageUrl === 'string' && msg.pageUrl
        ? msg.pageUrl
        : (tab && tab.url) || '';
      prepareQueue(settings);
      queue.enqueue([{
        id: msg.id || `d-${Date.now()}-${cryptoIdSuffix()}`,
        label: filenameHintFromUrl(msg.srcUrl) || 'image',
        payload: singleItemPayload(msg, {
          mode: resolveDownloadMode(settings, pageUrl, msg.mode), // H8
          pageUrl,
          pageTitle: (tab && tab.title) || '',
          tabId: tab && typeof tab.id === 'number' ? tab.id : null,
        }),
      }]);
      return { queued: true };
    }

    case 'DOWNLOAD_ZIP': {
      const tab = await activeTab();
      const pageUrl = (tab && tab.url) || '';
      assertSiteAllowed(settings, pageUrl); // H8
      // Phase 6 (F-P6-9): non-object entries (null, a string, a number)
      // used to flow into the queue payload; drop them here instead of
      // letting a downstream handler throw on them mid-batch.
      const files = Array.isArray(msg.files)
        ? msg.files.filter((f) => f && typeof f === 'object').slice(0, 200) : [];
      if (!files.length) return { queued: 0 };
      prepareQueue(settings);
      queue.enqueue([{
        id: msg.id || `z-${Date.now()}-${cryptoIdSuffix()}`,
        label: `ZIP (${files.length} images, as shown)`,
        payload: {
          kind: 'zip',
          files,
          pageUrl,
          tabId: tab && typeof tab.id === 'number' ? tab.id : null,
        },
      }]);
      broadcast({ type: 'NOTICE', code: 'queued' });
      return { queued: 1 };
    }

    case 'DOWNLOAD_STRIPPED': {
      // L9: re-encoded copy with all metadata (EXIF/GPS) removed.
      const srcUrl = String(msg.url || '');
      if (!/^https?:\/\//i.test(srcUrl) && !srcUrl.startsWith('data:image/')) {
        throw new Error(friendlyError('bad-url'));
      }
      checkPublicFetch(srcUrl, msg.pageUrl); // M7/B2: same gate as downloads
      const stripped = await offscreenCall({ type: 'STRIP_METADATA', srcUrl, pageUrl: msg.pageUrl });
      if (!stripped || !stripped.ok || !stripped.dataUrl) {
        throw new Error(friendlyError('convert-failed'));
      }
      const ext = String(stripped.format || 'png').toLowerCase();
      const stem = sanitizeSegment(filenameHintFromUrl(srcUrl)).replace(/\.[a-z0-9]{2,4}$/i, '') || 'image';
      const filename = `${stem}-clean.${ext}`;
      const folder = resolveFolder(settings, msg.pageUrl || '', srcUrl, ext);
      const path = joinDownloadPath(folder, filename);
      const downloadId = await saveToDownloads({ url: stripped.dataUrl, path, saveAs: settings.saveAsDialog });
      if (downloadId == null) throw new Error(friendlyError('download-failed'));
      const strippedThumb = await makeHistoryThumb(stripped.dataUrl).catch(() => null);
      const strippedEntry = {
        filename: path.split('/').pop(),
        url: srcUrl,
        site: sanitizeSegment(getHostLabel(msg.pageUrl || srcUrl)),
        pageHost: safePageHost(msg.pageUrl),
        width: stripped.width || 0,
        height: stripped.height || 0,
        bytes: await downloadFileSize(downloadId),
        format: ext,
        dlId: downloadId,
        ...(strippedThumb ? { thumb: strippedThumb } : {}),
      };
      const strippedId = await recordHistory(strippedEntry);
      if (strippedId && !strippedThumb && /^https?:\/\//i.test(srcUrl)) {
        thumbFetchQueue.enqueue(
          () => fetchAndStoreThumb({ ...strippedEntry, id: strippedId }),
        ).catch(() => {});
      }
      return { ok: true };
    }

    case 'DOWNLOAD_MANY': {
      const tab = await activeTab();
      const pageUrl = (tab && tab.url) || '';
      // Phase 6 (F-P6-9): see DOWNLOAD_ZIP above; one null item used
      // to throw inside bulkItemPayload and fail the whole batch.
      const list = Array.isArray(msg.items)
        ? msg.items.filter((it) => it && typeof it === 'object').slice(0, 500) : [];
      prepareQueue(settings);
      queue.enqueue(list.map((it, i) => ({
        id: it.id || `b-${Date.now()}-${i}`,
        label: filenameHintFromUrl(it.srcUrl) || `image-${i + 1}`,
        payload: bulkItemPayload(it, {
          mode: resolveDownloadMode(settings, pageUrl, it.mode), // H8
          format: it.format,
          pageUrl,
          pageTitle: (tab && tab.title) || '',
          tabId: tab && typeof tab.id === 'number' ? tab.id : null,
        }),
      })));
      return { queued: list.length };
    }

    case 'GET_QUEUE':
      return { snapshot: queue.snapshot() };
    case 'RETRY_QUEUE':
      return { snapshot: queue.retryFailed() };
    case 'CANCEL_QUEUE': {
      // L10: cancel honestly, active chrome.downloads are cancelled too,
      // not just pending queue items.
      const snap = queue.snapshot();
      const activeIds = (snap.items || [])
        .filter((it) => it.state === 'active' && it.chromeDownloadId != null)
        .map((it) => it.chromeDownloadId);
      // Best-effort per download: an id may already be finished/gone; the
      // queue item is marked cancelled regardless.
      await Promise.all(activeIds.map((id) => chrome.downloads.cancel(id).catch(() => {})));
      return { snapshot: queue.cancel() };
    }
    case 'CLEAR_QUEUE':
      return { snapshot: queue.clearFinished() };

    case 'GET_HISTORY': {
      // H6: sanitise on read as well as write. Storage can hold records
      // written by older versions or tampered with, so a hostile record
      // must never reach the popup or options page unsanitised.
      // Retention is enforced on read too (30 days by default), so
      // records and thumbnails age out even when nothing new is
      // downloaded; thumbnails are merged in from IndexedDB, and any
      // inline thumbnail an older build left in the list is migrated
      // there in the background.
      const stored = await chrome.storage.local.get(HISTORY_KEY);
      const raw = stored[HISTORY_KEY] || [];
      let records = raw
        .map((r) => sanitizeHistoryRecord(r))
        .filter((r) => r !== null)
        .slice(0, MAX_RECORDS);
      const pruned = pruneRecords(records, settings.historyRetentionDays);
      if (pruned.length !== records.length || pruned.length !== raw.length
        || records.some((r) => r.thumb)) {
        records = pruned;
        // Persist in the background, re-reading inside the write queue
        // so a download that lands meanwhile is never overwritten by
        // this snapshot.
        historyWriteQueue.enqueue(async () => {
          const now = await chrome.storage.local.get(HISTORY_KEY);
          const kept = pruneRecords(
            (now[HISTORY_KEY] || [])
              .map((r) => sanitizeHistoryRecord(r))
              .filter((r) => r !== null)
              .slice(0, MAX_RECORDS),
            settings.historyRetentionDays,
          );
          await migrateInlineThumbs(kept);
          await chrome.storage.local.set({ [HISTORY_KEY]: kept.slice(0, MAX_RECORDS) });
          await pruneThumbStore(kept, settings.historyRetentionDays);
        }).catch(() => {});
      }
      const thumbMap = await loadThumbMap();
      for (const r of records) {
        if (!r.thumb && thumbMap.has(r.id)) r.thumb = thumbMap.get(r.id);
      }
      return { records };
    }
    case 'CLEAR_HISTORY': {
      if (kind !== 'extension') throw new Error('forbidden');
      await historyWriteQueue.enqueue(async () => {
        await chrome.storage.local.set({ [HISTORY_KEY]: [] });
        await idb.clear(THUMB_STORE).catch(() => {});
      });
      return { cleared: true };
    }

    case 'BACKFILL_HISTORY_THUMBS': {
      // B1: when a history view opens, thumbnail the records that have
      // a source URL and no thumbnail yet, at most 12, one at a time,
      // in the background. Never-tried records go first and failed
      // records back off (selectBackfillTargets), so permanently
      // failing URLs cannot starve older records. Returns { started }
      // at once; each finished thumbnail is broadcast as HISTORY_THUMB
      // so the open view can update the row in place. No request is
      // made while the setting is off.
      if (settings.historyShowThumbnails === false) return { started: 0 };
      const stored = await chrome.storage.local.get(HISTORY_KEY);
      const records = (stored[HISTORY_KEY] || [])
        .map((r) => sanitizeHistoryRecord(r))
        .filter((r) => r !== null);
      const thumbMap = await loadThumbMap();
      for (const r of records) {
        if (!r.thumb && thumbMap.has(r.id)) r.thumb = thumbMap.get(r.id);
      }
      const targets = selectBackfillTargets(
        pruneRecords(records, settings.historyRetentionDays),
      );
      for (const target of targets) {
        thumbFetchQueue.enqueue(() => fetchAndStoreThumb(target)).catch(() => {});
      }
      return { started: targets.length };
    }

    // B2 note: there is deliberately no OPEN_DOWNLOAD case. downloads.open
    // needs the click's user gesture, and the worker round-trip loses it
    // (proven live: the worker call fails with "User gesture required"),
    // so the history row opens the file from the popup/options page
    // itself (shared/history-ui.js openDownloadFile).

    case 'QUEUE_CAPTURE_AFTER_PERMISSION':
      return queuePendingCapture(String(msg.captureType || ''));
    case 'CAPTURE_VISIBLE':
      return captureVisible();
    case 'CAPTURE_AREA':
      return captureArea().catch((err) => { shotError(err); throw err; });
    case 'CAPTURE_ELEMENT':
      return captureElement().catch((err) => { shotError(err); throw err; });
    case 'CAPTURE_FULL':
      return captureFullPage();
    case 'CANCEL_CAPTURE':
      // FIX 4.5: cancel an in-flight full-page capture. Safe: the
      // capture's finally still restores the page and releases the
      // offscreen canvas; completed parts stay as real results.
      fullCaptureCancel = true;
      return { cancelled: true };
    case 'SAVE_CAPTURE':
      if (kind !== 'extension') throw new Error('forbidden');
      return saveCapture(String(msg.id || ''));

    case 'DISCARD_CAPTURE_GROUP':
      if (kind !== 'extension') throw new Error('forbidden');
      return discardCaptureGroup(String(msg.groupId || ''));

    case 'DISCARD_CAPTURE':
      if (kind !== 'extension') throw new Error('forbidden');
      return discardCapture(String(msg.id || ''), String(msg.groupId || ''));

    case 'SAVE_ANNOTATED': {
      if (kind !== 'extension') throw new Error('forbidden');
      const capId = String(msg.id || '');
      const dataUrl = String(msg.dataUrl || '');
      if (!capId || !dataUrl.startsWith('data:image/png')) throw new Error('bad-input');
      if (dataUrl.length > 40_000_000) throw new Error('too-large');
      const cap = await recallCapture(capId);
      if (!cap) throw new Error(friendlyError('capture-failed'));
      // Swap in the annotated image, then save through the normal path.
      // A blob-stored part keeps no stale Blob next to the new dataUrl.
      const { blob: _oldBlob, blobStored: _oldFlag, ...rest } = cap;
      await rememberCapture(capId, { ...rest, dataUrl });
      return saveCapture(capId);
    }

    case 'GET_CAPTURE_PROGRESS':
      // Round 5: a popup that opens mid-capture asks for the last
      // progress so it can show the live status row at once.
      return { progress: lastCaptureProgress };
    case 'GET_CAPTURE': {
      const cap = await recallCapture(String(msg.id || ''));
      if (!cap) throw new Error(friendlyError('capture-failed'));
      // FIX 4.2: parts of a split capture carry their "Part i of N"
      // numbering for the result/annotate flow. Round 4: pages read
      // blob records straight from IndexedDB (shared/capture-io.js);
      // this message fallback converts the Blob so legacy callers
      // still receive a usable dataUrl.
      let dataUrl = cap.dataUrl || null;
      if (!dataUrl && cap.blob) dataUrl = await blobToDataUrl(cap.blob);
      return {
        dataUrl,
        width: cap.width,
        height: cap.height,
        partIndex: cap.partIndex || 0,
        partTotal: cap.partTotal || 0,
        groupId: cap.groupId || '',
      };
    }

    case 'GET_IMAGE_INFO': {
      // The info page itself becomes the active tab when it loads, so use
      // the source tab id passed in the page URL, and ONLY that tab:
      // reading a different page's DOM for this image is never right.
      // When that tab is gone or cannot be scripted (restricted page,
      // PDF viewer, web store), the details are synthesized from the
      // image URL alone instead of failing with a scripting error; the
      // preview and every action on the info page still work (1.4.0).
      const srcUrl = normalizeUrl(String(msg.srcUrl || ''), String(msg.pageUrl || ''));
      if (!srcUrl) throw new Error(friendlyError('bad-url'));
      let tab = null;
      const requested = Number(msg.tabId);
      if (Number.isInteger(requested) && requested >= 0) {
        tab = await chrome.tabs.get(requested).catch(() => null);
      }
      let info = null;
      if (isScannableTab(tab)) {
        info = await runInPage(tab.id, (src) => {
          const api = window.__imgfetch;
          if (!api || typeof api.getImageInfo !== 'function') return null;
          return api.getImageInfo(src);
        }, [srcUrl]).catch(() => null);
      }
      if (!info) {
        info = {
          url: srcUrl,
          width: 0,
          height: 0,
          renderedWidth: 0,
          renderedHeight: 0,
          format: getExtensionFromUrl(srcUrl),
          alt: '',
          title: '',
          filename: filenameHintFromUrl(srcUrl) || 'image',
        };
      }
      return { info: { ...info, pageUrl: String(msg.pageUrl || '') } };
    }

    case 'RESOLVE_BLOB': {
      // Popup thumbnails / previews for page blob: URLs: fetch in-page and
      // return a data URL the popup can render. mode 'full' returns the
      // original bytes; anything else returns a light JPEG preview.
      const tabId = Number(msg.tabId);
      if (!Number.isInteger(tabId)) throw new Error(friendlyError('bad-url'));
      const full = String(msg.mode || '') === 'full';
      const dataUrl = await resolveBlobUrl(tabId, String(msg.url || ''), { thumb: !full });
      if (!dataUrl) throw new Error(friendlyError('blocked'));
      return { dataUrl };
    }

    case 'OPEN_ORIGINAL': {
      const tabId = Number.parseInt(msg.tabId, 10);
      const opened = await openOriginalImage(
        String(msg.srcUrl || ''),
        String(msg.pageUrl || ''),
        Number.isInteger(tabId) && tabId >= 0 ? tabId : null,
        { notify: false },
      );
      if (!opened) throw new Error(t('info_cannotOpenTab'));
      return { opened: true };
    }

    case 'OPEN_OPTIONS':
      chrome.runtime.openOptionsPage();
      return {};

    case 'SHOW_DOWNLOAD': {
      // B6: reveal a finished download in the file manager. A missing
      // download is a real failure now, so the row can say so instead
      // of silently doing nothing (browser.downloads.show on Firefox).
      const downloadId = Number(msg.downloadId);
      if (!Number.isInteger(downloadId) || downloadId < 0) {
        throw new Error(friendlyError('bad-url'));
      }
      let found = null;
      try {
        found = await chrome.downloads.search({ id: downloadId });
      } catch {
        found = null;
      }
      if (!found || !found.length || found[0].exists === false) {
        throw new Error(friendlyError('show-failed'));
      }
      try {
        await chrome.downloads.show(downloadId);
      } catch {
        throw new Error(friendlyError('show-failed'));
      }
      return {};
    }

    case 'GET_FORMAT_SUPPORT':
      return { avif: await supportsAvif() };

    case 'SCAN_PROGRESS':
      // Progress is consumed directly by the popup's own message listener.
      return {};

    default:
      throw new Error('unknown-message');
  }
}

let avifSupport = null;
async function supportsAvif() {
  if (avifSupport !== null) return avifSupport;
  // J3: cache only a definite answer. A failed probe (offscreen not ready,
  // transient error) is inconclusive, do not cache it as false for the
  // whole session; retry on the next call.
  try {
    const res = await offscreenCall({ type: 'SUPPORTS_AVIF' });
    if (res && typeof res.ok === 'boolean') avifSupport = res.ok;
  } catch {
    /* inconclusive, leave uncached so the next call retries */
  }
  return avifSupport === true;
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

/**
 * The global Scan shortcut is a real command, not a popup opener:
 * validate the active tab -> start the scan -> open the popup on top of
 * the live SCANNING state. The scan is NOT awaited here: the popup opens
 * immediately and flips to RESULTS by itself. Restricted pages
 * (chrome://, edge://, web store, PDFs) and paused sites get a useful
 * error instead of silence or a crash.
 */
async function handleScanCommand() {
  await i18nReady; // t() below must never return a raw message key
  const tab = await activeTab();
  if (!tab || !Number.isInteger(tab.id)) {
    notifyScanIssue(t('sw_scanOffLimits'));
    return;
  }
  try {
    // H8: paused sites block the shortcut too (http/https only; other
    // pages are decided by the injection attempt inside scanPage, so
    // new tab / chrome:// / web store / PDF get the off-limits message
    // from there and file:// scans when the user allowed file access).
    if (/^https?:\/\//i.test(tab.url || '')) assertSiteAllowed(await getSettings(), tab.url);
  } catch {
    notifyScanIssue(t('notice_disabledSiteSeePrefs'));
    return;
  }
  requestScan(tab.id).catch((err) => {
    notifyScanIssue(String((err && err.message) || err).slice(0, 200));
  });
  // Best-effort: openPopup needs a user gesture and can be denied; the
  // requested action itself already ran or surfaced its own notice.
  openPopupBestEffort();
}

/** Surface scan-command problems even when the popup is closed. */
function notifyScanIssue(message) {
  broadcast({ type: 'NOTICE_TEXT', text: message });
  chrome.notifications
    .create({ type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-48.png'), title: 'ImgFetch', message })
    .catch(() => {});
}

/**
 * Select Element (Alt+Shift+E): pick any element on the page and show its
 * image details. Image → Image Details page; image container → its largest
 * image; anything else → a graceful "no image" note. Never reads form
 * values or page content, only image attributes.
 */
async function handleSelectElement() {
  await i18nReady;
  const tab = await activeTab();
  if (!tab || !Number.isInteger(tab.id)) {
    notifyScanIssue(t('sw_pickOffLimits'));
    return;
  }
  try {
    if (/^https?:\/\//i.test(tab.url || '')) assertSiteAllowed(await getSettings(), tab.url); // H8
  } catch {
    notifyScanIssue(t('notice_disabledSiteSeePrefs'));
    return;
  }
  const pageUrl = tab.url || '';
  let picked = null;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content/overlay.js'],
    });
    const hints = await overlayHints();
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: (hints) => window.__imgfetch.pickElement(hints),
      args: [hints],
    });
    picked = (res && res.result) || null;
  } catch (err) {
    // Cannot script this page (new tab, chrome://, web store, PDF):
    // say so clearly instead of silently doing nothing (1.4.0).
    console.debug('[imgfetch] select-element failed:', err);
    notifyScanIssue(t('sw_pickOffLimits'));
    return;
  }
  if (!picked) return; // Esc / cancelled, silent, like the area selector
  let url = null;
  if (picked.descriptor) {
    url = normalizeUrl(pickBestImageUrl(picked.descriptor) || '', pageUrl);
  } else if (picked.backgroundUrl) {
    url = normalizeUrl(picked.backgroundUrl, pageUrl);
  }
  if (!url) {
    await showPageToast(tab.id, t('sw_noImageInElement'), true);
    return;
  }
  const src = encodeURIComponent(url);
  chrome.tabs.create({
    url: chrome.runtime.getURL(
      `pages/info.html?src=${src}&tabId=${tab.id}&pageUrl=${encodeURIComponent(pageUrl)}`,
    ),
  }).catch((err) => console.debug('[imgfetch] select-element: could not open info tab:', err));
}

chrome.commands.onCommand.addListener(async (command) => {
  try {
    if (command === 'imgfetch-scan-page' || command === 'imgfetch-scan-page-alt') {
      await handleScanCommand();
    } else if (command === 'imgfetch-select-element') {
      await handleSelectElement();
    } else if (command === 'imgfetch-capture-area') {
      await captureArea();
    } else if (command === 'imgfetch-capture-element') {
      await captureElement();
    }
  } catch (err) {
    // Broadcast alone is invisible when the popup is closed (the usual
    // case for a keyboard shortcut): shotError also raises a system
    // notification with the same clear message.
    shotError(err);
  }
});

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

chrome.runtime.onInstalled.addListener(async (details) => {
  await getSettings(); // writes defaults on first run
  buildMenus();
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/welcome.html') });
  }
});

chrome.runtime.onStartup.addListener(() => {
  buildMenus();
});

// H5: every worker start (install, browser start, or restart after being
// killed idle) reconciles the persisted queue with real download state.
restoreQueueState().catch(() => {
  /* never break worker startup */
});

// B: friendly codes used with NOTICE broadcasts, resolved through the
// loaded locale. t() is sync; the worker may still be loading the
// locale when the first NOTICE arrives, so resolve after i18nReady.
function noticeTextFor(code) {
  if (code === 'queued') return t('notice_queued');
  if (code === 'copied') return t('notice_copiedLink');
  if (code === 'disabled-site') return t('notice_disabledSiteSeePrefs');
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  // L4: only an extension sender may trigger the rebroadcast; a
  // content script shares sender.id and could otherwise spoof toasts.
  if (msg && msg.type === 'NOTICE' && msg.code
    && isTrustedBroadcastSender(sender, chrome.runtime.id, msg.type)) {
    // Re-broadcast resolved text for surfaces that want plain strings.
    i18nReady.then(() => {
      const text = noticeTextFor(msg.code);
      if (text) broadcast({ type: 'NOTICE_TEXT', text });
    });
  }
  return false;
});
