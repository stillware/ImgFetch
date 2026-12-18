# ImgFetch Architecture

How ImgFetch is structured, how its parts communicate, and where each responsibility lives.

Applies to: ImgFetch 1.5.0
Last verified: 2026-12-16

## Purpose and scope

This document describes the architecture of the ImgFetch extension as shipped in version 1.4.0.
It covers the runtime components, the message protocol, storage, security boundaries, and performance design.
It does not cover usage instructions, which live in [the user guide](user-guide.md).
Permission justifications live in [the permissions document](permissions.md).

## System context

ImgFetch is a Manifest V3 browser extension for Google Chrome and Microsoft Edge.
It runs entirely on the user device and needs no account, no server, and no network service of its own.
The only network activity is fetching image bytes and page resources that the user asked to save or convert.
The browser supplies the platform APIs: downloads, storage, scripting, context menus, notifications, and tab capture.
Web pages are untrusted input: the extension reads image data from them but never executes page code in its own context.

Design principles:

1. Pure core, thin edges. Decision logic lives in `core/` as functions with no `chrome.*` dependency, so Node unit tests can run it directly.
2. Validate, then route. Every runtime message is checked in `core/validation.js` before the service worker acts on it.
3. Fail closed. Unknown message types, unknown senders, and malformed payloads are denied, never guessed at.
4. No remote code and no build step. The extension ships plain JavaScript, HTML, and CSS that load unpacked without tooling.

## Component overview

| Component | Path | Responsibility |
|---|---|---|
| Service worker | `background/service-worker.js` | Context menus, message routing, download queue, screenshots, history writes, offscreen lifecycle |
| IndexedDB helper | `background/idb.js` | Promise based wrapper over the `imgfetch` IndexedDB database and its `captures` store |
| Content script, scanner | `content/scanner.js` | Collects page images, probes candidate sources, ranks them, reports scan progress |
| Content script, overlay | `content/overlay.js` | Full screen Area selector and Element picker, returns device pixel rectangles |
| Offscreen document | `offscreen/offscreen.js`, `offscreen/offscreen.html` | Format conversion, SVG sanitizing, ZIP building, stitching, clipboard writes, Blob handling |
| Popup | `popup/popup.js`, `popup/popup.html` | Scan results, filters, preview, download queue view, history view, capture controls and progress row |
| Options page | `options/options.js`, `options/options.html` | Settings editor with autosave, reached through `options_page` in the manifest |
| Page, Welcome | `pages/welcome.html`, `pages/welcome.js` | First run onboarding |
| Page, Capture | `pages/capture.html`, `pages/capture.js` | Single screenshot preview and save actions |
| Page, Annotate | `pages/annotate.html`, `pages/annotate.js` | Screenshot editor with Pen, Arrow, Rectangle, Circle, Text, Pixelate, and Crop, plus Undo (Ctrl+Z, Cmd+Z on macOS) and Redo (Ctrl+Y, Ctrl+Shift+Z, Cmd+Shift+Z on macOS) |
| Page, Parts overview | `pages/parts.html`, `pages/parts.js` | One card per part of a multi part Full page capture, with Edit, Save, Copy, Discard, Save all, and Discard all |
| Page, Info | `pages/info.html`, `pages/info.js` | Image details and per image actions |
| Page, Rename | `pages/rename.html`, `pages/rename.js` | Ask for filename sheet shown before a save when that setting is on |
| Shared modules | `shared/` | Design system, messaging and theme helpers, localization loader, capture reading, Copy helper, undo stack, platform detection |
| Core modules | `core/` | Pure logic: URLs, filenames, settings, validation, queue, history, capture planning, crop geometry, and format helpers |
| Background helper | `background/idb.js` | See the service worker rows above: this module is the only IndexedDB access point for the worker |

The scanner and overlay are called content scripts here, but the manifest declares no content scripts: the service worker injects `content/scanner.js` and `content/overlay.js` per action with `chrome.scripting.executeScript`, so they run only when a scan or a capture starts.

Shared modules in detail:

