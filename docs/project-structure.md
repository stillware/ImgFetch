# ImgFetch Project Structure

An annotated map of every file in the repository, grouped by responsibility, plus the naming conventions.

Applies to: ImgFetch 1.5.1
Last verified: 2026-12-16

## Reading this document

The tree below lists one file or folder per line, in repository order.
Counts in comments on unit test lines are the passing check counts verified for version 1.4.0.
Generated end to end result files under `tests/test-e2e/` follow the `results-*.json` pattern and are named in prose only, after the tree.
The `.github/` folder is listed as a single directory line, and its template files are named in prose after the tree.

## File tree

```
ImgFetch/
├── manifest.json # Manifest V3 definition: permissions, commands, service worker, options page
├── LICENSE # GNU General Public License v3 or later
├── README.md # Project overview, install steps, shortcuts, documentation index
├── CHANGELOG.md # Release history in Keep a Changelog format
├── CONTRIBUTING.md # Development setup, checks, and contribution process
├── CODE_OF_CONDUCT.md # Contributor Covenant 2.1, enforcement through GitHub
├── SECURITY.md # Supported versions and private vulnerability reporting
├── PRIVACY.md # Privacy policy: what data is handled and where it stays
├── TERMS.md # Terms of use
├── TRADEMARK.md # Name and logo policy: the GPL covers the code, not the ImgFetch name
├── README-package.md # Short README placed inside the store and release ZIP as README.md
├── index.html # GitHub Pages landing page for https://stillware.github.io/ImgFetch/, not part of the extension
├── 404.html # GitHub Pages not-found page, same theme script as the landing page
├── robots.txt # Search engine rules for the landing page, points at sitemap.xml
├── sitemap.xml # Sitemap for the landing page
├── .nojekyll # Tells GitHub Pages not to run Jekyll on the landing page
├── google47c418cf8c906833.html # Google Search Console verification file, do not edit
├── .gitignore # Ignores dist output, zip files, and node_modules
├── .gitattributes # Line ending rules: shell scripts stay LF
├── .github/ # Issue templates and the pull request template, named in prose below
├── _locales/ # 21 locale folders, 19 languages, one messages.json per folder
├── assets/
│   ├── brand/
│   │   ├── imgfetch-mark-exact.svg # Logo master, vector source, used by the README header
│   │   └── imgfetch-mark-master.png # Logo master render at 1600 px, kept as source material; the README uses the SVG, so no page references this PNG directly
│   ├── css/
│   │   └── style.css # Landing page stylesheet with the Inter font embedded, not part of the extension
│   ├── img/
│   │   ├── editor-crop.png # Landing page image, same composition as assets/readme/editor-crop.png
│   │   ├── fullpage-parts-overview.png # Landing page image, same composition as assets/readme/fullpage-parts-overview.png
│   │   ├── hero-scan-and-save.png # Landing page image, same composition as assets/readme/hero-scan-and-save.png
│   │   ├── icon-128.png # Landing page copy of icons/icon-128.png, same dimensions but different file bytes, duplicate by design, see ADR 0009
│   │   ├── icon-512.png # Landing page copy of icons/icon-512.png, same dimensions but different file bytes, duplicate by design, see ADR 0009
│   │   ├── quality-and-formats.png # Landing page image, same composition as assets/readme/quality-and-formats.png
│   │   ├── right-click-download.png # Landing page image, same composition as assets/readme/right-click-download.png
│   │   ├── scan-select-download.png # Landing page image, same composition as assets/readme/scan-select-download.png
│   │   ├── screenshot-modes.png # Landing page image, same composition as assets/readme/screenshot-modes.png
│   │   └── social-preview-1280x640.png # Landing page image, same composition as assets/readme/social-preview-1280x640.png
│   ├── js/
│   │   └── main.js # Landing page script: theme, scroll reveals and header behaviour, not part of the extension
│   └── readme/
│       ├── editor-crop.png # README image at 1600 by 1000 px: editor with the Crop tool active
│       ├── editor-tools-copy-save.png # README image: editor annotations with Copy and Save
│       ├── fullpage-parts-overview.png # README image: Parts overview of a multi part capture
│       ├── hero-scan-and-save.png # README image: popup scan results, the README hero image
│       ├── languages-and-settings.png # README image: Settings with the language picker
│       ├── privacy-no-tracking.png # README image: privacy facts panel
│       ├── quality-and-formats.png # README image: quality and format options
│       ├── right-click-download.png # README image: right-click download from the context menu
│       ├── rtl-arabic.png # README image: Arabic right to left layout
│       ├── scan-select-download.png # README image: scan results with a selection and the download bar
│       ├── screenshot-modes.png # README image: the four screenshot modes
│       └── social-preview-1280x640.png # GitHub social preview image at 1280 by 640 px
├── background/
│   ├── service-worker.js # Context menus, message router, download queue, screenshots, history
│   └── idb.js # IndexedDB wrapper for the captures store
├── content/
│   ├── scanner.js # Page scanner: image collection, source probing, ranking
│   └── overlay.js # Area selector and Element picker overlay
├── core/
│   ├── bulk-payload.js # Queue payloads for single and bulk downloads
│   ├── capture-decision.js # Capture mode and scroll target decision logic
│   ├── capture-storage.js # Capture record byte accounting and group pruning rules
│   ├── clipboard-image.js # Copy size planner: full-resolution copy, visible-part fallback when past the clipboard-safe size, never downscaled
│   ├── crop-image.js # Lossless in worker crop for Area and Element captures
│   ├── crop-rect.js # Editor Crop geometry: clamp, resize, nudge, coordinate conversion
│   ├── data-url.js # Chunked data URL decoder
│   ├── dedupe.js # Scan result deduplication
│   ├── exif.js # EXIF parsing for orientation and GPS
│   ├── export.js # Format conversion planning and quality resolution
│   ├── filenames.js # Safe filename building and download path joining
│   ├── filters.js # Search, filter, and sort for scan results
│   ├── folders.js # Download folder resolution for the organize modes
│   ├── fullpage-capture.js # Full page part planner: balanced parts and tile layout
│   ├── gif.js # Pure JavaScript GIF encoder
│   ├── history.js # Download history records, pruning, grouping, thumbnails and actions
│   ├── image-url.js # Best image URL selection for Copy Image URL
│   ├── png-quantize.js # PNG color reduction for the explicit quality path
│   ├── queue-persist.js # Throttled and immediate queue persistence
│   ├── queue.js # Download queue: concurrency, retry, cancel
│   ├── scan-state.js # Scan lifecycle state
│   ├── settings.js # Settings schema, defaults, normalization
│   ├── svg.js # Allowlist based SVG sanitizer
│   ├── urls.js # URL normalization, host rules, private network guard
│   ├── validation.js # Message types, sender rules, payload validation, friendly errors
│   ├── zip-accum.js # Chunked ZIP accumulator with abort and time limit
│   └── zip.js # Part based ZIP builder
├── docs/
│   ├── README.md # Documentation index with start here paths per reader
│   ├── architecture.md # Components, message protocol, storage, diagrams
│   ├── build.md # Build and packaging steps
│   ├── firefox.md # Firefox port status, compatibility matrix, build and test notes, known limitations
│   ├── glossary.md # Terms used in the code and the documentation
│   ├── limitations.md # Known limits, reasons, and workarounds
│   ├── manual-frame-time.md # Phase 6 item 6 G5 manual worst-frame check, DevTools Performance steps for the owner
│   ├── performance.md # Performance design and measured numbers
│   ├── presentation-diagrams.md # Simplified UML style diagrams for a classroom presentation
│   ├── permissions.md # Every manifest permission and its justification
│   ├── project-structure.md # This document
│   ├── security-model.md # Threat model, boundaries, and mitigations
│   ├── security-review.md # Phase 5 Part H hostile security review: checklist, fixes, accepted risks
│   ├── translating.md # How to add or fix a translation
│   ├── user-guide.md # Task based user instructions
│   ├── decisions/
│   │   └── README.md # Index of the architecture decision records, files named in prose below
│   ├── diagrams/
│   │   ├── mmd/
│   │   │   ├── activity-diagram.mmd # Mermaid source for the activity diagram, renders as one tall column, the shipped images are the hand-drawn originals
│   │   │   ├── class-diagram.mmd # Mermaid source for the class diagram
│   │   │   ├── component-diagram.mmd # Mermaid source for the component diagram
│   │   │   ├── sequence-diagram.mmd # Mermaid source for the sequence diagram
│   │   │   ├── state-machine-diagram-queue.mmd # Mermaid source for the queue item state diagram
│   │   │   ├── state-machine-diagram-scan.mmd # Mermaid source for the scan state diagram
│   │   │   └── use-case-diagram.mmd # Mermaid source for the use case diagram
│   │   ├── png/
│   │   │   ├── activity-diagram.png # Pre-rendered activity diagram for slides, at least 2400 px wide, rendered from the hand-drawn SVG
│   │   │   ├── class-diagram.png # Pre-rendered class diagram for slides, at least 2400 px wide
│   │   │   ├── component-diagram.png # Pre-rendered component diagram for slides, at least 2400 px wide
│   │   │   ├── sequence-diagram.png # Pre-rendered sequence diagram for slides, at least 2400 px wide
│   │   │   ├── state-machine-diagram-queue.png # Pre-rendered queue item state diagram for slides, at least 2400 px wide
│   │   │   ├── state-machine-diagram-scan.png # Pre-rendered scan state diagram for slides, at least 2400 px wide
│   │   │   └── use-case-diagram.png # Pre-rendered use case diagram for slides, at least 2400 px wide
│   │   └── svg/
│   │       ├── activity-diagram.svg # Hand-drawn activity diagram source image for slides
│   │       ├── class-diagram.svg # Class diagram image for slides
│   │       ├── component-diagram.svg # Component diagram image for slides
│   │       ├── sequence-diagram.svg # Sequence diagram image for slides
│   │       ├── state-machine-diagram-queue.svg # Queue item state diagram image for slides
│   │       ├── state-machine-diagram-scan.svg # Scan state diagram image for slides
│   │       └── use-case-diagram.svg # Use case diagram image for slides
│   ├── history/
│   │   ├── README.md # Index of the historical round records
│   │   ├── 01-initial-build-plan.md # Historical record: initial build plan
│   │   ├── 02-audit-round-1-fixes.md # Historical record: audit round 1 fixes
│   │   ├── 03-audit-round-2-fixes.md # Historical record: audit round 2 fixes
│   │   ├── 04-audit-round-3-fixes.md # Historical record: audit round 3 fixes
│   │   └── 05-audit-round-4-fixes.md # Historical record: audit round 4 fixes
│   └── tests/
│       ├── README.md # Testing notes and suite overview
│       ├── manual-test-checklist.md # Manual test checklist for release checks
│       └── test-report.md # Generated test report
├── icons/
│   ├── icon-16.png # Extension icon at 16 px
│   ├── icon-32.png # Extension icon at 32 px
│   ├── icon-48.png # Extension icon at 48 px
│   ├── icon-128.png # Extension icon at 128 px
│   └── icon-512.png # Extension icon at 512 px
├── offscreen/
│   ├── offscreen.html # Offscreen document host page
│   └── offscreen.js # Conversion, sanitizing, ZIP, stitching, clipboard work
├── options/
│   ├── options.html # Options page markup
│   └── options.js # Options page logic with autosave
├── pages/
│   ├── welcome.html # Welcome page markup
│   ├── welcome.js # Welcome page logic: onboarding flow
│   ├── capture.html # Capture preview page markup
│   ├── capture.js # Capture preview page logic
│   ├── parts.html # Parts overview page markup
│   ├── parts.js # Parts overview logic: per part Edit, Save, Copy, Discard
│   ├── annotate.html # Annotation editor markup
│   ├── annotate.js # Editor logic: tools, Crop, undo, composite export
│   ├── rename.html # Ask for filename sheet markup
│   ├── rename.js # Ask for filename sheet logic
│   ├── info.html # Image info page markup
│   ├── info.js # Image info page logic and actions
│   ├── view.html # Original-image viewer page markup
│   └── view.js # Original-image viewer logic: shows data:, page-blob: and attachment images
├── popup/
│   ├── popup.html # Popup markup
│   └── popup.js # Popup logic: scan results, filters, queue, history, capture progress
├── scripts/
│   ├── check-docs-links.mjs # Offline checker for relative links between markdown files
│   ├── check-duplicates.mjs # Single source of truth checker for shared limits and rules
│   ├── check-i18n.mjs # Localization checker: keys, plurals, placeholders
│   ├── check-security.mjs # Security static checker: manifest, forbidden APIs, sinks, remote refs, assets, fetch inventory, behavioural guard wiring, Firefox manifest and locale validation (46 checks)
│   ├── make-firefox-manifest.mjs # Derives the Firefox manifest from the root manifest for the Firefox zip
│   ├── make-icons.py # Regenerates the extension icon set
│   ├── package.sh # Builds the store zip files after validation and tests
│   ├── regression-diff.mjs # Behavior diff between a release tree and the current tree
│   ├── release-check.sh # Release gate: tests, validator, packaging
│   └── validate.py # Static checks: JSON, syntax, security rules, tree and count consistency
├── shared/
│   ├── capture-io.js # Reads capture records from IndexedDB for result pages
│   ├── copy-shot.js # Copy action for screenshots at full resolution, visible-part fallback when past the clipboard-safe size
│   ├── i18n.js # Custom localization loader and locale list
│   ├── history-ui.js # Shared download-history row: thumbnail tile, title, badge, actions, two-step Clear
│   ├── offscreen-bridge.js # Single route to offscreen jobs: offscreen document in Chrome and Edge, in-process in Firefox
│   ├── platform.js # Platform detection and the large copy clipboard rule
│   ├── ui.css # Design system with light and dark themes
│   ├── theme-init.js # Applies the saved theme before first paint from the fast theme mirror
│   ├── assets/ # Bundled interface assets: fonts, icons, third-party licences
│   │   ├── INTER-OFL-1.1.txt # SIL Open Font License 1.1 for the Inter typeface
│   │   ├── LUCIDE-ISC.txt # ISC License for the Lucide icon set
│   │   ├── brand-mark.svg # Vector brand mark (squircle, theme purples, sun with halo, two mountain peaks), source for the PNG icons, used in welcome and options
│   │   ├── hero-g1.svg # Popup hero illustration, centre card of the fanned stack (kit g1)
│   │   ├── hero-g2.svg # Popup hero illustration, left card of the fanned stack (kit g2)
│   │   ├── hero-g4.svg # Popup hero illustration, right card of the fanned stack (kit g4)
│   │   ├── inter-cyrillic-wght-normal.woff2 # Inter variable font, Cyrillic subset
│   │   ├── inter-greek-wght-normal.woff2 # Inter variable font, Greek subset
│   │   ├── inter-latin-wght-normal.woff2 # Inter variable font, Latin subset
│   │   ├── inter-latin-ext-wght-normal.woff2 # Inter variable font, Latin Extended subset
│   │   ├── inter-vietnamese-wght-normal.woff2 # Inter variable font, Vietnamese subset
│   │   └── lucide-sprite.svg # Lucide icon sprite, one outline family, 45 symbols
│   ├── ui.js # Theme, toast, and messaging helpers
│   └── undo-redo.js # Undo and redo stack carrying strokes and crop
└── tests/
    ├── test-a1-fringe.mjs # 9: Phase 6 item 6 A1 outer band rule, outer 12 px equal to the background except the known shadow fringe up to 16 levels
    ├── test-candidates.mjs # 21: candidate discovery and bulk payload checks
    ├── test-capture-decision.mjs # 31: capture decision logic checks
    ├── test-capture-quality.mjs # 38: Phase 5 item C canvas limits and part count checks
    ├── test-capture-storage.mjs # 23: capture storage and Blob record checks
    ├── test-clear-messages.mjs # 88: Phase 6 item 6 clear-message string contract, oversize data-URL and oversize annotated-save toasts in all 21 locales
    ├── test-clipboard-image.mjs # 44: copy size planner checks
    ├── test-content-scripts.mjs # 18: content script and worker localization rule checks
    ├── test-contract-filename.mjs # 2730: filename to download path contract checks
    ├── test-contract-fullpage.mjs # 405: part planner and stitcher contract checks
    ├── test-contract-settings.mjs # 8: settings schema contract checks
    ├── test-copy-shot.mjs # 61: Copy button behavior checks
    ├── test-core.mjs # 110: core logic checks for queue, settings, URLs, validation
    ├── test-history-actions.mjs # 21: B2 open-file and B3 copy-image row behaviour checks
    ├── test-history-b1.mjs # 10: B1 thumbnail fetch queue, caps, backfill and toggle checks
    ├── test-history-d4.mjs # 2: D4 history single-writer race checks with 20 parallel adds
    ├── test-history-thumbs.mjs # 22: history thumbnail whitelist, caps, budget, extension strip, plurals
    ├── test-crop-rect.mjs # 87: Crop geometry and crop undo history checks
    ├── test-data-url.mjs # 13: chunked data URL decoder checks
    ├── test-deep-security.mjs # 25: deep-security audit regression checks (SVG, candidates, redirects, senders, CSP)
    ├── test-fullpage-parts.mjs # 100: part split, limit, and no truncation checks
    ├── test-fuzz-url-guard.mjs # 3000: seeded URL guard fuzz cases
    ├── test-html-modules.mjs # 31: page script module loading checks
    ├── test-i18n-core.mjs # 126: localization core checks for fallback and plurals
    ├── test-i18n-dom.mjs # 16: localization DOM checks, including right to left layout
    ├── test-image-dimensions.mjs # 34: Phase 6 item 6 REC-2 AVIF and TIFF dimension parsing in core/history.js, plus older format regressions
    ├── test-links.mjs # 32: external link target and rel attribute checks
    ├── test-make-firefox-manifest.mjs # 27: Firefox manifest derivation checks
    ├── test-motion.mjs # 797: Phase 5 Part G motion audit: token scale, forbidden properties, reduced motion, pairing rules, shared-layer use
    ├── test-no-lossy-pipeline.mjs # 3: static scan that the capture pipeline stays lossless
    ├── test-offscreen-bridge.mjs # 69: offscreen bridge route, sender, and host permission checks
    ├── test-overlay.mjs # 9: element picker checks
    ├── test-parts-overview.mjs # 49: Parts overview and platform helper checks
    ├── test-perf-budget.mjs # 12: performance budget checks over recorded results
    ├── test-phase5-visual.mjs # 233: Phase 5 visual items A1 to A8, static checks plus custom dropdown behaviour with a stub DOM, plus Phase 7 hero clip, logo glow removal and home spacing checks
    ├── test-phase5-bugs.mjs # 11: Phase 5 bug-fix checks: D1 rename race and bulk custom names, D2 data URL size cap, D3 queue re-download, D5 scanner deduped count
    ├── test-png-quantize.mjs # 5: PNG quantization checks
    ├── test-progress.mjs # 34: capture progress contract and toast dedup checks
    ├── test-queue-persist.mjs # 5: queue persistence checks
    ├── test-races.mjs # 6: race checks for cancel, token isolation, bursts
    ├── test-scan-summary.mjs # 12: scan summary card arithmetic checks
    ├── test-scanner.mjs # 18: relevance scoring checks
    ├── test-scanner-fixtures.mjs # 48: Task 2 fixture review: dashboard, news, gallery, product, lazy pages
    ├── test-security-fuzz.mjs # 444663: Phase 6 second-pass hostile-input fuzz, 36000 cases over 6 targets, fixed seed
    ├── test-security.mjs # 593: security checks, hostile input tables, forbidden API scan, fuzz
    ├── test-svg.mjs # 12: SVG sanitizer checks with a stub DOM
    ├── test-svg-real-dom.mjs # 18: SVG sanitizer checks with a real DOM through jsdom
    ├── test-undo-redo.mjs # 13: undo and redo stack checks
    ├── test-upgrade-path.mjs # 16: Phase 6 item 7.1 upgrade path, old-format settings, history and queue state normalise, welcome on install only
    ├── test-urls-ipv6.mjs # 21: IPv6 private network guard checks
    ├── test-validate-package-mode.mjs # 36: validate.py package mode, docs/diagrams folder check, and release-check CRLF guard checks
    ├── test-welcome-dots.mjs # 26: Phase 6 item 5.1 welcome progress dots match the step, LTR and RTL, fast clicks and keyboard, in jsdom
    ├── test-zip-accum.mjs # 9: chunked ZIP abort and time limit checks
    └── test-e2e/
        ├── README.md # How to run the real browser suites
        ├── a1-fringe-e2e.mjs # Real browser Phase 6 item 6 A1 outer band rule at DPR 1, 1.25, 1.5 and 2 in dark and light
        ├── capture-e2e.mjs # Real browser capture checks for all four capture modes
        ├── capture-quality-e2e.mjs # Real browser Phase 5 item C checks: long-page pixel accuracy, editor Copy and Save, peak heap
        ├── clipboard-e2e.mjs # Real browser Copy button checks
        ├── crop-e2e.mjs # Real browser editor Crop checks
        ├── e2e.mjs # Real browser main flow checks
        ├── first-tile-e2e.mjs # Real browser stale first tile regression checks
        ├── fixture-server.mjs # Local fixture pages and assets for the browser suites, helper only
        ├── growing-e2e.mjs # Real browser growing page capture checks
        ├── i18n-e2e.mjs # Real browser localization checks
        ├── parts-e2e.mjs # Real browser Parts overview checks
        ├── perf-e2e.mjs # Real browser performance timing runs
        ├── progress-e2e.mjs # Real browser capture progress row checks
        ├── redirect-e2e.mjs # Real browser offscreen redirect recheck checks
        ├── stop-e2e.mjs # Real browser cancel and tab switch stop checks
        ├── tileloop-e2e.mjs # Real browser multi part capture loop regression checks
        └── undo-shortcut-e2e.mjs # Real browser editor Undo and Redo shortcut checks
```

