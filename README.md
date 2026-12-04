[![Badge Release]][Releases]
[![Badge License]][License file]
[![Badge Issues]][Issues]
[![Badge Stars]][Stargazers]
[![Badge Last commit]][Commits]
[![Badge Manifest]][Manifest file]
[![Badge Edge]][Edge Add-ons]

<p align="center">
<img src="assets/brand/imgfetch-mark-exact.svg" width="96" height="96" alt="ImgFetch logo">
</p>

<h1 align="center">ImgFetch</h1>

<p align="center">Free image downloader and screenshot extension for Chrome and Edge. Bulk download images, save image as PNG, JPG, WebP, AVIF, GIF, SVG or BMP, and take full page screenshots. No accounts, no tracking.</p>

**What it does**

- Finds the real sources behind the images on a page and saves the best one that actually loads.
- Saves one image, a selection, or a whole page of images as single files or one ZIP.
- Takes full page screenshots and captures a visible area, a selected area, or a single element.
- Annotates and crops screenshots in the built-in editor, then saves or copies them.
- Keeps a local download history and a download queue, with no account and nothing sent anywhere.

<p align="center">
<a href="#install">Install</a> ·
<a href="#features">Features</a> ·
<a href="#documentation">Docs</a> ·
<a href="CHANGELOG.md">Changelog</a> ·
<a href="https://github.com/stillware/ImgFetch/issues">Issues</a>
</p>

Applies to: ImgFetch 1.2.1
Last verified: 2026-12-04

**Version 1.2.1**, released on GitHub Releases on 2026-12-04 (tag `v1.2.1`). **Version 1.1.1**, released on GitHub Releases on 2026-10-25 (tag `v1.1.1`). Version 1.1.0 was released on 2026-10-22 and version 1.0.0 on 2026-10-12.

![ImgFetch popup showing scan results over a web page, ready to save images in the best available quality](assets/readme/hero-scan-and-save.png)

## Contents