| Module | Responsibility |
|---|---|
| `shared/ui.css` | Design system with light and dark themes |
| `shared/ui.js` | Theme handling, toast notices, messaging helpers |
| `shared/i18n.js` | Custom localization loader, locale list, fallback and plural rules |
| `shared/capture-io.js` | Reads capture records from IndexedDB for result pages, polls while a record is pending |
| `shared/copy-shot.js` | Copy action for screenshots, async clipboard at full resolution with no downscale fallback |
| `shared/undo-redo.js` | Undo and redo stack used by the editor, carries strokes and crop together |
| `shared/platform.js` | Platform detection and the large copy rule behind the Windows clipboard history note |

Core modules in detail:

| Module | Responsibility |
|---|---|
| `core/urls.js` | URL normalization, host rules, private network guard, redirect block check |
| `core/filenames.js` | Safe filename building and traversal proof download paths |
| `core/filters.js` | Search, filter, and sort for scan results |
| `core/settings.js` | Settings schema, defaults, normalization, per site quality mode |
| `core/validation.js` | Message types, sender rules, payload validation, friendly error mapping |
| `core/queue.js` | Download queue with concurrency, retry, and cancel |
| `core/queue-persist.js` | Throttled and immediate queue persistence |
| `core/history.js` | Download history records, pruning, and grouping |
| `core/dedupe.js` | Scan result deduplication |
| `core/exif.js` | EXIF parsing for orientation and GPS |
| `core/export.js` | Format conversion planning and quality resolution |
| `core/gif.js` | Pure JavaScript GIF encoder |
| `core/png-quantize.js` | PNG color reduction used only on the explicit quality path |
| `core/zip.js` | Part based ZIP builder |
| `core/zip-accum.js` | Chunked ZIP accumulator with abort and a two minute time limit |
| `core/fullpage-capture.js` | Full page part planner: balanced parts, tile layout, growth handling |
| `core/capture-decision.js` | Capture mode decision logic for scroll target selection |
| `core/capture-storage.js` | Capture record byte accounting and group aware pruning rules |
| `core/clipboard-image.js` | Copy size planner: full image at full resolution, or the visible part at full resolution when past the clipboard-safe size |
| `core/crop-image.js` | Lossless in worker crop for Area and Element captures |
| `core/crop-rect.js` | Editor Crop geometry: clamp, resize by handle, nudge, view and image conversion |
| `core/data-url.js` | Chunked data URL decoder that does not fetch data URLs |
| `core/svg.js` | Allowlist based SVG sanitizer |
| `core/bulk-payload.js` | Queue payloads for single and bulk downloads, candidate sanitizing |
| `core/folders.js` | Download folder resolution for the organize modes |
| `core/image-url.js` | Best image URL selection for the Copy Image URL action |
| `core/scan-state.js` | Scan lifecycle state: idle, scanning, results, error |

## Diagrams

The simplified classroom version of these diagrams, with talk tracks and pre-rendered slide images, lives in [presentation-diagrams.md](presentation-diagrams.md).

All diagrams use fixed colors, so they read the same in light mode and in dark mode. The classroom Mermaid blocks below share one init directive with the same palette; the architecture overview keeps its own colour groups. All seven classroom diagrams are included below: the use case, component, class, sequence, state machine, and activity diagrams, with sources in `docs/diagrams/mmd/` and images in `docs/diagrams/svg/` and `docs/diagrams/png/`. The classroom blocks match their Mermaid sources byte for byte; the detailed component flowchart, the two detailed sequence diagrams, and the editor flowchart here are written for this document only.

### Architecture overview

The whole extension at a glance: finding and choosing images, the background worker, the screenshot pipeline, and the pure logic modules. Each labelled node links to its source file on GitHub, and the main flows are animated where the renderer supports Mermaid edge animation. Source: [mmd](diagrams/mmd/architecture-overview.mmd). An animated SVG version for the website lives at `assets/img/architecture-animated.svg`.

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

### Use case diagram

