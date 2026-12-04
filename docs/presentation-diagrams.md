# ImgFetch Presentation Diagrams

Diagrams and a talk track for presenting ImgFetch 1.2.1 in class, with the exact code names behind each picture.

Applies to: ImgFetch 1.2.1
Last verified: 2026-12-04

## What ImgFetch is, in 5 lines

ImgFetch is a browser extension for Chrome and Edge.
It finds the images on a web page and lets you save the ones you want.
It can also save a whole page as one screenshot, or just the part you pick.
It can change an image from one format to another before it saves it.
Everything runs on your own computer, with no account and no server.

Who uses it: anyone who needs to save images or screenshots from a web page quickly, in the format and filename they want.

## How to read these diagrams

Actor: a stick figure with a name in the use case diagram, or a named box in the sequence diagrams. It means a person or an outside system that uses ImgFetch.
Lifeline: a vertical line in a sequence diagram for one part of the system over time. Time runs from the top of the line to the bottom.
State: a rounded box in a state machine diagram for a situation something is in right now.
Component: a plain box in a component diagram for one real part of the program, such as the popup or the service worker.
Store: a cylinder shape in a component diagram for a place where data is kept, such as IndexedDB or browser storage.
Note: a pale yellow box in a sequence diagram for a step that happens inside one part, not a message between two parts.

These diagrams use fixed colors, so they read the same in light mode and in dark mode. The colors were also checked for color-blind readability with a simulation of all three common deficiencies, and they passed.

## 1. Use case diagram

The question it answers: what can a user do with ImgFetch?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
flowchart TB
    User((User))
    WebPage((Web page))
    Browser((Browser))

    subgraph System["ImgFetch 1.2.1"]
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

    User --> Scan
    User --> Download
    User --> Zip
    User --> Smart
    User --> Capture
    User --> Edit
    User --> Save
    User --> Queue
    User --> History
    User --> Settings
    Download -.->|includes| Scan
    Zip -.->|includes| Scan
    Scan --> WebPage
    Browser --> Smart
```

Image for slides: [PNG](diagrams/png/use-case-diagram.png), [SVG](diagrams/svg/use-case-diagram.svg), source: [mmd](diagrams/mmd/use-case-diagram.mmd)

What to say: ImgFetch does three kinds of work, shown in three groups. It downloads images, takes screenshots, and keeps a history. The user starts every job, and the page only supplies images.

Key terms:

- System boundary: the big box that shows what is inside ImgFetch and what is outside it.
- Include: a dotted arrow that means one job always needs another one first.

Likely questions:

- Why is the web page an actor if it does nothing? Because the scan reads images from the page, so the page is an outside system the extension depends on.

## 2. Component diagram

The question it answers: what are the parts of ImgFetch, and which part talks to which?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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
    Popup --> Worker
    Options --> Worker
    Pages --> Worker
    Pages --> IDB
    Worker <--> Overlay
    Worker --> Core
    Worker <--> Offscreen
    Worker <--> Scanner
    Worker --> Downloads
    Worker --> Storage
    Worker --> IDB
```

Image for slides: [PNG](diagrams/png/component-diagram.png), [SVG](diagrams/svg/component-diagram.svg), source: [mmd](diagrams/mmd/component-diagram.mmd)

What to say: The service worker is the hub, and almost every arrow goes through it. The screens send messages to the worker, and the worker does the real work. A double headed arrow means the talk goes both ways.

Key terms:

- Service worker: a background script with no window of its own, it keeps the extension logic running.
- Offscreen document: a hidden page that does jobs the service worker cannot do, such as converting an image.

Likely questions:

- Why is there a hub instead of letting the popup do everything? Because the popup closes as soon as you click away, so only a background worker can finish a download or a long capture.

## 3. Class diagram

The question it answers: what data does ImgFetch keep, and how do the pieces of data fit together?

