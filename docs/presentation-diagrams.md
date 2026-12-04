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

Actor: a stick figure with a name in the use case diagram, or a named box in the sequence diagrams. It means a person or an outside system that uses ImgFetch. The main actor is the User, the person with the browser open.

Lifeline: a vertical line in a sequence diagram, it means one part of the system over time. Time runs from the top of the line to the bottom, and an arrow between two lines is one message.

State: a rounded box in a state machine diagram, it means a situation something is in right now. An arrow between two boxes is a change from one situation to another, and the label on the arrow says what causes the change.

Component: a plain box in a component diagram, it means one real part of the program, such as the popup or the service worker. An arrow between two boxes means the first part talks to the second part.

Store: a cylinder shape in a component diagram, it means a place where data is kept, such as IndexedDB or browser storage.

Note: a pale yellow box in a sequence diagram is a step that happens inside one part, not a message between two parts.

These diagrams use fixed colors, so they read the same in light mode and in dark mode.
The PNG image under each diagram is the picture to show on slides.

## 1. Use case diagram

The question it answers: what can a user do with ImgFetch?

Source: hand-drawn SVG [use-case-diagram.svg](diagrams/use-case-diagram.svg). Mermaid could not lay out the actor, the system boundary, and the grouped use cases without crossing lines, so this diagram is drawn by hand and the PNG is rendered from the same SVG file.

Image for slides: [use-case-diagram](diagrams/use-case-diagram.png)

What to say: ImgFetch does three kinds of work, and you can see all three inside the big box, in the groups Download images, Take screenshots, and Manage. First, it finds and downloads images from a page. Second, it takes screenshots in four ways, from just the visible part to the whole page. Third, it lets you edit a screenshot and keep a history of what you saved. The user is the only person who starts these jobs, and the web page is only a source of images, never a user of the extension.

Key terms:

- System boundary: the big box around the use cases, it shows what is inside ImgFetch and what is outside it.
- Include: a dotted arrow that means one use case always needs another one first, here downloading always needs a scan first.

Likely questions:

- Why is the web page an actor if it does nothing? Because the scan reads images from the page, so the page is an outside system the extension depends on, even though it never clicks anything.
- Why does Smart Download come from the browser and not from the popup? Because it starts from the right-click menu, which the browser owns, so the browser hands the click to the extension.

## 2. Component diagram

The question it answers: what are the parts of ImgFetch, and which part talks to which?

Source: hand-drawn SVG [component-diagram.svg](diagrams/component-diagram.svg). Mermaid stacked the arrows on the hub and put the browser services in the wrong place, so this diagram is drawn by hand and the PNG is rendered from the same SVG file.

Image for slides: [component-diagram](diagrams/component-diagram.png)

What to say: The service worker is the hub, and almost every arrow goes through it. The popup, the options page, and the extension pages are the screens the user sees, and they all send messages to the worker. The worker does the real work by asking the core modules for decisions, the offscreen document for heavy jobs like conversion, and the browser for downloads and storage. Watch the arrowheads: a double headed arrow means the talk goes both ways, so the worker calls the scanner, the overlay, and the offscreen document, and they answer back, while the core modules only get called one way. Two arrows are special, so point them out. The extension pages read screenshots straight from IndexedDB, and the worker puts the scanner and overlay scripts into the page only when they are needed.

File paths: Popup is `popup/popup.js`, Options page is `options/options.js`, Extension pages are the pages in `pages/`, Scanner is `content/scanner.js`, Overlay is `content/overlay.js`, Service worker is `background/service-worker.js`, Core modules are `core/`, Offscreen document is `offscreen/offscreen.js`, and IndexedDB is `background/idb.js`.

Key terms:

- Service worker: a background script with no window of its own, it keeps running the extension logic while no popup is open.
- Offscreen document: a hidden page that does jobs the service worker is not allowed to do, such as converting an image or building a ZIP file.
- Content script: a small script that runs inside a web page, here the scanner that finds images and the overlay that draws the area selector.