## Landing page (GitHub Pages)

The repository root also hosts the GitHub Pages landing page for https://stillware.github.io/ImgFetch/. GitHub Pages serves the repository root, so the site files live at the root with their exact names and paths: `index.html`, `404.html`, `robots.txt`, `sitemap.xml`, `.nojekyll`, `google47c418cf8c906833.html`, `assets/css/style.css`, `assets/js/main.js`, the landing page images under `assets/img/`, and the four keyword guide pages `bulk-image-downloader/index.html`, `full-page-screenshot/index.html`, `right-click-image-download/index.html` and `save-image-as/index.html` (one folder per guide, each holding its own `index.html` by web convention). The landing page images are `hero-device-2x.webp`, `hero-device.webp`, `hero-scan-and-save.webp`, `icon-128.png`, `icon-512.png`, `og-bulk.jpg`, `og-fullpage.jpg`, `og-home.jpg`, `og-rightclick.jpg`, `og-save.jpg`, `social-preview-1280x640.jpg`, `social-preview-1280x640.png` at the top of `assets/img/`, plus the gallery variants under `assets/img/gallery/`: `editor-crop-360.webp`, `editor-crop-480.webp`, `editor-crop-640.webp`, `editor-crop-full.webp`, `editor-tools-copy-save-360.webp`, `editor-tools-copy-save-480.webp`, `editor-tools-copy-save-640.webp`, `editor-tools-copy-save-full.webp`, `fullpage-parts-overview-360.webp`, `fullpage-parts-overview-480.webp`, `fullpage-parts-overview-640.webp`, `fullpage-parts-overview-full.webp`, `languages-and-settings-360.webp`, `languages-and-settings-480.webp`, `languages-and-settings-640.webp`, `languages-and-settings-full.webp`, `quality-and-formats-360.webp`, `quality-and-formats-480.webp`, `quality-and-formats-640.webp`, `quality-and-formats-full.webp`, `right-click-download-360.webp`, `right-click-download-480.webp`, `right-click-download-640.webp`, `right-click-download-full.webp`, `save-image-as-flyout-360.webp`, `save-image-as-flyout-full.webp`, `scan-select-download-360.webp`, `scan-select-download-480.webp`, `scan-select-download-640.webp`, `scan-select-download-full.webp`, `screenshot-modes-360.webp`, `screenshot-modes-480.webp`, `screenshot-modes-640.webp`, `screenshot-modes-full.webp`. They are not part of the extension, they are excluded from the store and release zips (see `scripts/package.sh`, which builds zips from an allowlist that does not include them), and they are exempt from the extension-only checks in `scripts/validate.py`. The Google verification file `google47c418cf8c906833.html` must not be edited: any change breaks Google Search Console verification.