The classroom use case diagram, also in [presentation-diagrams.md](presentation-diagrams.md).

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
flowchart TB
    User((User))
    WebPage((Web page))
    Browser((Browser))

    subgraph System["ImgFetch 1.5.0"]
        direction TB
        subgraph DownloadGroup["Download images"]
            Smart(["Smart Download"])
            Download(["Download selected"])
            Zip(["Download as ZIP"])
            Scan(["Scan page for images"])
        end
        subgraph ScreenshotGroup["Take screenshots"]
            Edit(["Edit screenshot"])
            Save(["Save or copy"])
            Capture(["Capture screenshot"])
        end
        subgraph ManageGroup["Manage"]
            History(["View history"])
            Settings(["Change settings"])
            Queue(["View queue"])
        end
    end

    User e_main@--> Scan
    User --> Download
    User --> Zip
    User --> Smart
    User e_shot@--> Capture
    User --> Edit
    User --> Save
    User --> Queue
    User --> History
    User --> Settings
    Download -.->|includes| Scan
    Zip -.->|includes| Scan
    Scan --> WebPage
    Browser --> Smart

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    classDef decide fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#4c0519
    class Scan,Download,Zip,Smart entry
    class Capture,Edit,Save shot
    class Queue,History,Settings brain
    class User,WebPage,Browser outside
    click Scan "https://github.com/stillware/ImgFetch/blob/main/content/scanner.js"
    click Settings "https://github.com/stillware/ImgFetch/blob/main/options/options.js"
    click History "https://github.com/stillware/ImgFetch/blob/main/core/history.js"
    click Queue "https://github.com/stillware/ImgFetch/blob/main/core/queue.js"
    e_main@{ animation: fast }
    e_shot@{ animation: fast }
```

Image for slides: [PNG](diagrams/png/use-case-diagram.png), [SVG](diagrams/svg/use-case-diagram.svg), source: [mmd](diagrams/mmd/use-case-diagram.mmd)

### Component diagram

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
flowchart TD
    Popup[Popup] --> SW[Service worker]
    Options[Options page] --> SW
    Pages[Extension pages] --> SW
    Scanner[Scanner content script] --> SW
    Overlay[Overlay content script] --> SW
    SW --> Offscreen[Offscreen document]
    SW --> IDB[IndexedDB captures store]
    SW --> Downloads[Browser downloads API]
    SW --> Storage[Browser storage]
    Pages --> IDB
```

Extension pages never call the offscreen document directly. They reach it only through the service worker, which owns the offscreen lifecycle and routes conversion, stitching, and clipboard work to it. The `Pages --> IDB` arrow above is the one direct page connection: result pages read capture records from IndexedDB through `shared/capture-io.js`.

### Component diagram (classroom version)

The simplified classroom version of the component diagram; the detailed contributor version is in the previous section.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
flowchart TB
    User((User))

    subgraph Screens["Screens"]
        Popup["Popup"]
        Options["Options page"]
        Pages["Extension pages"]
    end

    Worker["Service worker (the hub)"]

    subgraph Helpers["Helpers"]
        Overlay["Overlay"]
        Core["Core modules"]
        Offscreen["Offscreen document"]
        Scanner["Scanner"]
    end

    subgraph Services["Browser services"]
        Downloads["Downloads API"]
        Storage[("Browser storage")]
        IDB[("IndexedDB")]
    end

    User --> Popup
    User --> Options
    User --> Pages
    Popup e_main@--> Worker
    Options --> Worker
    Pages --> Worker
    Pages --> IDB
    Worker <--> Overlay
    Worker --> Core
    Worker <--> Offscreen
    Worker <--> Scanner
    Worker e_save@--> Downloads
    Worker --> Storage
    Worker --> IDB

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    classDef decide fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#4c0519
    class Popup,Options,Pages entry
    class Worker brain
    class Overlay,Scanner shot
    class Core,Offscreen pure
    class User,Downloads,Storage,IDB outside
    click Popup "https://github.com/stillware/ImgFetch/blob/main/popup/popup.js"
    click Options "https://github.com/stillware/ImgFetch/blob/main/options/options.js"
    click Worker "https://github.com/stillware/ImgFetch/blob/main/background/service-worker.js"
    click Overlay "https://github.com/stillware/ImgFetch/blob/main/content/overlay.js"
    click Scanner "https://github.com/stillware/ImgFetch/blob/main/content/scanner.js"
    click Offscreen "https://github.com/stillware/ImgFetch/blob/main/offscreen/offscreen.js"
    click IDB "https://github.com/stillware/ImgFetch/blob/main/background/idb.js"
    e_main@{ animation: fast }
    e_save@{ animation: fast }
