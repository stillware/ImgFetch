# 0010: UI Redesign Round 12

Status: Accepted
Applies to: ImgFetch 1.2.1
Last verified: 2026-11-29

## Context

ImgFetch 1.1.1 worked, but its interface was built screen by screen with
no shared design language: colours, spacing, type and icons differed
between the popup, Settings, the editor and the other pages, and the popup
hero and home spacing had known defects. The owner supplied approved
mockups and a design kit. Round 12 redesigned the whole interface to those
mockups in seven phases, and version 1.2.0 carries the result. The manifest
stayed at version 1.1.1 through the redesign; no release was cut from the
redesign work itself.

## Decision

Rebuild the interface on one shared foundation and restyle every screen
from it:

- Foundation: shared design tokens in `shared/ui.css` for colours, type,
  spacing, motion and radii, and a blocking theme script,
  `shared/theme-init.js`, that sets `data-theme` before first paint so the
  theme never flashes. The Inter typeface (five woff2 subsets) and the
  Lucide icon sprite ship inside the package in `shared/assets/`; no font
  or icon is fetched from the network.
- Popup: a fixed 400 by 560 px window with the new hero "Find. Select.
  Download." and a hero stack drawn as a single inline SVG
  (`shared/assets/hero-g1.svg`, `hero-g2.svg`, `hero-g4.svg`), format
  chips in place of the format dropdown, a results summary, relative
  history times, and format badges on history rows.
- Settings, the screenshot editor, the Parts page, Welcome, Capture
  preview, Image info and Rename: restyled from the same shared
  components, with a 264 px Settings sidebar, grouped navigation, theme
  preview cards, radio cards, segmented controls and a save pill.
- Brand: a new vector brand mark, `shared/assets/brand-mark.svg`, and all
  five toolbar icons replaced from the supplied assets; the old CSS
  gradient tile and glow around the logo are removed on every page.
- History: thumbnails in the popup and in Settings, 120 by 120 cover
  crops capped at 12 KB each and 3 MB in total, with the oldest
  thumbnails dropped first. The "Show thumbnails in history" setting is
  on by default. History rows also gained Open and Copy actions.
- The redesign added one optional permission, `downloads.open`, requested
  only when the user clicks Open on a history row. No required permission
  was added.
- The work in Phases 4 and 5 also added Settings search and fixed the
  defects the redesign exposed, including the hero stack clipping, the
  home spacing overflow in German and French, and the invisible Welcome
  steps. The full list is in the [1.2.0 entry in the
  changelog](../../CHANGELOG.md).
- Screenshots and promo art were not regenerated from the new mark. The
  README and store screenshots still show the old mark where it is
  visible, and the owner retakes them at release.

## Update (2026-11-26)

The screenshots and promo art were regenerated from the new mark on 2026-11-26, from real captures of the redesigned extension: the store and README images, the marquee, the social preview, and the owner-picked promo tile variant B. The README and store screenshots now show the redesigned interface with the new mark, so the statement above that they still show the old mark no longer holds.

## Consequences

Every screen now shares the same tokens, type, icons and motion, so a new
screen has an obvious correct look and the theme applies before first
paint.
The cost is new interface strings in all 21 locales, with translations
produced with AI assistance and not reviewed by native speakers.
The fixed 400 by 560 px popup leaves little spare space when a locale
title is long: in German the bottom spacer of the home view is 0.23 px at
DPR 1, so a longer title in a future locale could make the home view
scroll.
The old screenshots and promo art still show the old mark, so the store
listing and README do not yet show the redesigned interface until the
owner retakes them.