The landing page design (v7, "precision frame") is documented at the top of `assets/css/style.css`: one solid brand violet sampled from the app icon, warm paper in the light theme and ink in the dark theme, crop-corner marks framing the product screenshot, a static facts strip instead of a marquee, and a single motion token scale with no looping animation. It stays plain static HTML, CSS and JavaScript with no build step and no remote requests, so the privacy claims on the page hold for the page itself; `assets/js/main.js` only handles the theme choice (stored locally), scroll reveals, the mobile menu, the FAQ, the copy button and the screenshot lightbox. When the stylesheet or script changes, bump the `?v=` query in `index.html` so returning visitors get the new files.

## Landing page separation (decided 2026-12-03)

The landing page separation proposed for this pass was to move the landing page files under `assets/site/` (`css`, `js`, `img`) while `assets/brand/` and `assets/readme/` stay. That move was considered and NOT done, for these reasons.

First, the separation already exists by subfolder: `assets/css/` and `assets/js/` and `assets/img/` hold only landing page files, `assets/brand/` holds only brand masters, and `assets/readme/` holds only README images, so a new top level folder would rename paths without separating anything that is mixed today.

Second, the move would break a cached public URL. The social preview image is published at the absolute URL `https://stillware.github.io/ImgFetch/assets/img/social-preview-1280x640.png` in the `og:image` and `twitter:image` meta tags of `index.html`, and that URL may already be cached by social previews and search engines. Keeping a copy at the old path would defeat the move, and dropping it would break the cached preview.

