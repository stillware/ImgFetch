# Changelog

All notable changes to ImgFetch are recorded in this file.

Applies to: ImgFetch 1.5.2
Last verified: 2026-12-25

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.2] - 2026-12-25

### Fixed

- Full-page screenshots no longer show white cut bands at tile seams. A captured tile can come back with its bottom strip shorter than planned or still unpainted, which stitched as a white band (observed on a GitHub profile page: 47px bands at every seam). ImgFetch now measures each tile's painted height, retries a tile whose bottom strip is white after a longer paint wait, and re-plans the remaining rows from where the painted content actually ended, so no band can appear.
- Stopping a full-page capture early now delivers a clean screenshot cropped to the rows really captured, with no white band at the bottom.

## [1.5.1] - 2026-12-20

### Fixed

- Screenshots now work on every site. The browser screenshot function needs either an all-sites permission or a fresh toolbar grant, and the extension had neither when capture started from Settings or after the grant expired, so capture failed with a generic error. ImgFetch now requests the all-sites permission as an optional permission when you click a screenshot button; it is never requested at install, and once allowed the prompt does not appear again. If permission is declined, the refusal message says so clearly.
- Full-page captures no longer fail at the final save step with a generic error. The offscreen stitcher opened the capture database at an older schema version than the service worker, which threw a version error after every tile had been captured; it now opens the existing database version.
- Full-page screenshots now work on app-shell pages such as Google AI Mode, where the window does not scroll and the real scroller is an inner container. ImgFetch now finds the real scroll container, including inside shadow DOM and on smooth-scrolling pages, instead of picking the largest area.
- Taking a new screenshot while a previous screenshot editor tab is open no longer returns to that old tab showing the previous capture. The result tab was reused by changing only its URL hash and reloading, which raced and could redisplay the old capture; every capture now opens its own result tab, so the previous editor and its annotations are left untouched.

- The first screenshot no longer needs a second click. Showing the one-time permission prompt closes the popup, which destroyed the click that would have started the capture; ImgFetch now queues the capture before asking, and it starts by itself the moment permission is allowed.

## [1.5.0] - 2026-12-18

### Changed

- A premium clean polish across the whole extension: popup home and results, Settings, the editor, capture, parts, view, welcome, info and rename pages, and the on-page overlay. Buttons, icons, radii, shadows and theme colours are consistent everywhere, the purple glow is gone, and the scan results stat cards are calm surface cards instead of neon gradients. Layouts and behaviour are unchanged.

### Fixed

- Reopening the popup now restores the view you last chose. If you scanned, went Home and closed the popup, it opens on Home again instead of forcing the scan results. A fresh shortcut scan still opens its results directly.
- History Open and Show in folder now report clearly when the downloaded file was moved or deleted, instead of a generic failure. Copy image, Open file and Show in folder were verified end to end.

## [1.4.0] - 2026-12-16

### Added

- A Website section in Settings, with links to the official website, the user guide and the release notes.
- A Sponsor entry in the Settings sidebar, marked Coming soon. It is disabled for now and does not open a payment page.

### Changed

- The scan results popup is redesigned: the toolbar and filters stay in view at the top while you scroll the results, and the action bar stays in view at the bottom, so filtering, selecting and downloading never need a scroll back. The results grid gets more room, and the download count is shown in the popup.
- Scanning filters out small and interface images more reliably, so logos, icons and other page furniture are less likely to crowd the results grid.
- The scan animation is polished, so progress while a page is being scanned reads more clearly.

### Fixed

- Download history thumbnails display correctly again in the popup and in Settings. Previews are stored in IndexedDB with the history record. When a preview request is refused for an image on the same site as the page it came from, it is retried once with that site's cookies; images from other sites never receive cookies.
- The Select Area and Scan shortcuts now show a clear message on restricted pages where the browser blocks ImgFetch, instead of appearing to do nothing.
- Open Original is more reliable, opening the original image in a new tab in more cases.
- The last Welcome step now says "Four quick choices", which is how many controls it shows. It said five before. The wording is corrected in every language.

### Security

