# 0009: File Naming Standard

Status: Accepted
Applies to: ImgFetch 1.2.0
Last verified: 2026-12-03

## Context

Documentation links, validation scripts, and the project structure listing
all refer to files by name. Inconsistent names (mixed case, spaces,
duplicate basenames in different folders) break links, confuse the
structure checker in `scripts/validate.py`, and make a file hard to find
from a reference in an issue or a test failure.

## Decision

Use one standard across the repository:

- Root documents are uppercase: `README.md`, `LICENSE`, `CHANGELOG.md`,
  `CONTRIBUTING.md`, `SECURITY.md`, `PRIVACY.md`, `TERMS.md`, and
  `CODE_OF_CONDUCT.md`.
- Everything under `docs/` is lowercase kebab case, for example
  `docs/user-guide.md`, `docs/security-model.md`, and
  `docs/decisions/0004-full-page-capture-parts-indexeddb.md`.
- Decision records are numbered with a four digit prefix and a kebab case
  title, so they sort in decision order.
- Basenames stay unique across the tree, with four exceptions
  that the validator allows: `README.md` files in separate folders, the
  `messages.json` file inside each `_locales` folder, seven PNG basenames
  shared by design between `assets/readme/` and `store-assets/store/`
  (the same compositions at 1600 by 1000 px and at 1280 by 800 px), and
  `icon-128.png` and `icon-512.png` in `assets/img/`, which are landing
  page copies of the same names in `icons/`.
- Existing files are not renamed for style alone. A rename needs its own
  change that updates every link and checker reference.

## Consequences

A file name in a doc, a test failure, or an issue points at exactly one
file, and new documents have an obvious correct name and place.
The landing page copies `assets/img/icon-128.png` and
`assets/img/icon-512.png` duplicate the extension icons by design,
because the landing page references them by those paths; the validator
allows them as a documented exception and they are not renamed.
The copies share dimensions with the extension icons but are different
file bytes, so they are near duplicates, not byte identical copies.
The seven shared basenames between `assets/readme/` and
`store-assets/store/` are likewise different file bytes at different
sizes, and each folder is owned by a different consumer (the README,
the landing page, the store upload), so no copy is deleted to save
space; see `docs/project-structure.md` for the per folder rationale.
Links stay stable because renames are treated as breaking changes.

Naming judgments recorded 2026-12-03, each kept unchanged with its
reason. `README-package.md` stays: `scripts/package.sh` requires that
exact name and stores it in the zips as `README.md`, so a rename would
need a packaging change for no benefit. The numbered files in
`docs/history/` stay: they are closed historical records that must not
be rewritten, and their index already names each one. The test file
names `test-a1-fringe.mjs`, `test-phase5-bugs.mjs`,
`test-history-b1.mjs`, and `test-history-d4.mjs` stay: each name states
what the suite checks (a Phase 6 A1 rule, Phase 5 bug fixes, history
findings B1 and D4), and renaming them would churn the test tables in
`docs/project-structure.md` and `docs/tests/README.md` for no benefit.
The landing page separation proposal (landing page files under
`assets/site/`) was also declined on 2026-12-03: `assets/` already
separates concerns by subfolder, and the move would break the cached
absolute social preview URL and touch about twenty references for no
behaviour change; see `docs/project-structure.md` for the full reasons.
The cost is occasional verbosity in lowercase kebab case names, accepted
in exchange for predictable paths on case sensitive file systems.