```

Image for slides: [PNG](diagrams/png/component-diagram.png), [SVG](diagrams/svg/component-diagram.svg), source: [mmd](diagrams/mmd/component-diagram.mmd)

### Sequence diagram: single image download

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
sequenceDiagram
    participant User
    participant Popup
    participant SW as Service worker
    participant Scanner
    participant Offscreen
    participant DL as Downloads API
    User->>Popup: Select an image and start download
    Popup->>SW: DOWNLOAD_IMAGE
    SW->>SW: Validate message and sender
    SW->>Scanner: Request ranked sources
    Scanner-->>SW: Validated sources ranked best first
    SW->>Offscreen: Convert to requested format when needed
    Offscreen-->>SW: Converted bytes
    SW->>DL: Start download with safe filename
    DL-->>SW: Download complete event
    SW->>SW: Write history record
    SW-->>Popup: QUEUE_UPDATE broadcast
    SW-->>User: Completion notification when enabled
```

The ranked-source step above is the Smart Download path: only in smart mode does the worker ask the scanner for ranked sources, and it skips that request when the quality preference is Original or the source is a page blob URL, using the given URL directly instead. Best and Original downloads ask the page for one validated source rather than a ranked list, and Normal downloads only try a cheap upgrade from the candidates collected during the scan.

### Sequence diagram: Full page capture with parts

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
sequenceDiagram
    participant User
    participant Popup
    participant SW as Service worker
    participant Page as Web page
    participant Offscreen
    participant IDB as IndexedDB
    User->>Popup: Start Full page capture
    Popup->>SW: CAPTURE_FULL
    SW->>SW: Plan balanced parts and tiles
    loop Each part
        loop Each tile in the part
            SW->>Page: Scroll to tile position
            SW->>SW: Wait for the tile gap of 520 ms
            SW->>Page: Capture the visible tab
            SW->>Offscreen: STITCH_TILE with target offscreen
            SW-->>Popup: CAPTURE_PROGRESS broadcast
        end
        SW->>Offscreen: STITCH_END_BLOB with target offscreen
        Offscreen->>IDB: Store the part as a Blob
    end
    SW-->>Popup: CAPTURE_PROGRESS with phase done
    SW->>Page: Restore the original scroll position
    SW-->>User: Open the editor for one part or the Parts overview for many parts
```

### Sequence diagram (classroom version)

The simplified classroom version of the scan and download sequence; the two detailed contributor versions are in the previous sections.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
sequenceDiagram
    autonumber
    participant User
    participant Popup
    participant Worker as Service worker
    participant Scanner
    participant Offscreen
    participant Downloads as Downloads API

    User->>Popup: Click Scan
    Popup->>Worker: SCAN_PAGE
    Worker->>Scanner: Inject scanner
    Scanner->>Worker: SCAN_PROGRESS
    Worker->>Popup: SCAN_DONE
    Popup->>User: Show results
    User->>Popup: Select images
    Popup->>Worker: DOWNLOAD_MANY
    Worker->>Offscreen: CONVERT_IMAGE (if format change needed)
    Offscreen->>Worker: Converted image
    Worker->>Downloads: Save file
    Downloads->>Worker: Download done
    Worker->>Popup: QUEUE_UPDATE
    Note over Worker: 14. Write history record
```

Image for slides: [PNG](diagrams/png/sequence-diagram.png), [SVG](diagrams/svg/sequence-diagram.svg), source: [mmd](diagrams/mmd/sequence-diagram.mmd)

### Editor rendering and crop model