- A deep security pass over the download, fetch and messaging paths. SVG files are cleaned before saving, and if cleaning fails the download stops instead of saving the raw file. Links and images inside an SVG are checked too, so a saved SVG cannot quietly point at a private network address.
- Every redirect is checked before it is followed, not after. A redirect to a private address or to an address with embedded credentials is refused before the request is made, and cookies are dropped when a redirect crosses to another site. The smarter candidate URLs ImgFetch finds for an image go through the same private-network check as the original address.
- The extension pages run under a tighter content security policy, broadcast messages from content scripts are no longer trusted as extension messages, popup thumbnails refuse private hosts, and internal ids are generated with the browser's cryptographic random source. Importing settings now shows what will change before anything is applied.
- These fixes come with their own regression tests (`tests/test-deep-security.mjs`, 25 checks), and the static security checker now runs 46 checks.

### Performance

- The store package is smaller. The 512 px icon and the canonical hero artwork no longer ship in the zip (the icon stays in the repository for store listings, and the hero art is already inlined in the popup), locale files ship without their translator notes, and the shipped icons are recompressed without changing a pixel.
- The popup opens lighter: the history code loads the first time History is opened instead of on every popup open, and the English locale file is fetched once instead of twice.
- Large result grids build fewer tiles up front and keep appending as you scroll, the scanner walks the page once instead of repeatedly, and the offscreen document now closes itself after 30 seconds idle instead of lingering until the next job.

## [1.3.0] - 2026-12-13

### Changed

- The right-click menu is now one flat ImgFetch menu grouped by separators, with Save Image As as the only submenu. The More and Screenshot submenus are gone: Open Original Image, Search with Google Lens, the four capture actions (Capture Visible Area, Select Area, Capture Element, Full Page Capture), Scan Page for Images and Settings sit directly in the main menu. Save Image As gained an Original format entry that saves the exact source file unchanged. Menu labels were renamed for clarity (Save as to Save Image As, Copy Image Link to Copy Image URL, Image Info to Image Details, Scan This Page to Scan Page for Images, Full Page to Full Page Capture). Add Site Preference and Disable on This Site moved into Settings under Site preferences, where sites can be added, paused and removed. The page (non-image) menu now follows the same order and also offers Settings.

## [1.2.1] - 2026-12-04

### Added

- The popup results now show a scan summary: three cards for images found, ready to save, and small or duplicate, with a note under the cards for how many interface assets were hidden. The counts come from a new `summarizeScan()` helper in `core/scan-state.js`, covered by `tests/test-scan-summary.mjs` (12 checks).

### Documentation

- Added `docs/presentation-diagrams.md`, a classroom version of the architecture with seven simplified UML style diagrams (use case, component, class, sequence, state machine scan, state machine queue, activity), talk tracks, likely questions, and pre-rendered slide images in `docs/diagrams/`.
- Documented the GitHub Pages landing page in `docs/project-structure.md`: the site files at the repository root and under `assets/css/`, `assets/js/` and `assets/img/` are not part of the extension, are excluded from the store and release zips, and the Google Search Console verification file must not be edited.
- Added the standard GPL licence header to the landing page files `index.html`, `404.html`, `assets/css/style.css` and `assets/js/main.js`. The Google verification file carries no header by design, because any change breaks verification.
- Edge Add-ons listing now serves 1.2.1, docs updated.
- The activity diagram in `docs/presentation-diagrams.md` now ends the no-source path at its own "End: nothing saved" node instead of reusing "End: file saved".
- Documented the popup scan summary in the user guide and glossary.
- Diagrams now read the same in light mode and in dark mode: every Mermaid block shares one init directive with fixed colors, so message text, loop titles, and cluster titles stay readable on white, GitHub dark, and VS Code dark backgrounds.
- Fixed clipped class names in the class diagram: labels now render as SVG text (`htmlLabels: false`), and the namespace backgrounds use a fixed light fill, so no name is cut off.
- Re-rendered the stale shipped SVGs in `docs/diagrams/` from the real sources, so the slide images match the diagrams in the docs.
- Moved the classroom diagrams into three folders under `docs/diagrams/`: `mmd/` holds the seven Mermaid sources, `svg/` the seven slide images as SVG, and `png/` the seven slide images as PNG at 2400 px wide, 21 files in total. Every diagram now has a `.mmd` source, including the use case, component, and activity diagrams.
- Shortened `docs/presentation-diagrams.md`: one short section per diagram with a three sentence talk track, and the state machine diagrams split into a scan section and a queue section.
- Listed all seven classroom diagrams in `docs/architecture.md`, with the simplified component and sequence diagrams kept apart from the detailed contributor versions.
- Removed the component diagram picture from the root README.md; the Architecture section now points to the classroom diagrams instead.
- Fixed the cluster title color in the shared Mermaid palette: titles now use `#14213d` instead of `#7e7e7e`, so they read at 14.72:1 on the cluster fill instead of 3.74:1. The colors were also checked with a color-blind simulation for all three common deficiencies.
- Improved the root README.md: a short "what it does" list, features grouped by job, a "Privacy at a glance" summary, a "How it works" paragraph, and a tidier Documentation table.
- Tidied the diagram sections in `docs/architecture.md` and `docs/project-structure.md` to match the new look.