- [Install](#install)
- [Features](#features)
- [See it in action](#see-it-in-action)
- [Quick start](#quick-start)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Privacy and permissions](#privacy-and-permissions)
- [Supported browsers and languages](#supported-browsers-and-languages)
- [Architecture](#architecture)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Security](#security)
- [Translations](#translations)
- [Release history](#release-history)
- [FAQ](#faq)
- [License](#license)
- [About](#about)

## Install

| Browser                                                                                            | Install from                                                                 | Status                                                                                                                                |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| ![Microsoft Edge](https://github.com/user-attachments/assets/3a7569f8-688b-4eb1-a643-8d0fe173aefe) | [Edge Add-ons][Edge Add-ons]                                                 | Published. Version 1.2.0 is live.                                                                                                     |
| ![Google Chrome](https://github.com/user-attachments/assets/5463ef88-873b-4516-8514-5277664cfde7)  | [Latest release on GitHub](https://github.com/stillware/ImgFetch/releases/latest) | Chrome Web Store listing coming soon. For now, download the ZIP from the latest GitHub release and install it unpacked (steps below). |
| ![Firefox](https://github.com/user-attachments/assets/b0136512-56a5-4856-8c50-4971c957a24f)        | Firefox Add-ons                                                              | Coming soon (Firefox port built in-tree, not released, no store listing)                                                                                                   |
| ![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)                  | [GitHub Releases][Releases]                                                  | Latest: 1.2.1, ZIP download for Chrome                                                                                                |

### Install in Chrome

The Chrome Web Store listing is coming soon. Until then, install ImgFetch in Chrome from the release file:

1. Download the ZIP from the [latest GitHub release][Latest release] and unzip it. The unzipped folder must contain `manifest.json` at the top level.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right corner).
4. Click **Load unpacked** and select the unzipped folder. You can also drag the unzipped folder onto the page.
5. Pin ImgFetch from the extensions menu if you want it on the toolbar.

Chrome may show a developer mode notice for extensions installed this way, and it does not update them automatically. To update, download the newest release and repeat these steps.

### Install in Edge

You can install the official extension directly from the Microsoft Edge Add-ons store.
*Note: The current live listing serves version **1.2.0**.*

### For developers

You can also clone the repository with `git clone https://github.com/stillware/ImgFetch` and load the cloned folder with **Load unpacked** the same way.

## Features

ImgFetch is a free, open-source image downloader and screenshot extension for Google Chrome and Microsoft Edge.
It finds the real sources behind a page image, checks that each source loads, and saves the best valid one.
It never upscales an image and never claims quality it has not verified.

### Scan and download

- Right-click Smart Download saves the best validated source. It never upscales and never invents a better source.
- Scan This Page finds all images across a whole page for preview, filtering and bulk image download.
- Download a selection one by one, or pack it into a single ZIP file.
- Save image as PNG, JPG, WebP, AVIF, GIF, SVG or BMP (for example WebP to PNG or JPG) where the browser supports the format. Quality settings apply per format, and PNG at full quality is lossless.

### Screenshots

- Take a full page screenshot (scrolling capture), or capture the Visible area, a selected Area or a single Element. Long pages are split into balanced parts and reviewed in the Parts overview.

### Editor

- Annotate screenshots with Pen, Arrow, Rectangle, Circle, Text and Pixelate, adjust the frame with the non-destructive Crop tool, then use Undo, Redo, Copy and Save.

### History and queue

- Download history keeps what you saved, with thumbnails, stored only on your device. Clear history removes it.
- Downloads run through a queue, up to 3 at a time, with automatic retry while attempts are left.

### Privacy

- Everything runs on your device. There are no accounts, no analytics, no telemetry and no tracking.

### Languages

- The interface is available in 21 locales covering 19 languages, with a right-to-left layout for Arabic.

## See it in action

<table>
<tr>
<td width="50%"><img src="assets/readme/scan-select-download.png" alt="Scan results with some images selected and the download bar visible" width="400">Download selected images, one by one or as a ZIP.</td>
<td width="50%"><img src="assets/readme/quality-and-formats.png" alt="Quality, format and file name options in Settings" width="400">Choose the format and quality for every save.</td>
</tr>
<tr>
<td width="50%"><img src="assets/readme/screenshot-modes.png" alt="The four screenshot modes in the popup: Visible, Area, Element and Full page" width="400">Four ways to capture any page.</td>
<td width="50%"><img src="assets/readme/fullpage-parts-overview.png" alt="Parts overview page listing the parts of a long full page capture" width="400">Long pages captured in full, split into parts.</td>
</tr>
<tr>
<td width="50%"><img src="assets/readme/editor-crop.png" alt="Screenshot editor with the Crop tool active, dimmed outside the crop rectangle" width="400">Crop freely. The original stays untouched.</td>
<td width="50%"><img src="assets/readme/editor-tools-copy-save.png" alt="Screenshot editor with arrow, text and pixelate annotations and the Copy and Save buttons" width="400">Annotate a capture, then Copy or Save it.</td>
</tr>
<tr>
<td width="50%"><img src="assets/readme/languages-and-settings.png" alt="Settings page with the language picker showing the available locales" width="400">21 locales covering 19 languages.</td>
<td width="50%"><img src="assets/readme/rtl-arabic.png" alt="ImgFetch interface in Arabic with a right-to-left layout" width="400">Arabic uses a full right-to-left layout.</td>
</tr>
<tr>
<td width="50%"><img src="assets/readme/privacy-no-tracking.png" alt="Privacy section in Settings: No accounts. No analytics. No tracking, with what ImgFetch stores and what it never does" width="400">No accounts. No tracking. No remote code.</td>
<td width="50%"><img src="assets/readme/right-click-download.png" alt="Right-click menu showing the ImgFetch submenu and the Save as format list" width="400">Right-click any image to save it.</td>
</tr>
</table>

## Quick start

1. Open a page with images and click the ImgFetch toolbar button to scan the page.
2. Preview the results, filter if needed, and download one image or a selection.
3. Or right-click any image and choose **Smart Download** to save its best source at once.
4. Use the popup screenshot buttons to capture the Visible area, an Area, an Element or the Full page.
5. Annotate or Crop the screenshot in the editor, then choose Save or Copy.

## Keyboard shortcuts

Defaults come from the extension manifest.
You can change them at `chrome://extensions/shortcuts` in Chrome or `edge://extensions/shortcuts` in Edge.
On macOS, use Command instead of Ctrl for the extension shortcuts.

| Command                 | Default key    | Action                                                                       |
| ----------------------- | -------------- | ---------------------------------------------------------------------------- |
| Scan page               | Ctrl+Shift+S   | Scan the page for images                                                     |
| Scan page (alternative) | No default key | Scan the page for images; bind your own key in the browser shortcut settings |
| Capture area            | Ctrl+Shift+X   | Capture a selected Area                                                      |
| Capture element         | Ctrl+Shift+E   | Capture a single Element                                                     |
| Select element          | Alt+Shift+E    | Pick an Element and show its image details                                   |

Editor shortcuts, active in the screenshot editor:

| Shortcut                            | Action                                                        |
| ----------------------------------- | ------------------------------------------------------------- |
| C                                   | Select the Crop tool                                          |
| Ctrl+Z (Cmd+Z on macOS)             | Undo                                                          |
| Ctrl+Y                              | Redo                                                          |
| Ctrl+Shift+Z (Cmd+Shift+Z on macOS) | Redo                                                          |
| Enter                               | Apply a pending crop, or confirm a Text label                 |
| Esc                                 | Cancel a pending crop or a Text label                         |
| Arrow keys                          | Nudge a pending crop by 1 pixel (Shift+arrow keys: 10 pixels) |
| Delete or Backspace                 | Delete the selected Text label                                |

Undo does exactly what the Undo button does, including the crop step in the same history, and it does not fire while you type in the text annotation box, where the browser native text undo keeps working.

## Privacy and permissions

**Privacy at a glance:** no accounts, no analytics, no telemetry and no tracking. No remote code: the extension runs only the code shipped in the package. Your data stays on your device and is never sent anywhere. The full policy is in [PRIVACY.md](PRIVACY.md), and [docs/permissions.md](docs/permissions.md) explains each permission.

- No accounts: ImgFetch has no sign up, no sign in and no user profiles.
- No tracking: there is no analytics, no telemetry, no advertising and no data collection of any kind.
- No remote code: the extension runs only the code shipped in the package and loads no scripts from the network.
- Permissions are used only for the feature they support, such as downloads for saving files, scripting for scanning pages and clipboardWrite for the Copy actions; [docs/permissions.md](docs/permissions.md) lists each one.
- Your data stays on your device: settings, download history and captures are stored locally in your browser and are never sent anywhere by ImgFetch. Each history record also keeps a small preview image, the source link and the download id, all made and stored locally; Clear history removes them. For a direct web download the preview is made by requesting the image once more after download, only to build the small local thumbnail; nothing leaves the device, and turning thumbnails off in Settings, Download history stops those requests.

## Supported browsers and languages

| Browser                 | Support                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| Google Chrome           | Supported; requires Chrome 116 or later                                                   |
| Microsoft Edge          | Supported; Chromium based Edge                                                            |
| Other Chromium browsers | Not officially tested; the extension may load and work                                    |
| Firefox                 | Firefox port built in-tree, not released; no store listing yet |

The interface is available in 21 locales covering 19 languages: English, Spanish, Latin American Spanish, Brazilian Portuguese, French, German, Italian, Dutch, Russian, Ukrainian, Polish, Czech, Turkish, Arabic, Simplified Chinese, Traditional Chinese, Japanese, Korean, Indonesian, Vietnamese and Thai.
Change it under Options, General, Language; the default is Auto, which follows the browser language.
Arabic uses a right-to-left layout.
Translations are AI assisted and have not been reviewed by native speakers; corrections are welcome through an issue or [docs/translating.md](docs/translating.md).

## Architecture

ImgFetch runs entirely on your device. The popup, the options page and the page scripts send messages to one service worker. The worker validates each message, keeps its decision logic in pure core modules, hands heavy jobs to the offscreen document, and uses the browser services to save files and data. The screenshot pages read their captures from IndexedDB.

**How it works:** you scan a page or right-click an image, the service worker validates the request and asks the page scanner for the best source that actually loads, and the browser saves the file. Screenshots are captured the same way and stored on your device until you edit, save, or copy them. The picture below shows the parts and how they talk to each other; the classroom version with talk tracks is in [docs/presentation-diagrams.md](docs/presentation-diagrams.md).

![Component diagram of ImgFetch: the popup, options page, page scanner, service worker, core logic, offscreen document, and browser services](docs/diagrams/component-diagram.png)

```mermaid
%%{init: {"flowchart": {"curve":"basis","nodeSpacing":24,"rankSpacing":56,"padding":14}, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#7e7e7e","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
flowchart LR
    user(["<b>User</b>"])

    subgraph g_ui["Interface"]
        popup["<b>Popup</b><br/>popup.js"]
        options["<b>Options</b><br/>options.js"]
    end

    subgraph g_page["Inside the web page"]
        scanner["<b>Page scanner</b><br/>scanner.js"]
        overlay["<b>Area and Element picker</b><br/>overlay.js"]
    end

    subgraph g_shots["Screenshot pages"]
        capture["<b>Capture page</b><br/>capture.js"]
        parts["<b>Parts overview</b><br/>parts.js"]
        annotate["<b>Editor</b><br/>annotate.js"]
        captureio["<b>Capture access</b><br/>capture-io.js"]
        copyshot["<b>Copy screenshot</b><br/>copy-shot.js"]
    end

    sw{{"<b>Service worker</b><br/>service-worker.js<br/>validates every message,<br/>routes all work"}}

    subgraph g_core["Core logic (pure, no chrome.* calls)"]
        rules["<b>Rules and safety</b><br/>validation.js, urls.js,<br/>filenames.js"]
        state["<b>Queue, settings, history</b><br/>queue.js, settings.js,<br/>history.js"]
        plan["<b>Capture planning</b><br/>fullpage-capture.js,<br/>capture-storage.js"]
    end

    subgraph g_off["Offscreen document"]
        offscreen["<b>Heavy work</b><br/>format conversion, SVG,<br/>ZIP (zip.js), stitching,<br/>clipboard<br/>offscreen.js"]
    end

    subgraph g_browser["Browser services"]
        downloads["<b>Downloads API</b><br/>saves files"]
        storage[("<b>Browser storage</b><br/>settings, history")]
        idb[("<b>IndexedDB</b><br/>captures, idb.js")]
    end

    user -->|"scans"| popup
    user -->|"settings"| options
    user -->|"browses"| scanner
    user -->|"captures"| capture

    popup -->|"messages"| sw
    options -->|"messages"| sw
    scanner <-->|"sources"| sw
    overlay -->|"area"| sw
    scanner --- overlay
    parts -->|"save"| sw

    sw -->|"validates"| rules
    sw -->|"tracks"| state
    sw -->|"plans"| plan
    sw -->|"convert, ZIP"| offscreen
    sw -->|"downloads"| downloads
    sw -->|"persists"| storage
    sw -->|"captures"| idb

    capture -->|"reads"| captureio
    parts -->|"reads"| captureio
    annotate -->|"reads"| captureio
    captureio -.->|"loads"| idb
    parts -->|"editor"| annotate
    annotate -->|"Copy"| copyshot

    classDef actor fill:#eef0ff,stroke:#5b50e6,stroke-width:2px,color:#171a2e
    classDef ui fill:#e0e7ff,stroke:#5457f3,stroke-width:1.5px,color:#171a2e
    classDef page fill:#dbeafe,stroke:#3d6cf9,stroke-width:1.5px,color:#171a2e
    classDef brain fill:#ddd6fe,stroke:#6d28d9,stroke-width:3px,color:#171a2e
    classDef pure fill:#f3e8ff,stroke:#a855f7,stroke-width:1.5px,color:#171a2e
    classDef work fill:#cffafe,stroke:#0891b2,stroke-width:1.5px,color:#171a2e
    classDef shot fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#171a2e
    classDef store fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#171a2e

    class user actor
    class popup,options ui
    class scanner,overlay page
    class sw brain
    class rules,state,plan pure
    class offscreen work
    class capture,parts,annotate,captureio,copyshot shot
    class downloads,storage,idb store

    style g_ui fill:none,stroke:#5457f3,stroke-width:1.5px,stroke-dasharray:6 4
    style g_page fill:none,stroke:#3d6cf9,stroke-width:1.5px,stroke-dasharray:6 4
    style g_core fill:none,stroke:#a855f7,stroke-width:1.5px,stroke-dasharray:6 4
    style g_off fill:none,stroke:#0891b2,stroke-width:1.5px,stroke-dasharray:6 4
    style g_shots fill:none,stroke:#16a34a,stroke-width:1.5px,stroke-dasharray:6 4
    style g_browser fill:none,stroke:#d97706,stroke-width:1.5px,stroke-dasharray:6 4

    linkStyle default stroke:#6c63ff,stroke-width:1.5px
```

Solid arrows are messages and calls. Dotted arrows are direct reads.

### How one image download flows

| Step | What happens |
| --- | --- |
| 1 | You select an image in the popup (or use the right-click menu) and start a download. |
| 2 | The popup sends a message. The service worker checks the message and its sender with `validation.js` before it acts. |
| 3 | The worker asks the page scanner for the ranked, validated sources of that image and gets the best one first. |
| 4 | If you chose another format, the offscreen document converts the image, or builds the ZIP with `zip.js`. |
| 5 | The worker starts the download through the browser Downloads API with a safe file name from `filenames.js`. |
| 6 | When the download completes, the worker writes a history record (file name, source host, format, size, and a small preview, plus the source link and the download id) and keeps the queue state in browser storage. The preview is made from image data already in memory for screenshots, captures and data: downloads; for a direct web download the worker requests the image once more after it finishes, one request, through the thumbnail queue. |

Screenshots follow the same pattern. The picker returns the area or element you chose, the worker captures the page and stores the result in IndexedDB, and the screenshot pages (Capture, Parts overview, Editor) read it from there through `capture-io.js`.

### What the colors mean

| Color | Layer | Folders |
| --- | --- | --- |
| Indigo | What you see and click | `popup/`, `options/` |
| Blue | Runs inside the web page | `content/` |
| Violet (hexagon) | Decides and routes | `background/service-worker.js` |
| Purple | Pure logic, tested without a browser | `core/` |
| Cyan | Heavy work off the worker | `offscreen/` |
| Green | Screenshot result pages | `pages/`, `shared/` |
| Amber | Browser services and storage | Downloads API, browser storage, IndexedDB |

### Design rules

1. **Pure core, thin edges.** Decision logic lives in `core/` with no `chrome.*` calls, so Node unit tests run it directly.
2. **Validate, then route.** Every runtime message is checked before the service worker acts on it.
3. **Fail closed.** Unknown message types, unknown senders and malformed payloads are denied, never guessed at.
4. **No remote code and no build step.** The extension ships plain JavaScript, HTML and CSS.

For the full component list, message protocol and sequence diagrams, see [docs/architecture.md](docs/architecture.md).

## Documentation

Root documents:

- [CHANGELOG.md](CHANGELOG.md): what changed in each version.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to set up, test and submit changes.
- [SECURITY.md](SECURITY.md): how to report a vulnerability.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): the standard expected in project spaces.
- [PRIVACY.md](PRIVACY.md): the full privacy policy.
- [TERMS.md](TERMS.md): terms of use.

Guides and references in `docs/`:

| Document | What it covers |
| --- | --- |
| [User guide](docs/user-guide.md) | Task based guide for every feature. |
| [Architecture](docs/architecture.md) | Components, messages, storage and design. |
| [Presentation diagrams](docs/presentation-diagrams.md) | Simplified UML style diagrams for a classroom presentation. |
| [Security model](docs/security-model.md) | Threat model and mitigations. |
| [Build](docs/build.md) | How to build, check and package the extension. |
| [Contributing](CONTRIBUTING.md) | How to set up, test and submit changes. |

More in `docs/`:

- [docs/README.md](docs/README.md): the documentation index with reading paths.
- [docs/project-structure.md](docs/project-structure.md): annotated file tree and naming rules.
- [docs/permissions.md](docs/permissions.md): every permission, why it exists and what happens without it.
- [docs/limitations.md](docs/limitations.md): known limits, reasons and workarounds.
- [docs/performance.md](docs/performance.md): measured performance and design notes.
- [docs/translating.md](docs/translating.md): how translations are organized and how to add one.
- [docs/glossary.md](docs/glossary.md): short definitions of terms used in the code and docs.
- [docs/tests/README.md](docs/tests/README.md): test suites, how to run them and what they cover.
- [docs/tests/manual-test-checklist.md](docs/tests/manual-test-checklist.md): checks that need a human and a real browser.
- [docs/decisions/README.md](docs/decisions/README.md): index of architecture decision records.
- [docs/history/README.md](docs/history/README.md): index of historical build records.
- [store-assets/store-listing.md](store-assets/store-listing.md): store listing text and the pre-submission checklist.

The code is split by role: `background/` holds the service worker, `content/` holds the page scanner and overlay, `core/` holds pure logic modules, `offscreen/` holds the hidden document used for conversion and stitching, and `popup/`, `options/` and `pages/` hold the user interface.
Shared interface code lives in `shared/`, tests in `tests/` and build tooling in `scripts/`.
The GitHub Pages landing page (`index.html`, `404.html`, `assets/css/style.css`, `assets/js/main.js` and the images under `assets/img/`) lives at the repository root because Pages serves the root; it is not part of the extension and is excluded from the store zips.
The full annotated tree is in [docs/project-structure.md](docs/project-structure.md).

## Contributing

Contributions are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md) and open an issue before large changes so the approach can be agreed first.
Run the test suites and `scripts/validate.py` before opening a pull request.
Project spaces follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

To report a security problem, follow [SECURITY.md](SECURITY.md) and use GitHub private vulnerability reporting rather than a public issue.

## Translations

Translations live in `_locales/`, one folder per locale. See [docs/translating.md](docs/translating.md) for how to add or fix a language, and run `node scripts/check-i18n.mjs` before submitting.

## Release history

- **1.2.1, 2026-12-04:** the current release. Popup scan summary, full page capture and conversion fixes. See [CHANGELOG.md](CHANGELOG.md).
- **1.2.0, 2026-11-29:** the previous release. Complete UI redesign. See [CHANGELOG.md](CHANGELOG.md).
- **1.1.1, 2026-10-25:** the previous release. Link fixes and a short README inside the ZIP. See [CHANGELOG.md](CHANGELOG.md).
- **1.1.0, 2026-10-22:** the previous release. See [CHANGELOG.md](CHANGELOG.md) for what changed and [GitHub Releases][Releases] for the downloads.
- **1.0.0, 2026-10-12:** the first public release.

## FAQ

**1. Is ImgFetch free?** 

Yes. ImgFetch is free software under the GNU General Public License v3 or later, with no paid tier and no accounts.

**2. Does it upload my images anywhere?**

No. Downloads, conversions and captures happen on your device.
The only network requests are the ones needed to fetch images you chose to save.

**3. Why is the Chrome Web Store listing coming soon?**

The Chrome Web Store listing is not live yet; until it is, install 1.2.1 from GitHub Releases as described under [Install](#install).

**4. Why is AVIF sometimes unavailable?**

AVIF encoding depends on the browser, and ImgFetch offers it only when a real encode test succeeds.
When AVIF is not available, the popup hides or disables the AVIF option, and a Smart Download that asked for AVIF saves a PNG instead and shows the notice "AVIF encoding is not available in this browser. A PNG was saved instead."

**5. Why does a copied screenshot not appear in Windows clipboard history?**

On Windows, clipboard history (Win+V) does not show images above roughly 4 MB.
The copy still worked: paste it with Ctrl+V into Paint, a document or a chat.
ImgFetch shows a short note in the editor for large images on Windows, and a longer copy toast for very large copies, so this limit does not look like a failed copy.

**6. What happens when a full page is too long for one screenshot?**

The capture is split into balanced parts, each up to 16384 pixels per side and 268,435,456 pixels in area, stored on your device.
When the capture finishes, one Parts overview page opens where you can review each part and Edit, Save, Copy or Discard it, or Save all parts at once.
Parts already finished are kept if you stop the capture or switch tabs.

**7. How does Crop work in the editor?**

Crop is non-destructive: the original image and your annotations are never modified, and the crop rectangle is stored alongside them in the same Undo and Redo history.
Drag the rectangle, resize it with its 8 handles, nudge it with the arrow keys, then apply it with Enter.
Save and Copy export exactly the cropped region at full quality.

## License

ImgFetch is free software: you can redistribute it and modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
See [LICENSE](LICENSE) for the full text.

Third-party parts bundled with the interface: the Inter typeface, licensed under the SIL Open Font License 1.1 (see `shared/assets/INTER-OFL-1.1.txt`), and the Lucide icon set, licensed under the ISC License (see `shared/assets/LUCIDE-ISC.txt`). Both ship locally with the extension; nothing is fetched from the network.

The GPL covers the source code. It does not grant the right to use the ImgFetch name or logo as branding for a modified version. See [TRADEMARK.md](TRADEMARK.md).

Official sources: this repository, its [GitHub Releases][Releases] and the [Microsoft Edge Add-ons][Edge Add-ons] listing. A copy that uses the ImgFetch name from anywhere else is not official.

## About

ImgFetch is free and open source software with no accounts, no tracking and all processing on your device. Copyright (C) 2026 ImgFetch Developer.

<!--------------------------------------------------------------------------->

<!--------------------------------- Stores ---------------------------------->

<!--------------------------------- Project --------------------------------->

[Badge Release]: https://img.shields.io/github/v/release/stillware/ImgFetch
[Badge License]: https://img.shields.io/badge/License-GPLv3-blue.svg
[Badge Issues]: https://img.shields.io/github/issues/stillware/ImgFetch
[Badge Stars]: https://img.shields.io/github/stars/stillware/ImgFetch
[Badge Last commit]: https://img.shields.io/github/last-commit/stillware/ImgFetch
[Badge Manifest]: https://img.shields.io/badge/Manifest-V3-blue
[Badge Edge]: https://img.shields.io/badge/Edge_Add--ons-available-0078D7?logo=microsoftedge&logoColor=white
[Edge Add-ons]: https://microsoftedge.microsoft.com/addons/detail/obblfdlgliblmpngaidjianbkahcplea
[Releases]: https://github.com/stillware/ImgFetch/releases
[Latest release]: https://github.com/stillware/ImgFetch/releases/latest
[License file]: LICENSE
[Manifest file]: manifest.json
[Issues]: https://github.com/stillware/ImgFetch/issues
[Stargazers]: https://github.com/stillware/ImgFetch/stargazers
[Commits]: https://github.com/stillware/ImgFetch/commits/main