The editor keeps three separate layers of state.
The base image is loaded once and is never modified.
Annotations are stored as a stroke list in original image coordinates.
The Crop tool stores one rectangle in editor state, in original image pixels, or no rectangle when no crop is applied.
Rendering draws the base image region inside the crop rectangle, then draws the strokes offset by the crop origin.
Export composes the same two layers onto a fresh canvas at full resolution, so Save and Copy match the cropped view exactly.
Undo and redo snapshots carry both the stroke list and the crop rectangle, so one undo step restores the previous crop state.
The Undo shortcut (Ctrl+Z, or Cmd+Z on macOS) runs the same action as the Undo button and does not fire while typing in the text annotation box. Redo uses Ctrl+Y or Ctrl+Shift+Z (Cmd+Shift+Z on macOS).

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
flowchart TD
    Base[Base image, never modified] --> Render[Composite rendering]
    Strokes[Stroke list, original image coordinates] --> Render
    Crop[Crop rectangle in editor state] --> Render
    Render --> View[Editor view, cropped region only]
    Render --> Export[Composite export at full resolution]
    Export --> Save[Save through SAVE_ANNOTATED]
    Export --> Copy[Copy through the shared Copy helper]
    History[Undo and redo snapshots: strokes plus crop] --> Strokes
    History --> Crop
```

### State machine diagrams

The scan lifecycle and the download queue item lifecycle, with the exact state names from `core/scan-state.js` and `core/queue.js`. A scan that stays in `scanning` for more than 120000 ms is stale and returns to `idle`. A queue item retries automatically while it still has attempts left, and only becomes `failed` when its attempts are used up.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
stateDiagram-v2
    direction LR
    [*] --> idle
    idle --> scanning : SCAN_PAGE
    scanning --> results : SCAN_DONE
    scanning --> error : Scan fails
    scanning --> idle : Stale after 120000 ms
    results --> scanning : SCAN_PAGE again
    error --> scanning : SCAN_PAGE again

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    classDef decide fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#4c0519
    class idle outside
    class scanning,results entry
    class error decide
```

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
stateDiagram-v2
    direction LR
    [*] --> pending
    pending --> active : Start (max 3 at once)
    active --> done : Download finishes
    active --> pending : Fails, tries left
    active --> failed : Attempts used up
    pending --> cancelled : Cancel
    failed --> pending : Retry
    done --> pending : Download again
    cancelled --> pending : Download again

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    classDef decide fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#4c0519
    class pending,active brain
    class done shot
    class failed,cancelled decide
```

### Class diagram (conceptual)

ImgFetch is mostly modules and functions, not classes, so this is a conceptual diagram of the real data and logic types, not a picture of Java classes. The classroom version with a talk track lives in [presentation-diagrams.md](presentation-diagrams.md).

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
classDiagram
    direction LR
    namespace Download {
        class DownloadQueue {
            +concurrency 3
            +maxAttempts 2
            +enqueue(list)
            +retryFailed()
            +cancel()
            +clearFinished()
        }
        class QueueItem {
            +id
            +label
            +state
            +attempts
            +error
            +chromeDownloadId
            +history
        }
        class DownloadPayload {
            +srcUrl
            +mode
            +format
            +customName
            +pageUrl
            +pageTitle
            +tabId
            +kind
            +candidates
        }
        class CandidateSource {
            +u
            +k
            +w
        }
        class HistoryRecord {
            +id
            +filename
            +site
            +pageHost
            +format
            +width
            +height
            +bytes
            +at
            +kind
        }
    }
    namespace ScanCaptureSettings["Scan, capture and settings"] {
        class ScannedImage {
            +id
            +src
            +width
            +height
            +renderedWidth
            +renderedHeight
            +format
            +alt
            +title
            +filename
            +isBackground
            +candidates
        }
        class CaptureRecord {
            +id
            +width
            +height
            +at
            +bytes
            +partIndex
            +partTotal
            +groupId
            +groupOpen
        }
        class Settings {
            +theme
            +afterDownload
            +maxConcurrent
            +autoRetryOnce
            +qualityPreference
            +screenshotFormat
            +filenameMode
            +folderMode
            +historyEnabled
            +historyRetentionDays
            +sitePrefs
        }
        class ScanState {
            +status
            +tabId
            +at
            +error
        }
    }

    DownloadQueue "1" *-- "many" QueueItem : holds
    QueueItem "1" *-- "1" DownloadPayload : carries
    DownloadPayload "1" *-- "many" CandidateSource : tries in order
    ScannedImage "1" *-- "many" CandidateSource : offers up to 8
    DownloadQueue "1" --> "many" HistoryRecord : writes when done
    CaptureRecord "1" --> "1" HistoryRecord : writes on save
    Settings "1" --> "1" DownloadQueue : sets concurrency

    note for ScanState "Standalone status record in session storage"

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    classDef decide fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#4c0519
    cssClass "DownloadQueue" brain
    cssClass "QueueItem" brain
    cssClass "HistoryRecord" brain
    cssClass "DownloadPayload" pure
    cssClass "CandidateSource" pure
    cssClass "ScannedImage" shot
    cssClass "CaptureRecord" shot
    cssClass "Settings" entry
    cssClass "ScanState" entry
```