The diagram is conceptual: ImgFetch is mostly modules and functions, not classes, so it shows the real data types, not Java classes.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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
```

Image for slides: [PNG](diagrams/png/class-diagram.png), [SVG](diagrams/svg/class-diagram.svg), source: [mmd](diagrams/mmd/class-diagram.mmd)

What to say: The boxes sit in two groups, Download and Scan, capture and settings. The DownloadQueue holds many queue items, and each item carries one payload. When a download finishes, the queue writes a history record.

Key terms:

- Owns (`*--`): the filled diamond sits at the owner end and means owns.
- Uses (`-->`): a plain arrow that means uses or points to.

Likely questions:

- Why is there no inheritance in this diagram? Because ImgFetch is written as plain modules and functions, so there are no parent and child classes to show.

## 4. Sequence diagram

The question it answers: in what order do the parts talk to each other when you scan a page and download images?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","sequenceNumberColor":"#ffffff","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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

What to say: Read this diagram from the top down, because time runs downward. The user clicks Scan, the worker scans, and the popup shows the results. Then the worker converts the image only if needed, saves it, and writes history.

Step 14 is a note on the worker, not an arrow, because the worker writes its own history.

Key terms:

- Message: one arrow between two columns, named in capitals when it is a real message from the code.
- Participant: one column in the diagram, which is one part of the system.

Likely questions:

- Why does the worker inject the scanner instead of the scanner always running? Because the content scripts are not listed in the manifest, so the worker adds them to the page on demand.

## 5. State machine diagram: scan lifecycle

The question it answers: what situations can a scan be in, and what moves it from one situation to the next?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
stateDiagram-v2
    direction LR
    [*] --> idle
    idle --> scanning : SCAN_PAGE
    scanning --> results : SCAN_DONE
    scanning --> error : Scan fails
    scanning --> idle : Stale after 120000 ms
    results --> scanning : SCAN_PAGE again
    error --> scanning : SCAN_PAGE again
```

Image for slides: [PNG](diagrams/png/state-machine-diagram-scan.png), [SVG](diagrams/svg/state-machine-diagram-scan.svg), source: [mmd](diagrams/mmd/state-machine-diagram-scan.mmd)

What to say: A scan starts idle, moves to scanning, and lands in results or in error. A scan stuck in scanning goes back to idle after 120000 ms. There is no end state: a scan stays put until the next scan starts.

Key terms:

- Transition: an arrow between two states, with a label that says what causes the move.

Likely questions:

- Why does a stuck scan go back to idle? So a stuck scan never blocks the next one.

## 6. State machine diagram: download queue item lifecycle

The question it answers: what situations can a download be in, and what moves it from one situation to the next?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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
```

Image for slides: [PNG](diagrams/png/state-machine-diagram-queue.png), [SVG](diagrams/svg/state-machine-diagram-queue.svg), source: [mmd](diagrams/mmd/state-machine-diagram-queue.mmd)

What to say: A download starts pending, becomes active, and ends done, failed, or cancelled. At most 3 items are active at the same time. A failed item goes back to pending while it still has attempts left.

Likely questions:

- Why is the download state called active and not running? Because the code calls it active, and the name matters when you read the queue code.

## 7. Activity diagram

The question it answers: what steps does Smart Download take, and what happens when a source fails?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#14213d","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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

    Start --> Find
    Find --> Any
    Any -->|Yes| Try
    Any -->|No| NoSrc
    Try --> Loads
    Loads -->|Next source, up to 5 tries| Try
    Loads -->|Yes| Format
    Format -->|Yes| Convert
    Format -->|No| Name
    Convert --> Name
    Name --> Save
    Save --> Hist
    Hist --> End
    NoSrc --> End2
```

Image for slides: [PNG](diagrams/png/activity-diagram.png), [SVG](diagrams/svg/activity-diagram.svg), source: [mmd](diagrams/mmd/activity-diagram.mmd)

The block above is the Mermaid source; the slide image is the hand-drawn original, because Mermaid cannot lay out the three row snake.

What to say: Smart Download starts with a right-click, not with the popup. It tries up to 5 sources, best first, and only sources that actually loaded. When a source loads, it converts only if needed, then saves and writes history.

Key terms:

- Decision diamond: a diamond shape that asks a yes or no question.
- Loop: a path that goes back to an earlier step, here trying the next source after a failure.

Likely questions:

- What happens if no source is found at all? The flow follows the No arrow and ends at nothing saved, so no file is saved.