Third, the move would touch about twenty references in `index.html`, two in `404.html`, two absolute meta URLs, the `SITE_FILES` and `SITE_DIRS` lists and the `ZIP_EXCLUDED` list in `scripts/validate.py`, the tree and prose in this document, and the landing page paragraph in `README.md`, for no behaviour change. The risk to the live site outweighs the tidiness gain.

The layout stays as documented above. A future move needs a redirect or a compatibility copy at the old social preview path, plus the local `/ImgFetch/` prefix site test described in the Task 2 prompt, before it ships.

## Files named in prose

The `.github/` folder holds four files: `ISSUE_TEMPLATE/bug_report.yml`, `ISSUE_TEMPLATE/feature_request.yml`, `ISSUE_TEMPLATE/config.yml`, and `PULL_REQUEST_TEMPLATE.md`.
Together they provide the bug report form, the feature request form, the issue template chooser configuration, and the pull request checklist.

The `docs/decisions/` folder holds ten architecture decision records plus its index.
The `docs/diagrams/` folder holds the seven classroom diagrams for `docs/presentation-diagrams.md` in three folders, seven files in each, 21 files in total: `mmd/` holds the Mermaid source for every diagram, `svg/` holds the slide image as SVG, and `png/` holds the slide image as PNG at 2400 px wide. Every diagram has the same base name in all three folders. The activity diagram is the one exception: its `.mmd` source exists and renders, but Mermaid cannot lay out its three row snake, so the shipped SVG and PNG are the hand-drawn originals. The diagrams use fixed colors and read the same in light mode and in dark mode. There is no Mermaid CLI config file in the repo; the render config lives in the render tools folder outside the repo, see `docs/presentation-diagrams.md`, How to re-render.
The records are `0001-manifest-v3-offscreen-document.md`, `0002-no-remote-code-no-accounts.md`, `0003-custom-i18n-21-locales.md`, `0004-full-page-capture-parts-indexeddb.md`, `0005-parts-overview-page.md`, `0006-lossless-crop-in-worker.md`, `0007-non-destructive-crop-editor.md`, `0008-copy-async-clipboard-downscale-fallback.md`, `0009-file-naming-standard.md`, and `0010-ui-redesign-round-12.md`.