### Fixed

- Fixed the full page capture size probe in `background/service-worker.js`: it re-probed the largest part of the first plan on every pass instead of the replanned one, so a very tall page could be split into parts that were still too large. The probe now re-picks the largest part from the current plan after each replan.
- Fixed the SVG fallback in `offscreen/offscreen.js`: it sliced SVG text to 4,000 characters before building the blob, so any SVG over 4 KB converted from broken text. The full text is now used.
- Fixed a crash in `background/service-worker.js`: history entries built `pageHost` from `new URL(pageUrl).hostname` after the download started, so a malformed page URL threw and orphaned the download. The hostname is now read through a `safePageHost()` helper that returns an empty string on failure.
- Fixed the capture cache in `background/service-worker.js`: `recallCapture` was the one writer that never trimmed the 2-entry LRU, so the cache could grow without bound. It now evicts the same way as the other writers.
- Removed the duplicate `dataUrlToBytes` helper in `offscreen/offscreen.js` and use the shared chunked decoder from `core/data-url.js` instead.
- Capped the preview blob cache in `popup/popup.js` at 100 entries, evicting the oldest first, so it can no longer grow without bound.

### Changed

- Removed 11 unused selectors from `shared/ui.css` (no element uses them; no visual change). Replaced three en dash characters with plain hyphens: the version placeholder in the options About page (`options/options.html`, `options/options.js`) and a code comment in `core/png-quantize.js`.
- Replaced the ten en dash characters in the frozen history records in `docs/history/` with commas, colons, or plain hyphens; no facts, links, or numbers changed.

### Tooling

- Taught `scripts/validate.py` about the landing page site files: they are exempt from the extension-only MV3 inline script rule and the extension HTML page GPL notice rule, and the two landing page icon copies are a documented duplicate-basename exception.
- Added two regression checks to `tests/test-fullpage-parts.mjs` for the capture size probe fix (full budget largest part 144M px, shrinking as the budget halves); the suite now runs 96 checks.
- Added `tests/test-scanner-fixtures.mjs` (48 checks): a fixture review of five page shapes (dashboard, news, gallery, product, lazy) for the scan filters. No shipped code changed.
- Taught `scripts/validate.py` to check the `docs/diagrams/` folders: every `.mmd` must have a matching `.svg` and `.png` with the same base name in the sibling folders, and nothing else may sit in those folders. The check is skipped in package mode, since the store zips ship no `docs/diagrams/`.
- Taught `scripts/validate.py` to skip the gitignored `local/` folder (personal social posts, kept only on this PC), so the project-structure listing check no longer fails on files that are not part of the repo.

## [1.2.0] - 2026-11-29

### Added

- Complete UI redesign across the popup, Settings, screenshot editor, Parts page, Welcome page, Capture preview, Image info and Rename screens, built on shared design tokens with the bundled Inter typeface and Lucide icons. The redesign itself changes the look of the extension; the new features that arrived with it are listed separately below.
- Download history thumbnails in the popup and in Settings, with a "Show thumbnails in history" setting that is on by default. Thumbnails are 120 by 120 cover crops, capped at 12 KB each and 3 MB in total; the oldest thumbnails are dropped first when the cap is reached.
- Settings search ("Search settings") and an estimated-result line for conversion quality in Settings.
- History actions: Open opens the downloaded file, using the optional downloads.open permission with "Show in folder" as the fallback, and Copy copies the image itself.
- New interface strings for the redesigned popup, Settings, editor and Parts page, in all 21 locales covering 19 languages.
- Security test coverage, including a fuzz suite with 444,631 checks over 36,000 cases and a second security review pass recorded in docs/security-review.md.