### Activity diagram

The classroom activity diagram for Smart Download. The block below is the Mermaid source; the slide image is the hand-drawn original, because Mermaid cannot lay out the three row snake.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#e8eefb","primaryBorderColor":"#3b5bdb","primaryTextColor":"#14213d","secondaryColor":"#e2f5e9","tertiaryColor":"#f8fafc","tertiaryTextColor":"#14213d","lineColor":"#64748b","textColor":"#14213d","fontFamily":"Inter, Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#e8eefb","actorBorder":"#3b5bdb","actorTextColor":"#14213d","actorLineColor":"#94a3b8","signalColor":"#3b5bdb","signalTextColor":"#14213d","noteBkgColor":"#fff3d6","noteTextColor":"#4a2c00","noteBorderColor":"#d97706","activationBkgColor":"#fff3d6","activationBorderColor":"#d97706","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#3b5bdb","labelTextColor":"#14213d","loopTextColor":"#64748b","sequenceNumberColor":"#ffffff","clusterBkg":"#f8fafc","clusterBorder":"#cbd5e1","classText":"#14213d"},"flowchart":{"curve":"basis","nodeSpacing":55,"rankSpacing":65,"padding":14,"htmlLabels":true}}}%%
flowchart TB
    Start([Start: right-click])
    Find["Find ranked sources"]
    Any{"Any source found?"}
    Try["Try a source"]
    Loads{"Source loads?"}
    Format{"Format change needed?"}
    Convert["Convert in offscreen"]
    Name["Make safe filename"]
    Save["Save file"]
    Hist["Write history record"]
    End([End: file saved])
    NoSrc["Show no source found"]
    End2([End: nothing saved])

    Start e_main@--> Find
    Find --> Any
    Any -->|Yes| Try
    Any -->|No| NoSrc
    Try --> Loads
    Loads -->|Next source, up to 5 tries| Try
    Loads -->|Yes| Format
    Format -->|Yes| Convert
    Format -->|No| Name
    Convert --> Name
    Name e_save@--> Save
    Save --> Hist
    Hist --> End
    NoSrc --> End2

    classDef entry fill:#e8eefb,stroke:#3b5bdb,stroke-width:1.5px,color:#14213d
    classDef brain fill:#fff3d6,stroke:#d97706,stroke-width:1.5px,color:#4a2c00
    classDef shot fill:#e2f5e9,stroke:#1e9e62,stroke-width:1.5px,color:#0d3b24
    classDef pure fill:#f3e8fd,stroke:#7c3aed,stroke-width:1.5px,color:#2e1065
    classDef outside fill:#eef2f7,stroke:#64748b,stroke-width:1.5px,color:#14213d
    classDef decide fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#4c0519
    class Start,Find,Try entry
    class Any,Loads,Format decide
    class Convert pure
    class Name,Save,Hist brain
    class End,NoSrc,End2 outside
    click Find "https://github.com/stillware/ImgFetch/blob/main/content/scanner.js"
    click Convert "https://github.com/stillware/ImgFetch/blob/main/offscreen/offscreen.js"
    click Hist "https://github.com/stillware/ImgFetch/blob/main/core/history.js"
    e_main@{ animation: fast }
    e_save@{ animation: fast }