The `tests/test-e2e/` folder also holds generated result files that follow the `results-*.json` pattern, one per suite, browser, and device pixel ratio.
They are recorded performance and outcome evidence, regenerated by the suites, and are not listed as tree lines.

The README images under `assets/readme/` are 1600 by 1000 pixel masters. The store screenshots under `store-assets/store/` (local only, gitignored, not in the public repository) are the same compositions at 1280 by 800 pixels, so seven file names appear in both folders by design on a developer machine: `hero-scan-and-save.png`, `scan-select-download.png`, `quality-and-formats.png`, `screenshot-modes.png`, `fullpage-parts-overview.png`, `editor-crop.png`, and `right-click-download.png`.
The local-only `store-assets/` folder also holds `store-listing.md` (the store listing text and submission notes), `promo-marquee-1400x560.png` and `promo-tile-440x280.png` (the promotional images).
The five raw screenshots that shipped before 1.1.0 (`screenshot-1-welcome.png` to `screenshot-5-quality.png` in `store-assets/`) were removed when the designed set replaced them.

The landing page images under `assets/img/` are listed in the tree above. `icon-128.png` and `icon-512.png` there are copies of `icons/icon-128.png` and `icons/icon-512.png` by design (see the naming conventions below). They share dimensions with the extension icons but are different file bytes, so they are near duplicates, not byte identical copies.

