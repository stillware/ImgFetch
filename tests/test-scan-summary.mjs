/*
 * ImgFetch - smart image downloader
 * Copyright (C) 2026 ImgFetch Developer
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
 * ImgFetch scan summary tests, runs with plain Node, no dependencies:
 *   node tests/test-scan-summary.mjs
 *
 * Exercises summarizeScan() from core/scan-state.js, the pure function
 * behind the popup results cards. The cards count only images the user
 * could ever see or save, so found = ready + small or duplicate, and
 * interface assets hidden by relevance scoring are reported separately
 * and counted in no card.
 */
import { strict as assert } from 'node:assert';
import { summarizeScan } from '../core/scan-state.js';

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

/** A fake kept image; only the array length matters to summarizeScan. */
function fakeImage() { return { id: 'x', url: 'https://example.com/a.jpg' }; }

function assertInvariant(s) {
  assert.equal(s.found, s.ready + s.smallOrDuplicate, 'found = ready + small or duplicate');
  assert.ok(s.found >= 0 && s.ready >= 0 && s.smallOrDuplicate >= 0 && s.interfaceAssets >= 0, 'no negative counts');
}

await test('normal scan adds up', () => {
  const s = summarizeScan({
    images: [fakeImage(), fakeImage(), fakeImage()],
    deduped: 2,
    droppedBySize: 1,
    droppedByRelevance: 4,
  });
  assert.equal(s.found, 6);
  assert.equal(s.ready, 3);
  assert.equal(s.smallOrDuplicate, 3);
  assert.equal(s.interfaceAssets, 4);
  assertInvariant(s);
});

await test('GitHub case: 1 kept, 19 small or duplicate, 39 interface assets', () => {
  const s = summarizeScan({
    images: [fakeImage()],
    deduped: 5,
    droppedBySize: 14,
    droppedByRelevance: 39,
  });
  assert.equal(s.found, 20);
  assert.equal(s.ready, 1);
  assert.equal(s.smallOrDuplicate, 19);
  assert.equal(s.interfaceAssets, 39);
  assertInvariant(s);
});

await test('no images at all', () => {
  const s = summarizeScan({
    images: [],
    deduped: 0,
    droppedBySize: 0,
    droppedByRelevance: 0,
  });
  assert.deepEqual(s, { found: 0, ready: 0, smallOrDuplicate: 0, interfaceAssets: 0 });
});

await test('missing fields default to zero', () => {
  assert.deepEqual(summarizeScan({}), { found: 0, ready: 0, smallOrDuplicate: 0, interfaceAssets: 0 });
  const s = summarizeScan({ images: [fakeImage(), fakeImage()] });
  assert.deepEqual(s, { found: 2, ready: 2, smallOrDuplicate: 0, interfaceAssets: 0 });
});

await test('null and undefined scans default to zero', () => {
  const zero = { found: 0, ready: 0, smallOrDuplicate: 0, interfaceAssets: 0 };
  assert.deepEqual(summarizeScan(null), zero);
  assert.deepEqual(summarizeScan(undefined), zero);
});

await test('non-numeric fields are ignored, numeric strings count', () => {
  const s = summarizeScan({
    images: [fakeImage(), fakeImage()],
    deduped: 'abc',
    droppedBySize: null,
    droppedByRelevance: {},
  });
  assert.deepEqual(s, { found: 2, ready: 2, smallOrDuplicate: 0, interfaceAssets: 0 });
  const t = summarizeScan({ images: [], deduped: '3', droppedBySize: '4', droppedByRelevance: '7' });
  assert.deepEqual(t, { found: 7, ready: 0, smallOrDuplicate: 7, interfaceAssets: 7 });
});

await test('negative counts are ignored', () => {
  const s = summarizeScan({
    images: [fakeImage()],
    deduped: -5,
    droppedBySize: -2,
    droppedByRelevance: -9,
  });
  assert.deepEqual(s, { found: 1, ready: 1, smallOrDuplicate: 0, interfaceAssets: 0 });
});

await test('very large numbers keep the invariant', () => {
  const s = summarizeScan({
    images: [fakeImage(), fakeImage(), fakeImage(), fakeImage(), fakeImage(), fakeImage(), fakeImage()],
    deduped: 4_000_000_000_000,
    droppedBySize: 5_000_000_000_000,
    droppedByRelevance: 1_000_000_000_000,
  });
  assert.equal(s.found, 9_000_000_000_007);
  assert.equal(s.ready, 7);
  assert.equal(s.smallOrDuplicate, 9_000_000_000_000);
  assert.equal(s.interfaceAssets, 1_000_000_000_000);
  assertInvariant(s);
});

await test('interface assets alone never count as found', () => {
  const s = summarizeScan({
    images: [],
    deduped: 0,
    droppedBySize: 0,
    droppedByRelevance: 59,
  });
  assert.deepEqual(s, { found: 0, ready: 0, smallOrDuplicate: 0, interfaceAssets: 59 });
});

await test('invariant holds across a table of scans', () => {
  const cases = [
    { images: [], deduped: 0, droppedBySize: 0, droppedByRelevance: 0 },
    { images: [fakeImage()], deduped: 0, droppedBySize: 0, droppedByRelevance: 1 },
    { images: [fakeImage(), fakeImage()], deduped: 10, droppedBySize: 3, droppedByRelevance: 100 },
    { images: [fakeImage()], deduped: 1000, droppedBySize: 999, droppedByRelevance: 5000 },
    { images: [], deduped: 7, droppedBySize: 8, droppedByRelevance: 9 },
  ];
  for (const c of cases) assertInvariant(summarizeScan(c));
});

await test('images field that is not an array counts as zero kept', () => {
  const s = summarizeScan({ images: 'not-an-array', deduped: 2, droppedBySize: 1, droppedByRelevance: 3 });
  assert.deepEqual(s, { found: 3, ready: 0, smallOrDuplicate: 3, interfaceAssets: 3 });
});

await test('fractional counts are floored to whole images', () => {
  const s = summarizeScan({ images: [], deduped: 2.9, droppedBySize: 1.5, droppedByRelevance: 0.5 });
  assert.deepEqual(s, { found: 3, ready: 0, smallOrDuplicate: 3, interfaceAssets: 0 });
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  console.log('Failures:');
  for (const f of failures) console.log(' -', f);
  process.exit(1);
}