Likely questions:

- Why is there a hub instead of letting the popup do everything? Because the popup closes as soon as you click away, so only a background worker can finish a download or a long capture.
- Why do the pages read IndexedDB directly instead of asking the worker? Because the capture data is large, and reading it straight from the store is simpler than sending big image data through messages.

## 3. Class diagram

The question it answers: what data does ImgFetch keep, and how do the pieces of data fit together?

ImgFetch is mostly modules and functions, not classes, so this is a conceptual diagram of the real data and logic types, not a picture of Java classes.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#7e7e7e","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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

Source: [class-diagram.mmd](diagrams/class-diagram.mmd)

Image for slides: [class-diagram](diagrams/class-diagram.png)

Legend: `*--` is composition, the filled diamond sits at the owner end and means owns. `-->` is association, a plain arrow that means uses or points to.

What to say: The boxes sit in two groups, Download on the right and Scan, capture and settings on the left. Start at the left and follow the download. The DownloadQueue holds many queue items, and each item carries one payload that says what to download and how. A payload can carry many candidate sources, which are the different URLs one image might come from, and the queue tries them in order. Each scanned image also offers up to 8 candidates. When a download finishes, the queue writes a history record, and when a screenshot is saved, a history record is written for it too. ScanState stands alone: it is only a small status record in session storage, with no link to any other box in the code.

Key terms:

- Field: one named piece of data inside a box, such as the filename in a history record.
- Relationship: a line between two boxes that says how they connect, such as one queue holding many items.

Likely questions:

- Why is there no inheritance in this diagram? Because ImgFetch is written as plain modules and functions, so there are no parent and child classes to show, and the diagram shows data and how it connects instead.
- What is a candidate source? It is one possible URL for an image, with a kind and a width hint, and ImgFetch keeps up to 8 of them so it can try the best one first and fall back to the next.

## 4. Sequence diagram

The question it answers: in what order do the parts talk to each other when you scan a page and download images?

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#7e7e7e","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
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

Source: [sequence-diagram.mmd](diagrams/sequence-diagram.mmd)

Image for slides: [sequence-diagram](diagrams/sequence-diagram.png)

What to say: Read this diagram from the top down, because time runs downward. The user clicks Scan in the popup, and the popup asks the worker to scan with the message SCAN_PAGE. The worker puts the scanner into the page, the scanner reports progress, and the worker tells the popup the scan is done with SCAN_DONE. Then the user picks images, the popup sends DOWNLOAD_MANY, and the worker converts the image first if the format needs to change. Only after that does the worker ask the browser to save the file, and it tells the popup the queue changed, and it writes the history record itself. Step 14 is shown as a note on the worker, not as an arrow, because it is the worker writing to its own history, not a message to another part.

Key terms:

- Message: one arrow between two lifelines, with a name in capital letters when it is a real message type from the code.
- Participant: one column in the diagram, which is one part of the system taking part in this scenario.

Likely questions:

- Why does the worker inject the scanner instead of the scanner always running? Because the content scripts are not listed in the manifest, so the worker adds them to the page on demand with chrome.scripting.executeScript.
- Why is the conversion step marked as only if needed? Because an image that is already in the format you asked for is saved as it is, and the offscreen document is only used when a format change is really needed.

## 5. State machine diagrams

The question it answers: what situations can a scan and a download be in, and what moves them from one situation to the next?

### 5a. Scan lifecycle

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#7e7e7e","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
stateDiagram-v2
    direction TB
    [*] --> idle
    idle --> scanning : SCAN_PAGE
    scanning --> results : SCAN_DONE
    scanning --> error : Scan fails
    scanning --> idle : Stale after 120000 ms
    results --> scanning : SCAN_PAGE again
    error --> scanning : SCAN_PAGE again
