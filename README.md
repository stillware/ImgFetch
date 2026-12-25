[![Badge Release]][Releases]
[![Badge License]][License file]
[![Badge Issues]][Issues]
[![Badge Stars]][Stargazers]
[![Badge Last commit]][Commits]
[![Badge Manifest]][Manifest file]
[![Badge Edge]][Edge Add-ons]

<p align="center">
<img src="icons/icon-128.png" width="96" height="96" alt="ImgFetch logo">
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

Applies to: ImgFetch 1.5.1
Last verified: 2026-12-25

**Version 1.5.1** (2026-12-20) is the current release, live on [Microsoft Edge Add-ons][Edge Add-ons] and [GitHub Releases][Releases]. Earlier versions are under [Release history](#release-history).

![The ImgFetch scan results popup over a web page, ready to save images in the best available quality](assets/readme/hero-scan-and-save.png?v=1.5.1)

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
- [Support](#support)
- [Contributing](#contributing)
- [Security](#security)
- [Translations](#translations)
- [Release history](#release-history)
- [FAQ](#faq)
- [License](#license)

## Install

| Browser                                                                                            | Install from                                                                 | Status                                                                                                                                |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| ![Microsoft Edge](https://github.com/user-attachments/assets/3a7569f8-688b-4eb1-a643-8d0fe173aefe) | [Edge Add-ons][Edge Add-ons]                                                 | Published. Version 1.5.1 is live.                                                                                                     |
| ![Google Chrome](https://github.com/user-attachments/assets/5463ef88-873b-4516-8514-5277664cfde7)  | [Latest release on GitHub](https://github.com/stillware/ImgFetch/releases/latest) | Chrome Web Store listing coming soon. For now, download the ZIP from the latest GitHub release and install it unpacked (steps below). |
| ![Firefox](https://github.com/user-attachments/assets/b0136512-56a5-4856-8c50-4971c957a24f)        | Firefox Add-ons                                                              | Coming soon (Firefox port built in-tree, not released, no store listing)                                                                                                   |
| ![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)                  | [GitHub Releases][Releases]                                                  | Latest: 1.5.1, ZIP download for Chrome                                                                                                |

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

### For developers

You can also clone the repository with `git clone https://github.com/stillware/ImgFetch` and load the cloned folder with **Load unpacked** the same way.

## Features

ImgFetch finds the real sources behind a page image, checks that each source loads, and saves the best valid one.
It never upscales an image and never claims quality it has not verified.

### Scan and download

- Right-click Smart Download saves the best validated source. It never upscales and never invents a better source.
- Scan Page for Images finds all images across a whole page for preview, filtering and bulk image download. The scan results popup keeps its toolbar and filters and its action bar in view while you scroll, gives the results grid more room, and shows the download count. Small and interface images are filtered out more reliably, so the grid stays focused on the page's real images.
- Download a selection one by one, or pack it into a single ZIP file.
- Save Image As keeps the original format, or converts to PNG, JPG, WebP, AVIF, GIF, SVG or BMP (for example WebP to PNG or JPG) where the browser supports the format. Quality settings apply per format, and PNG at full quality is lossless.

### Screenshots

- Take a full page screenshot (scrolling capture), or capture the Visible area, a selected Area or a single Element. Long pages are split into balanced parts and reviewed in the Parts overview.

### Editor

- Annotate screenshots with Pen, Arrow, Rectangle, Circle, Text and Pixelate, adjust the frame with the non-destructive Crop tool, then use Undo, Redo, Copy and Save.

### History and queue

- Download history keeps what you saved, with thumbnails, stored only on your device. Clear history removes it. If a downloaded file was moved or deleted, History Open and Show in folder say so clearly.
- Reopening the popup restores the view you last chose, so going Home and closing the popup reopens on Home instead of forcing the scan results.
- Downloads run through a queue, up to 3 at a time, with automatic retry while attempts are left.

### Privacy

- Everything runs on your device. There are no accounts, no analytics, no telemetry and no tracking.

### Languages

- The interface is available in 21 locales covering 19 languages, with a right-to-left layout for Arabic.

## See it in action

<table>
<tr>
<td width="50%"><img src="assets/readme/scan-select-download.png?v=1.5.1" alt="Scan results in the redesigned popup with 16 images selected, sticky filters above the grid and the Download 16 images action bar below it" width="400">Download selected images, one by one or as a ZIP.</td>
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
<td width="50%"><img src="assets/readme/rtl-arabic.png?v=1.5.1" alt="ImgFetch interface in Arabic with a right-to-left layout" width="400">Arabic uses a full right-to-left layout.</td>
</tr>
<tr>
<td width="50%"><img src="assets/readme/privacy-no-tracking.png" alt="Privacy section in Settings: No accounts. No analytics. No tracking, with what ImgFetch stores and what it never does" width="400">No accounts. No tracking. No remote code.</td>
<td width="50%"><img src="assets/readme/right-click-download.png" alt="Right-click menu showing the ImgFetch submenu and the Save Image As format list" width="400">Right-click any image to save it.</td>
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

No accounts, no analytics, no telemetry, no tracking, and no remote code: the extension runs only the code shipped in the package. The full policy is in [PRIVACY.md](PRIVACY.md), and [docs/permissions.md](docs/permissions.md) explains each permission and what it is for.

Settings, download history and captures are stored locally in your browser. Each history record keeps a small preview image in IndexedDB, plus the source link and the download id; Clear history removes all of it. For a direct web download, the preview is made by requesting the image once more after the download finishes. If that request is refused for an image on the same site as the page it came from, it is retried once with that site's cookies, the way the page itself loaded it. An image from a different site never gets cookies. Turning thumbnails off in Settings, Download history stops these requests.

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

**How it works:** you scan a page or right-click an image, the service worker validates the request and asks the page scanner for the best source that actually loads, and the browser saves the file. Screenshots are captured the same way and stored on your device until you edit, save, or copy them.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
%% ImgFetch architecture overview
%% Hand maintained. Keep in step with docs/architecture.md.
flowchart TD

    subgraph discovery["Find and choose"]
        direction TB
        scanner["Image scanner<br/>content/scanner.js"]
        picker["Area and element picker<br/>content/overlay.js"]
        popup["Popup<br/>popup/popup.js"]
    end

    subgraph worker["Background worker"]
        direction TB
        service["Service worker<br/>background/service-worker.js"]
        queue["Download queue<br/>core/queue.js"]
        history["History records<br/>core/history.js"]
        settings["Settings<br/>core/settings.js"]
    end

    subgraph shots["Screenshots"]
        direction TB
        planner["Full page planner<br/>core/fullpage-capture.js"]
        store_rules["Capture storage rules<br/>core/capture-storage.js"]
        database[("Capture store<br/>background/idb.js")]
        parts["Parts overview<br/>pages/parts.js"]
        editor["Screenshot editor<br/>pages/annotate.js"]
        capture_page["Capture preview<br/>pages/capture.js"]
        capture_access["Capture reader<br/>shared/capture-io.js"]
        copy_shot["Copy to clipboard<br/>shared/copy-shot.js"]
    end

    subgraph logic["Pure logic and heavy work"]
        direction TB
        guard["Message guard<br/>core/validation.js"]
        url_rules["URL rules<br/>core/urls.js"]
        naming["File naming<br/>core/filenames.js"]
        offscreen["Convert and pack<br/>offscreen/offscreen.js"]
        zipper["ZIP builder<br/>core/zip.js"]
    end

    person(("You"))
    webpage["Web page"]
    downloads["Browser downloads"]

    person e_scan@-->|"scan a page"| webpage
    webpage -->|"image candidates"| scanner
    scanner -->|"ranked results"| popup
    person -->|"pick an area"| picker
    person -->|"choose and save"| popup
    popup e_msg@-.->|"checked messages"| service
    service -->|"verify sender and payload"| guard
    service -->|"apply URL rules"| url_rules
    service -->|"build safe names"| naming
    service -->|"queue the work"| queue
    service -->|"read preferences"| settings
    service -->|"record finished saves"| history
    service e_save@-->|"save files"| downloads
    service -.->|"convert formats"| offscreen
    offscreen -.->|"pack a ZIP"| zipper
    person e_shot@-->|"take a screenshot"| service
    service -->|"plan the capture"| planner
    planner -.->|"size and prune"| store_rules
    service -.->|"keep captures on device"| database
    database -->|"capture records"| parts
    parts -->|"read a part"| capture_access
    parts -->|"edit a part"| editor
    capture_page -->|"read the capture"| capture_access
    editor -->|"read the capture"| capture_access
    editor -->|"copy the result"| copy_shot
    copy_shot -.->|"image on clipboard"| person

    click scanner "https://github.com/stillware/ImgFetch/blob/main/content/scanner.js"
    click picker "https://github.com/stillware/ImgFetch/blob/main/content/overlay.js"
    click popup "https://github.com/stillware/ImgFetch/blob/main/popup/popup.js"
    click service "https://github.com/stillware/ImgFetch/blob/main/background/service-worker.js"
    click queue "https://github.com/stillware/ImgFetch/blob/main/core/queue.js"
    click history "https://github.com/stillware/ImgFetch/blob/main/core/history.js"
    click settings "https://github.com/stillware/ImgFetch/blob/main/core/settings.js"
    click planner "https://github.com/stillware/ImgFetch/blob/main/core/fullpage-capture.js"
    click store_rules "https://github.com/stillware/ImgFetch/blob/main/core/capture-storage.js"
    click database "https://github.com/stillware/ImgFetch/blob/main/background/idb.js"
    click parts "https://github.com/stillware/ImgFetch/blob/main/pages/parts.js"
    click editor "https://github.com/stillware/ImgFetch/blob/main/pages/annotate.js"
    click capture_page "https://github.com/stillware/ImgFetch/blob/main/pages/capture.js"
    click capture_access "https://github.com/stillware/ImgFetch/blob/main/shared/capture-io.js"
    click copy_shot "https://github.com/stillware/ImgFetch/blob/main/shared/copy-shot.js"
    click guard "https://github.com/stillware/ImgFetch/blob/main/core/validation.js"
    click url_rules "https://github.com/stillware/ImgFetch/blob/main/core/urls.js"
    click naming "https://github.com/stillware/ImgFetch/blob/main/core/filenames.js"
    click offscreen "https://github.com/stillware/ImgFetch/blob/main/offscreen/offscreen.js"
    click zipper "https://github.com/stillware/ImgFetch/blob/main/core/zip.js"

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    class scanner,picker,popup entry
    class service,queue,history,settings brain
    class planner,store_rules,database,parts,editor,capture_page,capture_access,copy_shot shot
    class guard,url_rules,naming,offscreen,zipper pure
    class person,webpage,downloads outside

    e_scan@{ animation: fast }
    e_msg@{ animation: fast }
    e_save@{ animation: fast }
    e_shot@{ animation: fast }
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

### Design rules

1. **Pure core, thin edges.** Decision logic lives in `core/` with no `chrome.*` calls, so Node unit tests run it directly.
2. **Validate, then route.** Every runtime message is checked before the service worker acts on it.
3. **Fail closed.** Unknown message types, unknown senders and malformed payloads are denied, never guessed at.
4. **No remote code and no build step.** The extension ships plain JavaScript, HTML and CSS.

For the full component list, message protocol and sequence diagrams, see [docs/architecture.md](docs/architecture.md).

## Documentation

| Document | What it covers |
| --- | --- |
| [User guide](docs/user-guide.md) | Task based guide for every feature |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each version |
| [PRIVACY.md](PRIVACY.md) | The full privacy policy |
| [docs/permissions.md](docs/permissions.md) | Every permission, why it exists, and what happens without it |
| [docs/limitations.md](docs/limitations.md) | Known limits, reasons and workarounds |
| [Architecture](docs/architecture.md) | Components, messages, storage and design |
| [docs/project-structure.md](docs/project-structure.md) | Annotated file tree and naming rules |
| [Build](docs/build.md) | How to build, check and package the extension |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to set up, test and submit changes |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability |
| [docs/translating.md](docs/translating.md) | How translations are organized and how to add one |
| [TERMS.md](TERMS.md) and [TRADEMARK.md](TRADEMARK.md) | Terms of use, and the rules for the ImgFetch name and logo |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | The standard expected in project spaces |

[docs/README.md](docs/README.md) indexes the rest, including performance notes, the glossary, architecture decision records and historical build records.

The code is split by role: `background/` holds the service worker, `content/` the page scanner and overlay, `core/` pure logic modules, `offscreen/` the hidden document used for conversion and stitching, and `popup/`, `options/` and `pages/` the user interface. Shared interface code lives in `shared/`, tests in `tests/`.
The GitHub Pages landing page (`index.html`, `404.html`, `assets/css/style.css`, `assets/js/main.js` and the images under `assets/img/`) sits at the repository root because Pages serves the root. It is not part of the extension and is excluded from the store zips. The page is plain static HTML, CSS and JavaScript with no build step and no remote fonts or scripts (Inter is embedded in the stylesheet), a light and dark theme that follows the system setting until the visitor chooses one, and motion that rests under `prefers-reduced-motion`.

## Support

Found a bug or a page where ImgFetch does not work as expected? Open an [issue](https://github.com/stillware/ImgFetch/issues) and include your browser, the ImgFetch version, and the kind of page you were on. Please do not include private images, screenshots, or personal information in a public issue.

For a security problem, do not open a public issue: follow [SECURITY.md](SECURITY.md) and use GitHub private vulnerability reporting.

If ImgFetch saves you time, starring this repository helps other people find it.

## Contributing

Contributions are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md) and open an issue before large changes so the approach can be agreed first.
Run the test suites before opening a pull request.
Project spaces follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

To report a security problem, follow [SECURITY.md](SECURITY.md) and use GitHub private vulnerability reporting rather than a public issue.

## Translations

Translations live in `_locales/`, one folder per locale. See [docs/translating.md](docs/translating.md) for how to add or fix a language.

## Release history

- **1.5.1, 2026-12-20:** current release, live on Microsoft Edge Add-ons and GitHub Releases. Screenshots now work on every site: the all-sites permission screenshot capture needs is requested as an optional permission when you click a screenshot button, never at install, and a declined permission now gets a clear refusal message.
- **1.5.0, 2026-12-18:** A premium clean polish across the whole extension (popup home and results, Settings, editor, capture, parts, view, welcome, info and rename pages, and the on-page overlay) with consistent buttons, icons, radii, shadows and theme colours, no purple glow, and calm surface stat cards in the scan results; layouts and behaviour unchanged. Reopening the popup restores the view you last chose, and History Open and Show in folder now report clearly when a downloaded file was moved or deleted.
- **1.4.0, 2026-12-16:** Redesigned scan results popup with a sticky toolbar and filters, a sticky action bar, more room for the results grid and a visible download count; history thumbnails fixed; clearer shortcut messages on restricted pages; more reliable Open Original; better filtering of small and interface images; a polished scan animation; a Website section in Settings; and a Sponsor entry marked Coming soon.
- **1.3.0, 2026-12-13:** one flat right-click menu with Save Image As as the only submenu, a new Original format entry, clearer menu labels, and site preferences moved into Settings.
- **1.2.1, 2026-12-04:** popup scan summary, full page capture and conversion fixes.
- **1.2.0, 2026-11-29:** complete UI redesign.
- **1.1.1, 2026-10-25:** link fixes and a short README inside the ZIP.
- **1.1.0, 2026-10-22:** see the changelog for what changed.
- **1.0.0, 2026-10-12:** first public release.

Full notes for every version are in [CHANGELOG.md](CHANGELOG.md); downloads are on [GitHub Releases][Releases].

## FAQ

**1. Is ImgFetch free?**

Yes. ImgFetch is free software under the GNU General Public License v3 or later, with no paid tier and no accounts.

**2. Does it upload my images anywhere?**

No. Downloads, conversions and captures happen on your device.
The only network requests are the ones needed to fetch images you chose to save.

**3. Why is the Chrome Web Store listing coming soon?**

The Chrome Web Store listing is not live yet; until it is, install 1.5.1 from GitHub Releases as described under [Install](#install).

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

Copyright (C) 2026 Stillware.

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