### Changed

- Popup redesigned: new hero "Find. Select. Download.", a hero stack drawn as a single inline SVG, format chips in place of the format dropdown, a results summary (images found, ready to save, small or duplicate), a "View all" action, relative history times ("Just now", "N min ago", "N h ago", "Yesterday") and format badges on history rows.
- Settings rebuilt with a 264 px sidebar, grouped navigation (Basics, Capture, Library, App), theme preview cards, radio cards, segmented controls and a save pill. Shortcuts now comes before Site Preferences in the sidebar.
- Screenshot editor restyled with a floating toolbar pill and per-tool hints, and Clear now asks for confirmation when strokes exist. Drawing behaviour is unchanged.
- Parts page restyled with a sticky header, a two-column card grid, real thumbnails, and Edit, Save, Copy and Discard as icon buttons.
- Welcome, Capture preview, Image info and Rename screens restyled from the same shared components.
- New designer logo: the vector brand mark and all five toolbar icons are replaced, and the old CSS gradient tile and glow around the logo are removed on every page.
- Motion: shared motion tokens, view transitions, staggered lists and a single reduced-motion block.
- Copy behaviour changed: copying a screenshot or image no longer retries with a downscaled copy. An oversize copy exports the visible part at full resolution and the toast says so. This supersedes the downscale fallback described in the 1.1.0 entry and in decision record 0008.
- Full-page capture part limits changed to 16,384 px per side and 268,435,456 px total area per part, verified against the real browser.
- Data-URL handling changed: the 8,192-character cap now applies only to non-data URLs, and data URLs are capped by decoded size (50 MB) instead of being dropped by the character cap.
- History records now carry a sanitised source link and download id, and all history writes go through a single serial writer.
- The popup is now one fixed size, 400 by 560 px, for every view.

### Fixed

- Hero stack clipped at the sides: the SVG viewBox is now "-6 -3 162 90" (162 by 90, overflow visible), so the rotated side cards show complete rounded corners on all four sides.
- Popup home spacing overflowed in German and French, cutting tiles off below the viewport: the home view is now one flex column with five equal flexible gaps, so bottom padding matches top padding in every locale tested (English, German, French, Arabic).
- Logo glow, background, shadow and rounded corners removed from the logo on all nine surfaces (popup header, Welcome, Options sidebar, About, Annotate, Capture, Info, Parts, Rename).
- Welcome page steps were invisible after the step-stacking restyle; the active step is now shown.
- Parts page summary could render in English while the heading was translated; the summary is now re-rendered after localisation.
- Host-permission notice could stay visible on the About section even when permission was granted, and the Welcome Back button could show on step 0; both now respect the hidden state.
- Segmented pill in Arabic RTL sat on the wrong segment and hung past the control edge; it now re-positions on label and direction changes.
- Rename: a late filename suggestion could overwrite text the user had already typed; typed text is now kept.
- Re-downloading a finished, failed or cancelled item now re-queues it instead of skipping it; in-flight downloads are still never duplicated.
- Scan counts: exact-URL duplicates are now counted once, and oversize data-URL images are now counted in the "too large, skipped" total instead of being dropped silently.
- Saving an oversize screenshot now shows a clear "too large" message and leaves the original capture untouched, instead of failing without a clear reason.
- Packaging: the release check now runs under Linux bash (package.sh converted to LF, with a CRLF guard in release-check.sh).

### Security

- Second security review pass, recorded in docs/security-review.md: 15 findings fixed, following 18 findings fixed in the first pass.
- Private-network guard in the history thumbnail fetch is now unconditional; it was skipped when no page URL was given.
- History thumbnail backfill no longer re-fetches private-network URLs.
- Filenames strip invisible format characters, and truncation cannot end on a lone surrogate.
- ZIP entry names can no longer traverse out of the archive; ZIP building enforces a 300 MB writer cap and an image-only extension allowlist.
- SVG dimensions are read with a pixel cap before decoding, and crafted JPEG files can no longer return fake dimensions from inside compressed data.
- The offscreen document rejects messages from content-script senders.
- Site-preference entries are capped at 1,000.

Note: translations in this version were produced with AI assistance and have not been reviewed by native speakers. Please open an issue if you find a mistake.

## [1.1.1] - 2026-10-25

### Changed