```

Source: [state-machine-diagram-scan.mmd](diagrams/state-machine-diagram-scan.mmd)

Image for slides: [state-machine-diagram-scan](diagrams/state-machine-diagram-scan.png)

### 5b. Download queue item lifecycle

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 300}, "htmlLabels": false, "theme": "base", "themeVariables": {"primaryColor":"#eef4fb","primaryBorderColor":"#2f5d8a","primaryTextColor":"#14213d","secondaryColor":"#f2f6fb","tertiaryColor":"#ffffff","tertiaryTextColor":"#7e7e7e","lineColor":"#2f5d8a","textColor":"#14213d","fontFamily":"Arial, Helvetica, sans-serif","edgeLabelBackground":"#ffffff","actorBkg":"#dce8f5","actorBorder":"#2f5d8a","actorTextColor":"#14213d","actorLineColor":"#7e7e7e","signalColor":"#2f5d8a","signalTextColor":"#7e7e7e","noteBkgColor":"#fff5ad","noteTextColor":"#14213d","noteBorderColor":"#2f5d8a","activationBkgColor":"#e8eef5","activationBorderColor":"#2f5d8a","labelBoxBkgColor":"#ffffff","labelBoxBorderColor":"#2f5d8a","labelTextColor":"#14213d","loopTextColor":"#7e7e7e","clusterBkg":"#f2f6fb","clusterBorder":"#8fb0d0","classText":"#14213d"}}}%%
stateDiagram-v2
    direction TB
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

Source: [state-machine-diagram-queue.mmd](diagrams/state-machine-diagram-queue.mmd)

Image for slides: [state-machine-diagram-queue](diagrams/state-machine-diagram-queue.png)

What to say: There are two small machines here, so take them one at a time. A scan starts idle, moves to scanning when SCAN_PAGE arrives, and lands in results or in error, where it stays until the next scan. If a scan stays in scanning for more than 120000 ms, it is stale and goes back to idle, so a stuck scan never blocks the next one. A download item starts pending, becomes active when the queue starts it, and at most 3 items are active at the same time. An active item that fails goes back to pending while it still has attempts left, because maxAttempts is 2, and only becomes failed when its attempts are used up. Neither machine has an end state: a scan stays in results or error until the next scan, and a finished download stays done, failed, or cancelled until you download it again or clear it.

Key terms:

- Transition: an arrow between two states, with a label that says what causes the move.
- Stale: a scan that has been in the scanning state too long, here more than 120000 ms, and is treated as if it never started.

Likely questions:

- Why is the download state called active and not running? Because the code calls it active, and the name matters when you read the queue code.
- Can a finished download ever go back to pending? Yes, choosing download again puts a done, failed, or cancelled item back in pending, and Clear finished removes done, failed, and cancelled items from the queue.

## 6. Activity diagram

The question it answers: what steps does Smart Download take, and what happens when a source fails?

Source: hand-drawn SVG [activity-diagram.svg](diagrams/activity-diagram.svg). Mermaid drew the 13 node flow as one tall column, so this diagram is drawn by hand as a three row snake and the PNG is rendered from the same SVG file.

Image for slides: [activity-diagram](diagrams/activity-diagram.png)

What to say: Smart Download starts with a right-click, not with the popup. The extension asks the page for ranked sources, best first, and only uses sources that actually loaded. It tries up to 5 sources, and if one fails to load it goes back up the right hand edge of the diagram to try the next one. When a source loads, it converts the image only if the format needs to change, and if the browser cannot encode AVIF it falls back to PNG. Then it makes a safe filename, saves the file, and writes a history record.

Key terms:

- Decision diamond: a diamond shape that asks a yes or no question, and the flow follows the matching arrow out of it.
- Loop: a path that goes back to an earlier step, here trying the next source after a failure.

Likely questions:

- How many sources can it try? Up to 5, from at most 8 ranked candidates, and it only tries sources that actually loaded in the page.
- What happens if no source is found at all? The flow takes the No arrow at the first diamond and shows that no source was found, then ends at the "End: nothing saved" node, so nothing is saved.

## How to re-render

Mermaid diagrams (class, sequence, and the two state machines) use Mermaid CLI 12.2.0, which bundles Mermaid 12.4.1. The Mermaid CLI config file lives outside this repo, in the render tools folder. Run from that folder, one line per diagram, for example:

`./node_modules/.bin/mmdc -i <path to docs/diagrams>/sequence-diagram.mmd -o <path to docs/diagrams>/sequence-diagram.svg -b white -p puppeteer.json`

Use the same line with `.png` and `--size 2400` for the slide image. The `.mmd` file in `docs/diagrams/` is the source, and the block in this document must stay byte identical to it. After rendering an SVG, run `python3 add-white-bg.py <path to docs/diagrams>/sequence-diagram.svg` from the render tools folder, which adds a white background rectangle covering the whole viewBox as the first shape, so the SVG stays readable on a dark page. The PNG is rendered on a white background, so it needs no extra step.

Hand-drawn diagrams (use case, component, activity) use the SVG file in `docs/diagrams/` as the source. Edit the SVG, then render the PNG from it at 2400 px wide, for example with a headless Chromium screenshot of a page that shows the SVG at that width. There is no `.mmd` source for these three diagrams.

## Summary

| Diagram | Question answered | Code files it comes from | Source file |
|---|---|---|---|
| Use case diagram | What can a user do with ImgFetch? | `popup/popup.js`, `options/options.js`, `pages/`, `content/scanner.js`, `background/service-worker.js` | `diagrams/use-case-diagram.svg` |
| Component diagram | What are the parts, and which part talks to which? | `popup/popup.js`, `options/options.js`, `pages/`, `content/scanner.js`, `content/overlay.js`, `background/service-worker.js`, `background/idb.js`, `core/`, `offscreen/offscreen.js` | `diagrams/component-diagram.svg` |
| Class diagram | What data does ImgFetch keep, and how does it fit together? | `core/queue.js`, `core/bulk-payload.js`, `core/settings.js`, `core/history.js`, `core/scan-state.js` | `diagrams/class-diagram.mmd` |
| Sequence diagram | In what order do the parts talk when you scan and download? | `popup/popup.js`, `background/service-worker.js`, `content/scanner.js`, `offscreen/offscreen.js` | `diagrams/sequence-diagram.mmd` |
| State machine diagrams | What situations can a scan and a download be in? | `core/scan-state.js`, `core/queue.js` | `diagrams/state-machine-diagram-scan.mmd`, `diagrams/state-machine-diagram-queue.mmd` |
| Activity diagram | What steps does Smart Download take when a source fails? | `background/service-worker.js`, `content/scanner.js`, `offscreen/offscreen.js`, `core/history.js` | `diagrams/activity-diagram.svg` |

## Presentation order and timing

For a 10 to 15 minute talk, present the diagrams in the order they appear in this document.

| Minutes | Part | What to do |
|---|---|---|
| 0 to 1 | Use case diagram | Show what the user can do, in plain words, before any code appears. |
| 1 to 3 | Component diagram | Show the parts and point out that the service worker is the hub. |
| 3 to 5 | Class diagram | Show the data, and say honestly that the code is modules and functions, not classes. |
| 5 to 8 | Sequence diagram | Walk the scan and download story from top to bottom, one message at a time. |
| 8 to 10 | State machine diagrams | Show the scan states first, then the queue states, and stress the retry and the stale scan. |
| 10 to 12 | Activity diagram | Follow the Smart Download loop and the AVIF fallback, which is the most interesting failure path. |
| 12 to 13 | Summary table | Close by linking each diagram back to the code files in the table. |
| 13 to 15 | Questions | Leave this time open, and use the likely questions in each section to prepare. |

Tip: if time runs short, skip the class diagram details and keep the sequence diagram, because the sequence is the one that shows how the extension really works.