## How to re-render

Six diagrams (use case, component, class, sequence, and the two state machines) render from their `.mmd` files with Mermaid CLI 12.2.0, which bundles Mermaid 12.4.1. The Mermaid CLI config file lives outside this repo, in the render tools folder. Run from that folder, one line per diagram, for example:

`./node_modules/.bin/mmdc -i <path to docs/diagrams/mmd>/sequence-diagram.mmd -o <path to docs/diagrams/svg>/sequence-diagram.svg -b white -p puppeteer.json`

Use the same line with `.png`, `docs/diagrams/png/` as the output folder, and `--size 2400` for the slide image. The `.mmd` file in `docs/diagrams/mmd/` is the source, and the block in this document must stay byte identical to it. After rendering an SVG, run `python3 add-white-bg.py <path to docs/diagrams/svg>/sequence-diagram.svg` from the render tools folder, which adds a white background rectangle covering the whole viewBox as the first shape, so the SVG stays readable on a dark page. The PNG is rendered on a white background, so it needs no extra step.

The activity diagram is different. Its `.mmd` file exists and renders, but Mermaid cannot lay out the three row snake, so it renders as one tall column. The shipped SVG and PNG are the hand-drawn originals. Edit the SVG in `docs/diagrams/svg/`, then render the PNG from it at 2400 px wide, for example with a headless Chromium screenshot of a page that shows the SVG at that width.

## Summary

| Diagram | Question answered | Code files it comes from | Source file |
|---|---|---|---|
| Use case diagram | What can a user do with ImgFetch? | `popup/popup.js`, `options/options.js`, `pages/`, `content/scanner.js`, `background/service-worker.js` | `diagrams/mmd/use-case-diagram.mmd` |
| Component diagram | What are the parts, and which part talks to which? | `popup/popup.js`, `options/options.js`, `pages/`, `content/scanner.js`, `content/overlay.js`, `background/service-worker.js`, `background/idb.js`, `core/`, `offscreen/offscreen.js` | `diagrams/mmd/component-diagram.mmd` |
| Class diagram | What data does ImgFetch keep, and how does it fit together? | `core/queue.js`, `core/bulk-payload.js`, `core/settings.js`, `core/history.js`, `core/scan-state.js` | `diagrams/mmd/class-diagram.mmd` |
| Sequence diagram | In what order do the parts talk when you scan and download? | `popup/popup.js`, `background/service-worker.js`, `content/scanner.js`, `offscreen/offscreen.js` | `diagrams/mmd/sequence-diagram.mmd` |
| State machine diagram: scan | What situations can a scan be in? | `core/scan-state.js` | `diagrams/mmd/state-machine-diagram-scan.mmd` |
| State machine diagram: queue | What situations can a download be in? | `core/queue.js` | `diagrams/mmd/state-machine-diagram-queue.mmd` |
| Activity diagram | What steps does Smart Download take when a source fails? | `background/service-worker.js`, `content/scanner.js`, `offscreen/offscreen.js`, `core/history.js` | `diagrams/mmd/activity-diagram.mmd` |

## Presentation order and timing

For a 10 to 12 minute talk, present the diagrams in the order they appear in this document.

| Minutes | Part | What to do |
|---|---|---|
| 0 to 1 | Use case diagram | Show what the user can do, in plain words, before any code appears. |
| 1 to 3 | Component diagram | Show the parts and point out that the service worker is the hub. |
| 3 to 4 | Class diagram | Show the data, and say honestly that the code is modules and functions, not classes. |
| 4 to 6 | Sequence diagram | Walk the scan and download story from top to bottom, one message at a time. |
| 6 to 8 | State machine diagrams | Show the scan states first, then the queue states, and stress the retry and the stale scan. |
| 8 to 10 | Activity diagram | Follow the Smart Download loop and the AVIF fallback, which is the most interesting failure path. |
| 10 to 11 | Summary table | Close by linking each diagram back to the code files in the table. |
| 11 to 12 | Questions | Leave this time open, and use the likely questions in each section to prepare. |

Tip: if time runs short, skip the class diagram details and keep the sequence diagram, because the sequence is the one that shows how the extension really works.