No file in `assets/img/` or `assets/readme/` is byte identical to a file in the other folder (checked by SHA-256 on 2026-12-03). The two folders hold the same compositions at different sizes and compressions: `assets/readme/` holds the 1600 by 1000 px masters used by the README, and `assets/img/` holds the 1280 by 800 px versions used by the landing page. The store screenshots under `store-assets/store/` (local only) are the same compositions at 1280 by 800 px, uploaded to the stores. Each consumer owns its folder, so a store re-export never breaks the live site and a landing page change never breaks a store upload. No screenshot file was deleted in the 2026-12-03 structure pass, because every file in the three folders is referenced by its consumer. Four files in `assets/readme/` have no counterpart elsewhere, `editor-tools-copy-save.png`, `languages-and-settings.png`, `privacy-no-tracking.png`, and `rtl-arabic.png`, and are README only images.

Each of the 21 folders under `_locales/` holds one `messages.json` file with the localized strings for that locale.
The folder names are locale codes such as `en`, `es_419`, `pt_BR`, `zh_CN`, and `ar`.

## Grouping by responsibility

Runtime code ships in `background/`, `content/`, `offscreen/`, `popup/`, `options/`, and `pages/`.
The files in `content/` are called content scripts, but the manifest declares none: the service worker injects `scanner.js` and `overlay.js` per action with `chrome.scripting.executeScript`, so they run only when a scan or a capture starts.
Pure logic with no browser API dependency lives in `core/`, which is what the unit suites exercise directly.
Code shared by two or more runtime surfaces lives in `shared/`, so no surface keeps a private copy.
Support material stays out of the runtime folders: `tests/` for checks, `scripts/` for tooling, `docs/` for documentation, `assets/` for brand masters and README images, `icons/` for the shipped icon set, and `store-assets/` (local only, gitignored) for store listing material.

