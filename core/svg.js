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
 * ImgFetch, core/svg.js
 * Allowlist SVG sanitizer (B4, ROUND 2). A saved .svg opened in a browser
 * can run embedded scripts, the old denylist (strip <script>, on*,
 * javascript:) had working bypasses (tab/newline inside the scheme,
 * <set>/<animate> retargeting href, <foreignObject>, @import …).
 *
 * This module keeps only known-safe elements and attributes, normalizes
 * URL values before checking their scheme (browsers ignore tab/LF/CR
 * inside URLs), and neutralizes dangerous CSS. Pure policy over a parsed
 * document, unit-testable with a stub DOM, used by offscreen.js with the
 * real DOMParser. No dependencies.
 */
import { isPrivateNetworkUrl } from './urls.js';

/** Elements that can never carry script: kept (attributes still filtered). */
const ALLOWED_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'desc', 'title', 'metadata',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'textpath',
  'use', 'image', 'symbol', 'a', 'switch', 'view',
  'lineargradient', 'radialgradient', 'stop',
  'clippath', 'mask', 'pattern',
  'filter',
  'feblend', 'fecolormatrix', 'fecomponenttransfer', 'fecomposite',
  'feconvolvematrix', 'fediffuselighting', 'fedisplacementmap',
  'fedistantlight', 'fedropshadow', 'feflood', 'fefunca', 'fefuncb',
  'fefuncg', 'fefuncr', 'fegaussianblur', 'feimage', 'femerge',
  'femergenode', 'femorphology', 'feoffset', 'fepointlight',
  'fespecularlighting', 'fespotlight', 'fetile', 'feturbulence',
  'style',
  // SMIL animation: kept only when NOT retargeting href (checked below).
  'animate', 'animatemotion', 'animatetransform', 'set', 'mpath',
]);

/** Animation elements get an extra href-retarget check. */
const ANIMATION_ELEMENTS = new Set(['animate', 'animatemotion', 'animatetransform', 'set']);

/** Attributes holding URLs, value must pass isSafeSvgUrl(). */
const URL_ATTRS = new Set(['href', 'xlink:href', 'src']);

/**
 * Safe attributes (compared lowercased; XML keeps the original spelling).
 * Presentation, geometry, gradients, filters, text, animation timing,
 * nothing that can carry script or event handlers.
 */
const ALLOWED_ATTRS = new Set([
  'id', 'class', 'xmlns', 'xmlns:xlink', 'version', 'lang', 'tabindex',
  'transform', 'transform-origin',
  'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry',
  'x1', 'y1', 'x2', 'y2', 'dx', 'dy', 'offset', 'rotate',
  'd', 'points', 'pathlength',
  'viewbox', 'preserveaspectratio',
  'gradientunits', 'gradienttransform', 'spreadmethod',
  'patternunits', 'patterncontentunits', 'patterntransform',
  'maskunits', 'maskcontentunits', 'mask-type',
  'clippathunits', 'filterunits', 'primitiveunits',
  'marker-start', 'marker-mid', 'marker-end',
  'markerunits', 'markerwidth', 'markerheight', 'orient', 'refx', 'refy',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
  'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity',
  'opacity', 'color', 'color-interpolation', 'color-interpolation-filters',
  'color-rendering', 'shape-rendering', 'text-rendering', 'image-rendering',
  'font-family', 'font-size', 'font-size-adjust', 'font-stretch',
  'font-style', 'font-variant', 'font-weight',
  'text-anchor', 'text-decoration', 'letter-spacing', 'word-spacing',
  'writing-mode', 'direction', 'unicode-bidi',
  'dominant-baseline', 'alignment-baseline', 'baseline-shift',
  'clip-rule', 'clip-path', 'mask', 'filter',
  'display', 'visibility', 'overflow', 'isolation',
  'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity',
  'lighting-color',
  'stddeviation', 'basefrequency', 'numoctaves', 'surfacescale',
  'specularconstant', 'specularexponent', 'kernelmatrix', 'kernelunitlength',
  'limitingconeangle', 'pointsatx', 'pointsaty', 'pointsz',
  'azimuth', 'elevation', 'diffuseconstant', 'scale', 'seed', 'stitchtiles',
  'type', 'tablevalues', 'slope', 'intercept', 'amplitude', 'exponent',
  'mode', 'operator', 'in', 'in2', 'result',
  'method', 'spacing', 'startoffset', 'side', 'textlength', 'lengthadjust',
  'requiredfeatures', 'requiredextensions', 'systemlanguage',
  'attributename', 'attributetype', 'begin', 'dur', 'end',
  'min', 'max', 'restart', 'repeatcount', 'repeatdur',
  'calcmode', 'values', 'keytimes', 'keysplines',
  'from', 'to', 'by', 'additive', 'accumulate', 'keypoints', 'path',
  'origin', 'media',
]);

