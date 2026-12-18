# ImgFetch Performance

Measured capture timings, the budgets that guard them, and the design choices that keep capture and scanning responsive.

Applies to: ImgFetch 1.5.0
Last verified: 2026-12-16

## How the numbers were measured

The numbers below come from `tests/test-e2e/perf-e2e.mjs` and are stored in
`tests/test-e2e/results-perf-chromium-dpr1.json` and
`tests/test-e2e/results-perf-chromium-dpr2.json`.
They were measured with Playwright Chromium under xvfb in the build sandbox,
in headed mode, at device pixel ratio (DPR) 1 and DPR 2.

Area, Element, and large page configurations used 10 runs each.
Visible used 5 runs and the Full page tail used 3 runs.
Values are medians unless a column says otherwise.
The run stored in those files started on 2026-10-22.

Timings on a user machine will differ. These numbers exist to catch
regressions, not to promise a speed on other hardware.

The pipeline steps are: shot (the screenshot), crop (the lossless crop for
Area and Element), store (writing the capture record), open (opening the
result page), and draw (drawing the image in the editor).
Visible and Full page have no crop step, so their crop median is 0 ms.

## Measured medians at DPR 1

| Configuration | Runs | Total median (ms) | Worst (ms) | Shot | Crop | Store | Open | Draw |
|---|---|---|---|---|---|---|---|---|
| Area, realistic | 10 | 836 | 899 | 361 | 233 | 57 | 91 | 71 |
| Element, realistic | 10 | 701 | 765 | 367 | 177 | 15 | 86 | 47 |
| Area, large | 10 | 1468 | 1675 | 673 | 380 | 157 | 106 | 123 |
| Element, large | 10 | 1057 | 1164 | 687 | 220 | 14 | 88 | 31 |
| Visible, realistic | 5 | 753 | 833 | 385 | 0 | 52 | 93 | 216 |
| Full page tail, realistic | 3 | 3085 | 3291 | 2155 | 0 | 311 | 141 | 511 |

Step columns are step medians in milliseconds. Step medians do not have to
add up to the total median, because each median comes from its own column.

## Measured medians at DPR 2

| Configuration | Runs | Total median (ms) | Worst (ms) | Shot | Crop | Store | Open | Draw |
|---|---|---|---|---|---|---|---|---|
| Area, realistic | 10 | 2293 | 2559 | 1212 | 546 | 194 | 128 | 191 |
| Element, realistic | 10 | 1737 | 1849 | 1191 | 331 | 24 | 123 | 47 |
| Area, large | 10 | 4605 | 5920 | 2328 | 1146 | 417 | 227 | 518 |
| Element, large | 10 | 3209 | 3589 | 2266 | 562 | 33 | 166 | 73 |
| Visible, realistic | 5 | 1824 | 1964 | 1191 | 0 | 144 | 105 | 380 |
| Full page tail, realistic | 3 | 9870 | 11486 | 7101 | 0 | 993 | 325 | 1600 |

Step columns are step medians in milliseconds.

## The perf budget suite

`tests/test-perf-budget.mjs` reads the two results files above and checks
every configuration at both DPR values. It has 12 checks in total.
It fails if a median or a worst time exceeds its budget, if the results do
not come from the worker crop path, or if a configuration has too few runs.
See [the tests guide](tests/README.md) for how to run it.

| Configuration | Median budget (ms) | Worst budget (ms) | Crop budget (ms) |
|---|---|---|---|
| Area, realistic | 5000 | 6000 | 1500 |
| Element, realistic | 4000 | 5000 | 1000 |
| Area, large | 11000 | 12000 | 3000 |
| Element, large | 7000 | 8000 | 1500 |
| Visible, realistic | 4000 | 5000 | none |
| Full page tail, realistic | 20000 | 25000 | none |

The crop budget is the key guard. An earlier lossy crop path cost far more
than the lossless worker crop costs now.
If that lossy path returned, the crop step would exceed its budget and the
suite would fail. The Visible and Full page budgets guard paths that were
not reworked, so a regression there also fails the suite.

## Design notes

### Tile gap

Full page capture takes one visible tab shot per tile.
The browser rate limits that call to about 2 shots per second.
The worker waits 520 ms between tile shots (`TILE_GAP_MS`), which keeps a
small margin under the limit and avoids quota errors mid capture.
Stitch work for a finished tile overlaps the wait for the next tile.

### Lazy editor canvas

The annotation editor does not allocate its full resolution annotation
canvas when an image opens. It allocates the canvas lazily, on first
drawing use. Opening a very large screenshot to view it or to use Crop
therefore costs less memory than annotating it.

### Blob parts

A full page that is too tall for one canvas is split into balanced parts.
The limits are a maximum side of 16384 device pixels, a maximum area of
268435456 device pixels per part, and at most 48 parts.
Each finished part is stored as a Blob in IndexedDB, not as a data URL.
A Blob avoids the size and memory cost of a giant base64 string moving
between contexts. See [decision 0004](decisions/0004-full-page-capture-parts-indexeddb.md).

### Other choices

Scanning processes page elements in chunks and yields between chunks, so a
large page does not freeze while it is scanned.
Format conversion and tile stitching run in the offscreen document, which
keeps the popup and the service worker responsive.

The Area and Element crop runs in the service worker instead, in
`core/crop-image.js`. It is lossless and avoids an offscreen round trip.
See [decision 0006](decisions/0006-lossless-crop-in-worker.md).
Download concurrency defaults to 3, so bulk downloads apply back pressure
instead of opening every download at once.

### Package and popup weight (1.4.0 perf pass)

Measured on the 1.4.0 tree before and after the pass (headless Chromium
harness with a mocked extension API, store staging built by
`scripts/package.sh`):

- Store zip: 1,342,468 bytes before, 889,108 after (-33.8%). Installed
  staging tree: 3,965,136 bytes before, 2,558,557 after. The zip no
  longer ships `icons/icon-512.png` (the manifest's largest icon is
  128; the 512 stays in the repo for store-listing uploads) or the
  canonical `shared/assets/hero-g*.svg` art (inlined as symbols in
  `popup.html`, never loaded at runtime). Locale files ship minified
  without translator `description` fields, which Chrome ignores at
  runtime. Shipped icons are losslessly recompressed (pixel-identical).
- Popup home load fetched 577,200 bytes of resources before and
  389,118 after: the History modules (`shared/history-ui.js`,
  `core/history.js` and their transitive helpers) load lazily on first
  History open instead of on every popup open, and English
  `messages.json` is fetched once instead of twice (the resolved
  locale and the English fallback are the same file).
- Results grid with 364 images: first render builds 60 tiles (661 grid
  DOM nodes) instead of 120 tiles (1,321 nodes); the sentinel still
  appends ahead of scrolling and virtualization still bounds the DOM.
  Tile clicks/keys use one delegated listener pair instead of three
  listeners per tile, and thumbnails decode asynchronously.
- The offscreen document closes itself after 30 s idle (no job in
  flight, no stitch/ZIP state held) instead of waiting for the next
  job to reap it. The scanner makes one deep DOM traversal per scan
  instead of seven, skips serializing inline SVG icons and encoding
  tiny canvases that relevance scoring always drops, and throttles
  progress messages to one per 100 ms.

## What is not measured here

Real world scan timing per page type is not in the results files above and
is not claimed here. The manual release pass in
[the manual test checklist](tests/manual-test-checklist.md) covers behavior
on real pages and real hardware.