- The About and Privacy links on the Options page now point to the repository's new home, github.com/stillware/ImgFetch.
- The Chrome and Edge ZIP now contains a short, text-only README instead of the full GitHub README, whose images did not load outside GitHub.

### Fixed

- Links in the user guide, permissions and limitations documents that pointed to documents not included in the ZIP now point to the files on GitHub.
- The ZIP unit test now writes to the operating system temp folder, so the test suite also runs on Windows.

## [1.1.0] - 2026-10-22

### Added

- Copy button in the screenshot editor, which copies the flattened edited screenshot as PNG to the clipboard, retries with a downscaled copy if the full size is rejected, and suggests Save if copying still fails.
- Redo button in the screenshot editor, next to Undo, with Ctrl+Y and Ctrl+Shift+Z shortcuts for strokes, shapes, text, pixelate and moved text.
- Undo keyboard shortcut in the screenshot editor: Ctrl+Z on Windows and Linux, Cmd+Z on macOS. It does exactly what the Undo button does, including the crop step in the same history, and it does not fire while typing in the text annotation box, where the browser native text undo keeps working.
- Full interface localization in 21 locales covering 19 languages, with a Language setting in Options that defaults to Auto and a right-to-left layout for Arabic.
- Multi-part full-page capture, which captures very long pages whole at full device resolution and splits them into numbered parts instead of truncating or downscaling them.
- Inner-scroll capture, which scroll-captures the largest visible scrollable container when the document itself does not scroll, as on settings pages and in web apps.
- Parts overview page, which lists every part of a split capture with thumbnails and Edit, Save, Save all, Copy and Discard actions, and the editor title reads "Part i of N".
- Growing page support, which follows pages that load more content while scrolling until they settle, and keeps finished parts if the capture is cancelled or the tab is switched.
- Capture progress in the popup, shown as one live status row with a progress bar and a Stop button during a full-page capture.
- Crop tool in the screenshot editor, opened with the C shortcut, with 8 resize handles, arrow key nudging, Apply with Enter and Cancel with Esc.
- Windows clipboard note in the editor for large images, explaining that clipboard history (Win+V) does not show images above roughly 4 MB and that pasting with Ctrl+V still works.
- Security test suite in `tests/test-security.mjs`, covering hostile inputs for the SVG sanitizer, filename building, the private network URL guard, settings validation and message validation.

### Changed

- Full-page parts are larger and balanced, up to 32767 pixels per side and about 100 megapixels per part.
- Capture is faster, with tighter tile pacing and quota backoff, parts stored as Blobs directly in IndexedDB, and the editor annotation canvas allocated only when needed.
- The Options page opens faster because the language picker uses the native language names shipped in the extension instead of fetching all 21 locale files on every open.
- Documentation files under `docs/` use lowercase kebab-case names, and the end-to-end test guide is now `tests/test-e2e/README.md`, with all references updated.
- Cropping is lossless and non-destructive in the editor: the original image and annotations are never modified, the crop shares the Undo and Redo history, and Save and Copy export exactly the cropped region.

### Fixed

- Multi-part full-page capture no longer opens a result tab partway through, which previously stopped the remaining parts; exactly one Parts overview page opens at the end.
- The first tile of a full-page capture could show the page as it was before scrolling to the top; the capture now waits for the scrolled view to be painted before the first shot.
- Area and Element capture no longer runs the crop through the PNG quality path, which reduced colors and cost over a second; cropping now happens in the service worker with no quality parameter and is lossless.
- Full-page stitching is seam free and duplicate free at fractional display scaling (125% and 150%) as well as at 100%, 200% and 300%.
- Screenshots work on every tab the browser allows: Visible captures the real active tab, other capture types fall back to a visible area capture with a clear notice where script injection is forbidden, and a clear error is shown where the browser refuses capture entirely.
- Every external link in the extension pages opens in a new tab, and PRIVACY.md is a clickable link in the Settings Privacy section.
- Very long pages are no longer truncated or downscaled during full-page capture.
- The static validator and the duplicate checker read the documentation tree and UTF-8 files correctly, including on Windows, and the store packager ships the `_locales` folder.
- Capture pruning no longer reads every stored image, result pages read captures directly from IndexedDB, and the missing `.gitignore` file is back in the tree.

### Security