/**
 * Phase 6 (F-P6-5): intrinsic dimensions of an SVG document, read from
 * the root <svg> element without parsing or rendering it, so callers
 * can enforce the pixel budget BEFORE createImageBitmap decodes the
 * file. SVG has no binary header for imageDimensions to read, so every
 * SVG decode used to run uncapped: a tiny file can declare
 * width="100000" height="100000" and the decoder allocates the full
 * bitmap first. Only the first 8,192 characters are read (the root tag
 * is at the start); width/height in px or unitless win, viewBox is the
 * fallback, and a document with no size at all defaults to the SVG
 * spec default of 300x150. Percentages and other units are not trusted
 * as pixel sizes, viewBox is used instead. Returns null only when the
 * text has no root <svg> tag at all.
 */
export function svgDimensions(text) {
  const s = String(text || '').slice(0, 8192);
  const m = /<svg\b[^>]*>/i.exec(s);
  if (!m) return null;
  const tag = m[0];
  const num = (attr) => {
    // The unit matters: a bare number or px is pixels, but a percentage
    // (or em/pt/...) is not a pixel size and must fall through to the
    // viewBox instead of being read as pixels.
    const am = new RegExp(`${attr}\\s*=\\s*["']?([0-9]+(?:\\.[0-9]+)?)\\s*(px|%|[a-z]+)?["']?`, 'i').exec(tag);
    if (!am) return null;
    if (am[2] && am[2].toLowerCase() !== 'px') return null;
    const n = Number(am[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const w = num('width');
  const h = num('height');
  if (w !== null && h !== null) return { w: Math.floor(w), h: Math.floor(h) };
  const vm = /viewBox\s*=\s*["']?(-?[0-9.]+)[\s,]+(-?[0-9.]+)[\s,]+([0-9.]+)[\s,]+([0-9.]+)["']?/i.exec(tag);
  if (vm) {
    const vw = Number(vm[3]);
    const vh = Number(vm[4]);
    if (Number.isFinite(vw) && Number.isFinite(vh) && vw > 0 && vh > 0) {
      return { w: Math.floor(vw), h: Math.floor(vh) };
    }
  }
  if (w !== null || h !== null) {
    // One side given, the other unknown: assume square on the known
    // side so the budget check still bounds the decode.
    const side = w !== null ? w : h;
    return { w: Math.floor(side), h: Math.floor(side) };
  }
  return { w: 300, h: 150 };
}

/**
 * Remove DOCTYPE declarations (including internal subsets) from SVG text
 * before parsing, and drop references to the entities they defined.
 *
 * Why: an internal subset can define entities (<!ENTITY xxe ...>), and
 * billion-laughs style entity expansion turns a tiny download into a
 * parser hang. Simply deleting the declaration is not enough: the entity
 * references (&b;) would become undefined, which is a fatal XML error,
 * and the download would fall back to the raw unsanitized file. So when a
 * removed declaration defined entities, their references are dropped too
 * (the five predefined XML entities and numeric character references are
 * always kept). DOCTYPE is optional in SVG and internal entities are all
 * but unheard of in legitimate files, so this changes nothing for them.
 * Files without entity definitions are returned untouched.
 */
export function stripSvgDoctype(text) {
  let s = String(text || '');
  let removedEntities = false;
  // Loop: a second DOCTYPE is a parse error in XML anyway, drop them all.
  // Every pass strictly shortens the string, so this always terminates.
  for (;;) {
    const m = /<!doctype/i.exec(s);
    if (!m) break;
    const start = m.index;
    let i = start + m[0].length;
    let depth = 0; // '[' ... ']' internal-subset nesting
    let quote = '';
    let cut = -1;
    for (; i < s.length; i += 1) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === '[') {
        depth += 1;
      } else if (c === ']') {
        if (depth > 0) depth -= 1;
      } else if (c === '>' && depth === 0) {
        cut = i + 1;
        break;
      }
    }
    const decl = cut === -1 ? s.slice(start) : s.slice(start, cut);
    if (/<!entity/i.test(decl)) removedEntities = true;
    // Unterminated: drop the marker and everything after (fail closed).
    s = cut === -1 ? s.slice(0, start) : s.slice(0, start) + s.slice(cut);
  }
  if (removedEntities) {
    // Drop references to the removed entities. Predefined XML entities
    // (amp, lt, gt, quot, apos) and numeric references are always valid,
    // keep them.
    s = s.replace(
      /&(?!(?:amp|lt|gt|quot|apos);|#[0-9]+;|#x[0-9a-fA-F]+;)[a-zA-Z_][a-zA-Z0-9_.-]*;/g,
      '',
    );
  }
  return s;
}

/**
 * Browsers strip ASCII whitespace/control chars inside URLs, so
 * "java\tscript:alert(1)" IS a working javascript: URL. Normalize first,
 * then check the scheme.
 */
function normalizeUrlValue(v) {
  return String(v == null ? '' : v).replace(/[^ -~]+/g, '').trim();
}

/**
 * M3: true for URL values that cannot navigate to script, reach a
 * private network, or smuggle a nested active document:
 * - same-document fragments;
 * - http(s) URLs on public hosts only (no embedded credentials, no
 *   loopback/RFC-1918/link-local/CGNAT/internal names: a saved SVG
 *   opened as a document must not probe the reader's LAN);
 * - data:image URLs for raster subtypes only. data:image/svg+xml is
 *   rejected outright, clean or not: the old sniff only looked for
 *   <script>/javascript:, so an onload handler, a foreignObject, or
 *   an href-retargeting <animate> inside the nested payload passed.
 *   Rejecting the subtype is the fail-closed rule; a nested SVG image
 *   is rare and losing it beats an active-content bypass.
 * On an <a> element (options.element === 'a') only a fragment or a
 * public https: URL survives: a link is navigation, so http:, data:
 * and every other scheme are refused there even when an <image>
 * could use them.
 */
export function isSafeSvgUrl(value, options = {}) {
  const v = normalizeUrlValue(value);
  if (!v) return false;
  if (v[0] === '#') return true;
  const element = String((options && options.element) || '').toLowerCase();
  if (/^https?:\/\//i.test(v)) {
    if (element === 'a' && !/^https:\/\//i.test(v)) return false;
    let u;
    try {
      u = new URL(v);
    } catch {
      return false;
    }
    if (u.username || u.password) return false;
    return !isPrivateNetworkUrl(v);
  }
  if (element === 'a') return false;
  const m = /^data:image\/([a-z0-9.+-]+)[;,]/i.exec(v);
  if (!m) return false;
  const subtype = m[1].toLowerCase();
  if (subtype === 'svg+xml' || subtype === 'svg') return false;
  return ['png', 'jpeg', 'jpg', 'gif', 'webp', 'avif', 'bmp', 'x-icon',
    'vnd.microsoft.icon', 'tiff'].includes(subtype);
}

/** Neutralize dangerous CSS: drop @import, allow url() only to #fragment or data:image. */
function sanitizeCssUrls(css) {
  return String(css).replace(/url\(\s*([^)]*?)\s*\)/gi, (m, inner) => {
    const v = normalizeUrlValue(String(inner).replace(/^['"]|['"]$/g, ''));
    // M3: same rule as href/src, so url(data:image/svg+xml,...) in a
    // style cannot smuggle the nested payload the attribute check bans.
    if (/^#/.test(v) || (/^data:/i.test(v) && isSafeSvgUrl(v))) return m;
    return 'none';
  });
}

function sanitizeStyleText(css) {
  return sanitizeCssUrls(String(css).replace(/@import[^;]*;?/gi, ''));
}

function getAttr(el, name) {
  for (const a of el.attributes || []) {
    if (String(a.name || '').toLowerCase() === name) return a.value;
  }
  return null;
}

/** True when a SMIL animation element retargets href to something dangerous. */
function animationTargetsHref(el) {
  const attrName = String(getAttr(el, 'attributename') || '').toLowerCase();
  if (attrName === 'href' || attrName === 'xlink:href') return true;
  for (const a of ['to', 'from', 'by', 'values']) {
    const v = normalizeUrlValue(getAttr(el, a) || '');
    // M3: an animation value can also retarget a style/url() or carry
    // a nested data: SVG; none of those may ride in through SMIL.
    if (/javascript:|data:image\/svg|url\s*\(/i.test(v)) return true;
    const urlish = /https?:\/\/[^\s;]+/i.exec(v);
    if (urlish && !isSafeSvgUrl(urlish[0])) return true;
  }
  return false;
}

function sanitizeElementAttributes(el, idOnly) {
  const element = String(el.tagName || '').toLowerCase();
  for (const attr of Array.from(el.attributes || [])) {
    const name = String(attr.name || '');
    const lower = name.toLowerCase();
    if (lower.startsWith('on')) {
      el.removeAttribute(name); // event handler
      continue;
    }
    if (URL_ATTRS.has(lower)) {
      if (!isSafeSvgUrl(attr.value, { element })) el.removeAttribute(name);
      continue;
    }
    if (lower === 'style') {
      el.setAttribute(name, sanitizeStyleText(attr.value || ''));
      continue;
    }
    if (idOnly) {
      if (lower !== 'id' && lower !== 'media') el.removeAttribute(name);
      continue;
    }
    if (!ALLOWED_ATTRS.has(lower)) {
      el.removeAttribute(name);
      continue;
    }
    // url(...) can hide in any kept value: fill="url(#g)", filter="url(#f)" …
    if (/url\(/i.test(String(attr.value || ''))) {
      el.setAttribute(name, sanitizeCssUrls(attr.value));
    }
  }
}

/**
 * Apply the allowlist to a parsed SVG document (real DOM or stub).
 * Returns the number of elements removed.
 */
export function sanitizeSvgDocument(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return 0;
  let removed = 0;
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    const tag = String(el.tagName || '').toLowerCase();
    if (tag === 'style') {
      sanitizeElementAttributes(el, true);
      try {
        el.textContent = sanitizeStyleText(el.textContent || '');
      } catch {
        /* stub without textContent setter, attributes already cleaned */
      }
      continue;
    }
    // B4: script, foreignObject, iframe, embed, object and friends are
    // simply not on the allowlist, no denylist to bypass.
    if (!ALLOWED_ELEMENTS.has(tag)) {
      el.remove();
      removed += 1;
      continue;
    }
    if (ANIMATION_ELEMENTS.has(tag) && animationTargetsHref(el)) {
      el.remove();
      removed += 1;
      continue;
    }
    sanitizeElementAttributes(el, false);
  }
  return removed;
}