```

Image for slides: [PNG](diagrams/png/activity-diagram.png), [SVG](diagrams/svg/activity-diagram.svg), source: [mmd](diagrams/mmd/activity-diagram.mmd)

## Message protocol

All runtime messages pass through the service worker.
The protocol is defined in `core/validation.js`, which holds the `MESSAGE_TYPES` set and the `SENDER_RULES` map.
There are 41 runtime message types in total, grouped by direction below.

### Pages to service worker

These 34 types come from the popup, the options page, and the extension pages.
Settings: `GET_SETTINGS`, `SAVE_SETTINGS`, `RESET_SETTINGS`, `OPEN_OPTIONS`.
Scanning: `SCAN_PAGE`, `GET_LAST_SCAN`, `GET_SCAN_STATE`.
Downloads and queue: `DOWNLOAD_IMAGE`, `DOWNLOAD_MANY`, `DOWNLOAD_ZIP`, `DOWNLOAD_STRIPPED`, `GET_QUEUE`, `RETRY_QUEUE`, `CANCEL_QUEUE`, `CLEAR_QUEUE`.
History: `GET_HISTORY`, `CLEAR_HISTORY`.
Capture: `CAPTURE_VISIBLE`, `CAPTURE_AREA`, `CAPTURE_ELEMENT`, `CAPTURE_FULL`, `CANCEL_CAPTURE`, `GET_CAPTURE_PROGRESS`.
Capture records: `SAVE_CAPTURE`, `DISCARD_CAPTURE`, `DISCARD_CAPTURE_GROUP`, `SAVE_ANNOTATED`, `GET_CAPTURE`.
Helpers: `SUGGEST_FILENAME`, `GET_IMAGE_INFO`, `GET_FORMAT_SUPPORT`, `RESOLVE_BLOB`, `SHOW_DOWNLOAD`, `BACKFILL_HISTORY_THUMBS`.

### Content scripts to service worker

One type: `SCAN_PROGRESS`, sent by the scanner while a scan runs.
It is the only type a content script may send.

### Service worker broadcasts

These six types are broadcast to extension pages and are not requests: `QUEUE_UPDATE`, `SCAN_DONE`, `NOTICE`, `NOTICE_TEXT`, `CAPTURE_PROGRESS`, `HISTORY_THUMB`. `HISTORY_THUMB` is the broadcast of one finished backfill thumbnail for the open view.
`CAPTURE_PROGRESS` carries the part number, part total, tile number, tile total, and a phase of capturing, done, stopped, or error.
The popup renders it as one live status row and can request the current value at any time with `GET_CAPTURE_PROGRESS`.

### Sender rules

`SENDER_RULES` in `core/validation.js` maps each routable type to the sender kinds allowed to send it.
The sender kind is derived from the sender URL: extension pages have a `chrome-extension://` URL, content scripts run inside a tab, and anything else is unknown.
Only `SCAN_PROGRESS` allows the content kind.
Every other routable type allows the extension kind only.
Unknown senders are denied for every type, and broadcast types have no inbound route except `CAPTURE_PROGRESS`, which the popup may also receive under the extension rule.

### Validation and size caps

`isValidMessage` in `core/validation.js` rejects a message when the envelope is not a plain object, when the type is not in `MESSAGE_TYPES`, or when a declared string field holds a non string value.
It also checks the serialized size of the whole message.
The cap is 45,000,000 characters for `SAVE_ANNOTATED`, because annotated screenshots travel as data URLs, and 1,000,000 characters for every other type.
The service worker applies one further cap on the annotated save path: a `dataUrl` longer than 40,000,000 characters is rejected as too large.
`CAPTURE_PROGRESS` payloads get extra checks: the phase must be a known value and all four counts must be integers within bounds, with no counter above its total.
Capture record and group identifiers are accepted only when they match the shape the worker mints, so foreign identifiers never reach the storage layer.

### Offscreen messages

The offscreen document uses its own channel: messages carry `target` set to `offscreen` and are handled by the switch in `offscreen/offscreen.js`.
There are 23 offscreen types.
Conversion: `CONVERT_IMAGE`, `CONVERT_BMP`, `CONVERT_SVG`, `CONVERT_GIF`, `STRIP_METADATA`, `SNIFF_TYPE`, `SANITIZE_SVG`, `SUPPORTS_AVIF`.
ZIP: `BUILD_ZIP`, `ZIP_ABORT`, `REVOKE_URL`.
Clipboard: `CLIPBOARD_WRITE`, `CLIPBOARD_IMAGE`.
Stitching: `STITCH_BEGIN`, `STITCH_TILE`, `STITCH_END`, `STITCH_END_BLOB`, `STITCH_PROBE`, `STITCH_EXTEND`, `STITCH_ABORT`.
Capture groups and diagnostics: `CAPTURE_GROUP_FINALIZE`, `MEMORY_SAMPLE`.
Data URLs: `DATA_URL_TO_BLOB_URL`.