- The SVG sanitizer strips DOCTYPE declarations, including internal entity subsets, before parsing, so hostile entity expansion cannot hang the parser.
- The SVG URL check also inspects base64 decoded data URL payloads for scripts.
- Image fetches in the offscreen document re-check the final URL after redirects against the private network rule.
- The popup verifies the sender of its messages, and data URLs are decoded with a chunked decoder instead of `fetch`.

### Removed

- Dead code, including an unused crop handler, unused imports, an orphaned queue timer variable and an unused test helper.
- Hard-coded machine paths in development scripts, replaced by the `IMGFETCH_TESTDEPS` environment variable.

Note: translations in this version were produced with AI assistance and have not been reviewed by native speakers. Please open an issue if you find a mistake.

## [1.0.0] - 2026-10-12

ImgFetch 1.0.0 is the first public release: smart image downloading, whole page scanning, screenshots with a built-in editor, and a self-managing download queue.
No accounts, no analytics, no telemetry; everything stays on your device.

### Added

#### Downloading

- Right-click menu with Smart Download, Save as, Open Original, Copy Image Link, Copy Image, Image Info, Scan This Page, a Screenshot submenu, Add Site Preference, Disable on This Site and Settings.
- Smart Download finds every genuinely available source (original, srcset, picture element and lazy-loaded variants), validates each one in the page, and downloads the best valid source directly, with no conversion and no upscaling.
- If the top source fails, Smart Download tries the next source, up to 5 in total, with honest stage feedback from finding the best quality to the final result.
- Save as finds the highest quality valid source first, then decodes once and encodes straight into the requested format: PNG, JPEG, WebP, AVIF, GIF, SVG or BMP.
- Honest encoders and labels: the binary content, MIME type and extension of every saved file always match, with a pure JavaScript GIF89a encoder and a 24-bit BMP encoder shipped in the extension.
- Animated WebP and APNG files convert to genuine multi-frame GIFs via WebCodecs, and AVIF support is probed with a real encode so a capable browser is never silently downgraded.
- Copy Image Link copies the actual URL of the image as plain text, resolved in the page so srcset and picture choices match what you see.
- Copy Image copies the actual pixels to the clipboard with a three step fallback chain, so the clipboard never ends up empty, even for hotlink protected images.
- Image Info shows full details including EXIF data (camera, date taken, full size and GPS) for JPEGs that carry it.
- Download queue with concurrency from 1 to 6, real completion tracking, automatic retry once, cancel that also cancels the browser download, retry failed, clear finished and Show in folder.
- The queue survives service worker restarts: pending items re-queue and in-flight browser downloads are adopted, never duplicated.
- Download selected as ZIP packs scan results into one ZIP file with a pure JavaScript writer, capped at 200 files, 50 MB per file and 300 MB in total.
- Smart file names with the original name, site and date templates or custom templates, an optional rename sheet with preview, and an optional ask for file name per download.
- Smart folders that save to one place, by website, by type (Photos, Screenshots, GIFs, Graphics) or by date, with per-site overrides.
- Download history with the last 200 downloads, retention controls, search and clear.

#### Smart quality

- Two quality modes everywhere: Smart, which uses the best verified source, and As shown, which uses exactly what the page displays.
- The Original quality preference skips probing entirely and takes the exact page source.
- Scan-time candidate evidence comes only from currentSrc, src, srcset width hints, picture sources and lazy-load attributes, ranked by measured area; URLs are never invented, guessed or rewritten.

#### Page scanner

- Relevance scoring across rendered and natural dimensions, visibility, document context, CSS classes, URL patterns, repetition and alt text, so interface assets such as logos, icons, tracking pixels, favicons and sprites are filtered out and counted honestly in the footer.
- Broad source coverage: iframes, og:image, image inputs, inline SVG, canvas snapshots, object and embed elements, pseudo-element backgrounds, page blob URLs, video posters, open shadow DOM and lazy-load attributes.
- Scan This Page with depth control (Loaded page or Scroll page), duplicate removal that keeps the largest variant, size, orientation and format filters, text search, sorting, bulk selection and a preview modal.
- The Ctrl+Shift+S shortcut starts a real scan with live progress in the popup; double presses share one in-flight scan, and restricted pages and paused sites get a clear explanation.

#### Screenshots and annotation