## Naming conventions

Root documents use uppercase names: `README.md`, `README-package.md`, `TRADEMARK.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `PRIVACY.md`, `TERMS.md`, `CODE_OF_CONDUCT.md`, and the extensionless `LICENSE`.
Documents under `docs/` use lowercase kebab-case, for example `project-structure.md`, `security-model.md`, and `user-guide.md`.
Decision records add a zero padded number prefix, for example `0001-manifest-v3-offscreen-document.md`, so they sort in reading order.
Code files use lowercase kebab-case, and test files add the `test-` prefix, with browser suites adding the `-e2e` suffix.
Every file basename in the repository is unique, with five deliberate exceptions: `index.html` for the landing page and each of the four guide page folders, `README.md` in several folders, `messages.json` in each locale folder, seven PNG basenames shared by design between `assets/readme/` and the local-only `store-assets/store/` (the same compositions at 1600 by 1000 px and at 1280 by 800 px), and `icon-128.png` and `icon-512.png` shared by design between `icons/` and `assets/img/` (landing page copies of the extension icons, see ADR 0009).

The standard exists for three practical reasons.
First, the store zip layout in `scripts/package.sh` lists files and folders by name, and unique basenames keep that list and any later audit unambiguous.
Second, `scripts/validate.py` checks this document against the real tree by basename, so a duplicate or missing name fails the release gate instead of drifting silently.
Third, case only renames are a hazard on Windows, where the file system treats two names that differ only in case as the same file: a rename done in two steps on a case sensitive system can collapse or lose the file on checkout.
Fixing one casing and case scheme per location removes that class of rename entirely.