## Storage

| Data | Location | Retention and caps |
|---|---|---|
| Settings | `chrome.storage.local`, key `imgfetch.settings` | Normalized settings object, kept until the user resets or removes the extension |
| Download history | `chrome.storage.local`, key `imgfetch.history` | At most 200 records, pruned by the retention setting, default 30 days, and only when history is enabled |
| File counter | `chrome.storage.local`, key `imgfetch.fileCounter` | Monotonic counter used in generated filenames |
| Last scan | `chrome.storage.session`, key `imgfetch.lastScan` | Session scoped cache for the active tab, cleared when the browser session ends |
| Capture records | IndexedDB database `imgfetch`, store `captures` | Expire after 1 hour, at most 60 records, total size cap of 500,000,000 bytes |

Capture pruning follows `core/capture-storage.js` and runs by group.
Records that belong to an open capture group are never pruned.
Closed groups are pruned as a whole, oldest first, when the age, count, or size cap is exceeded.
Full page parts are stored as Blobs written directly from the offscreen document to IndexedDB, never as large base64 strings.
Older records that still carry a `dataUrl` string keep working through the shared helpers in `shared/capture-io.js`.
Settings defaults and the full settings schema are defined in `core/settings.js`.
History record shape and pruning live in `core/history.js`.

## Security boundaries

The full threat model, attacker model, and mitigation list live in [the security model](security-model.md).
In short: page content and image bytes are untrusted, every inbound message is validated and checked against sender rules before routing, and downloads are limited to URLs that pass the URL guard in `core/urls.js`.
Format conversion and SVG handling run in the offscreen document, isolated from extension pages.
The extension loads no remote code, and its content security policy allows scripts and objects from the extension itself only.
User facing failures are reported through the `friendlyError` mapping, which never exposes raw technical errors.

## Performance design notes

The annotation canvas in the editor is allocated lazily, only on the first drawing action, which keeps memory low when a large screenshot is only viewed or cropped.
Full page parts are stored as Blobs in IndexedDB straight from the offscreen document, so no giant base64 string crosses a message boundary or sits in worker memory.
Tiles inside one part are captured with a fixed gap of 520 ms between shots, which respects the browser capture rate limit of about two captures per second.
Stitch work for one tile overlaps the wait for the next tile where the pipeline allows it.
Editor rendering is layered: the base image and the annotation layer are composited per frame instead of repainting one flattened bitmap, and export composes once at full resolution.
Scan probing in the scanner runs with limited concurrency and a per candidate timeout, so a slow page cannot stall a scan.

## Error handling

Validation fails closed: an invalid message, an unlisted sender, or an oversized payload is dropped before routing, and no partial action is taken.
User facing errors use `friendlyError` in `core/validation.js`, which maps internal codes such as `bad-url`, `convert-failed`, `capture-failed`, and `private-network` to short plain language strings.
A translator can be registered with `setErrorTranslator`, so the same mapping serves localized text once localization is ready.
When one download candidate fails, the worker tries the next ranked candidate and reports progress through queue notices instead of failing the whole download.
When a capture fails or is cancelled, finished parts are kept, the page scroll position is restored, and a final `CAPTURE_PROGRESS` broadcast reports the stopped or error phase.

## Extension points

New pure logic belongs in `core/` with unit tests, following the pattern of the existing modules: no `chrome.*` calls, inputs and outputs as plain data.
New message types must be added to `MESSAGE_TYPES`, given string field declarations and a `SENDER_RULES` entry in `core/validation.js`, and handled in the service worker router.
New offscreen operations must be added to the message switch in `offscreen/offscreen.js` and called with `target` set to `offscreen`.
New pages belong in `pages/` and should reuse `shared/ui.css`, `shared/ui.js`, and `shared/i18n.js` instead of adding page local copies.
New settings belong in the schema and defaults in `core/settings.js`, so normalization, the options page, and the contract tests stay in agreement.
The reasoning behind the larger structural choices is recorded in [the decision records](decisions/README.md).
