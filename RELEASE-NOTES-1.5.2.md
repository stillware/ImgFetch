## What's new in ImgFetch 1.5.2

### Fixed

- Full-page screenshots no longer show white cut bands at tile seams. A captured tile can come back with its bottom strip shorter than planned or still unpainted, which stitched as a white band. ImgFetch now measures each tile's painted height, retries a tile whose bottom strip is white after a longer paint wait, and re-plans the remaining rows from where the painted content actually ended.
- Stopping a full-page capture early now delivers a clean screenshot cropped to the rows really captured, with no white band at the bottom.

## Install

- **Microsoft Edge:** install version 1.5.2 from the [Edge Add-ons store](https://microsoftedge.microsoft.com/addons/detail/obblfdlgliblmpngaidjianbkahcplea).
- **Google Chrome:** the Chrome Web Store listing is coming soon. Until then, download `imgfetch-1.5.2.zip` below, unzip it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the unzipped folder (it must contain `manifest.json` at the top level).

## Checksum

SHA-256 (imgfetch-1.5.2.zip): 2e0a1bc16a2a402fffa7466e8f696d50a21a653d23729c7edfb651a256e064cc

Full changelog: https://github.com/stillware/ImgFetch/compare/v1.5.1...v1.5.2