- Four capture types (Visible area, Select area, Full page and Capture element) from the popup, the right-click menu, Settings buttons or keyboard shortcuts (Ctrl+Shift+X for Area, Ctrl+Shift+E for Element and Alt+Shift+E to pick an element).
- Full-page capture scrolls and stitches with one shared size rule, per-tile progress, fixed header hiding, abort on tab switch and scroll position restore.
- Built-in annotation editor, on by default, with Pen, Arrow, Rectangle, Circle, Text and Pixelate tools, undo, colors and line widths; each screenshot reuses a single result tab.
- Screenshot JPEG quality defaults to 100%, and screenshots can be copied to the clipboard.

#### Popup and interface

- A single predictable popup router with Home and History views, and Home panes for idle, scanning, results and queue states, with Back navigation.
- A dashboard with live status cards and lists that update in place, with gentle pane transitions.
- Four step onboarding: welcome, core concepts, keyboard shortcuts and a Make it yours step with five curated settings saved live.
- Themes for system, light and dark with a smooth cross-fade, toggle switches, checkboxes and segmented controls, with reduced motion preferences honored throughout.
- Keyboard access throughout, with visible focus states and Esc to cancel pickers.

#### Settings

- Settings in 13 sections (General, Downloads, Quality, File Names, Scanning, Screenshots, Site Preferences, Shortcuts, Folders, Download History, Backup and Reset, About and Privacy) with live save.
- Per-site preferences (Smart, As shown or Paused) honored by the menu, the popup and the shortcuts.
- A Shortcuts page that shows your actual live key bindings with a link to the browser shortcut settings.
- Backup and Reset: export settings to `imgfetch-settings.json`, import with validation, and reset to defaults with confirmation.
- An About section with the logo, the live version and a human readable permission list generated from the manifest.

#### Reliability and performance

- The queue, in-flight captures and scan state survive service worker restarts, and the offscreen document is reaped after 30 seconds idle and never closed mid-job.
- Source probing runs 6 wide with short timeouts and a 3 minute ranked cache; bulk probing is opt-in.
- Thumbnails render at most 6 at a time, and the results grid virtualizes past 360 items.
- Hardened paths: oversized data URLs are skipped gracefully, screenshot files are never mislabeled, ZIP entries are named by real content sniffing, and failures report counts instead of failing silently.

#### Security and privacy

- Local only operation: settings, history and captures never leave your device, with no accounts, no analytics, no telemetry and no remote code.
- Least privilege message routing: senders must be this extension, every message type has an explicit sender allowlist, and the offscreen document verifies its sender.
- Extension fetches block private network URLs (localhost, LAN ranges and IPv6 equivalents) unless the page itself is on that host.
- Network SVGs are sanitized through an allowlist before saving, with scripts, event handlers and javascript: URLs stripped.

#### Brand and testing

- The abstract mark logo, a gradient tile with a minimal landscape mark, regenerated at exact icon sizes (16, 32, 48 and 128, with a 512 master), crisp in both themes.
- More than 6000 unit, contract, fuzz and race checks green at release time, a real browser end-to-end suite, and static checks for the manifest, permissions, remote code, inline scripts and documentation claims.

#### Independent review fixes folded into 1.0.0

- Chrome and Edge zips are built from one tree, and packaging fails if a comparison of the extracted zips finds any difference.
- The validator runs against extracted zips, with project-only files exempt from the zip check.
- The welcome page shows live shortcuts from the browser, handling rebound and unbound keys and Mac symbols.
- Context menu building is serialized with a promise chain, covered by a race test for overlapping builds.
- The activeTab permission was kept because `chrome.tabs.captureVisibleTab` requires it in a real browser.
- The release check script runs every test and writes the test report from real output, with no hand-typed counts.
- All 5 icon sizes are regenerated from the single SVG master, and every silent catch carries a one-line reason.

Copyright (C) 2026 Stillware. ImgFetch is distributed under the GNU General Public License v3 or later; see [LICENSE](LICENSE).

[1.5.2]: https://github.com/stillware/ImgFetch/compare/v1.5.1...v1.5.2
[1.5.1]: https://github.com/stillware/ImgFetch/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/stillware/ImgFetch/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/stillware/ImgFetch/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/stillware/ImgFetch/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/stillware/ImgFetch/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/stillware/ImgFetch/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/stillware/ImgFetch/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/stillware/ImgFetch/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/stillware/ImgFetch/releases/tag/v1.0.0
