# ImgFetch Privacy Policy

What ImgFetch stores on your device, what it sends, and what it never does.

Applies to: ImgFetch 1.5.2
Last verified: 2026-12-16
Effective date: 2026-10-13

## Short version

ImgFetch does not collect, store, or transmit your browsing activity. It has no account, no server, no analytics, and no telemetry.

## What stays on your device

All of the following stays in your browser, on your device:

| Data | Where it is stored | Notes |
|---|---|---|
| Settings and per-site preferences | `chrome.storage.local` | Your choices in Settings, saved locally |
| Download history | `chrome.storage.local` and IndexedDB | File names, source hosts, formats, sizes, the source link (the full link, including any signed query string or token it carries, kept only on this device until retention or Clear history removes it) and the browser download id in extension storage, and a small preview image per record in IndexedDB. The preview is a thumbnail of at most 120 px. For screenshots, captures and data: downloads it is made from image data already in memory. For a direct web download the extension requests the same image once more after the download, only to build the small local thumbnail; you can turn thumbnails off in Settings, Download history, and then no extra request is ever made. All of it stays on this device only. At most 200 records are kept, for the retention period you set in Settings (30 days by default). Previews take at most 3 MB in total, and Clear history removes everything, including the previews, links and ids. |
| The file counter | `chrome.storage.local` | Used for automatic file naming |
| The last page scan | `chrome.storage.session` | Kept for the browser session only |
| Screenshots and full page capture parts waiting in a preview or editor page | IndexedDB in the browser | Capture records expire after 1 hour, and at most 60 records are kept. Saving a capture downloads it through the browser like any other download |

Downloads themselves are saved by the browser to your Downloads folder, or to the folder you choose when the save dialog is shown.

## What leaves your device

Only network requests that your own actions require:

- **Image downloads and conversions.** When you ask ImgFetch to download or convert an image, it fetches that image from its host. Fetching an image necessarily reveals your IP address to that host, as with any download. ImgFetch adds no cookies or credentials to these requests. The one exception is the Copy Image fallback, which is fetched inside the page and sends the page's own cookies only when the image is on the same origin as the page; a cross-origin image sends no cookies and falls back to copying the visible pixels.
- **Result thumbnails.** When you scan a page, the popup loads small previews directly from the image hosts so you can see what was found, with no referrer. This contacts those hosts, as any image view would. Previews pointing at private-network addresses (like localhost or a router) are not loaded unless the scanned page itself is on that same host. Nothing is sent to ImgFetch or to any third party.
- **History thumbnails for direct downloads.** After a direct web download finishes, the extension requests the same image once more, only to build the small 120 px preview kept with its history record. The request carries no cookies or credentials and reveals only your IP address to that image host, as the download itself already did. The one exception: if that request is refused (for example a login-walled image on the same site as the page it came from, such as a Google Docs image), it is retried once with that site's cookies, exactly as the page and the download itself loaded it; an image on a different site never receives cookies. The thumbnail itself stays on this device. Turning thumbnails off in Settings, Download history stops these requests entirely; existing previews are hidden but kept until you clear history.
- **Google Lens, only if you click it.** The "Search Image with Google Lens" menu item opens a Google Lens tab with the image address so Google can search for it. The full address is sent, including its query string, so if the link is a signed link its token goes to Google too. This happens only after you click the menu item, and private-network, data, and page-local addresses are refused before anything is sent. ImgFetch never contacts Google otherwise, and nothing is sent to ImgFetch servers, because there are none.
- **Redirects on direct downloads.** Downloads ImgFetch fetches itself check every redirect hop before following it and refuse hops to private-network addresses. A direct download is handed to your browser's download manager, which follows redirects itself; ImgFetch checks the starting address and preflights it, but cannot intercept every redirect hop inside the download manager. A hostile image host could therefore redirect a direct download to a private-network address despite those checks.

## What ImgFetch never does

- No analytics, telemetry, crash reporting, or A/B testing.
- No accounts, no sign-in, and no sync to any server.
- No reading of browsing history, bookmarks, cookie values, or page text. Scans look at image elements only, and only when you start a scan. The one cookie use is the history thumbnail retry above, where the browser attaches a site's own cookies to a request for an image from that same site; ImgFetch never sees the cookie values.
- No advertising, no affiliate links, and no data sale. There is no data to sell.

## Permissions

ImgFetch requests only the permissions its features need. The full list, with the reason for each one, is also in [docs/permissions.md](docs/permissions.md).

| Permission | Why ImgFetch needs it |
|---|---|
| `contextMenus` | The right-click ImgFetch menu on images and pages |
| `downloads` | Saving files to your Downloads folder through the browser |
| `storage` | Settings, site preferences, and download history on this device |
| `scripting` | Running the page scanner when you start a scan |
| `activeTab` | Capturing screenshots of the page you invoked ImgFetch from |
| `offscreen` | Format conversion and ZIP building in a hidden document |
| `notifications` | An optional note when a download finishes. You can turn it off in Settings |
| `clipboardWrite` | Copy actions: "Copy Image URL", the Copy button in the screenshot editor, which copies the edited image, and the Copy button on a history row, which copies the downloaded image itself. ImgFetch writes to the clipboard and never reads it |
| `downloads.open` (optional) | Opens a downloaded file in its default app when you click Open on a history row. It is requested only then, from that click; if you decline, the file is shown in its folder instead. It is optional so existing users are not asked for a new permission when the extension updates. |
| Host access (`https://*/*` and `http://*/*`) | Downloading images from the sites you visit |

## Your controls

- **Settings, Privacy:** disable history, shorten its retention (1 to 365 days), export or import settings as JSON, or reset everything.
- **Popup, History:** clear history at any time; clearing also removes the previews, source links and download ids.
- Uninstalling ImgFetch removes its on-device storage with it.

## Contact

Open an issue on the GitHub repository: https://github.com/stillware/ImgFetch/issues

Copyright (C) 2026 Stillware.
