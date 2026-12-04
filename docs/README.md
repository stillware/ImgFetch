# Documentation

Index of every ImgFetch document, with reading paths for users, contributors and reviewers.

Applies to: ImgFetch 1.2.1
Last verified: 2026-12-03

## Start here

For a user:

1. [README.md](../README.md) for what ImgFetch does, how to install it and the quick start.
2. [user-guide.md](user-guide.md) for task based help with downloads, screenshots, the editor and settings.
3. [limitations.md](limitations.md) for known limits and workarounds.
4. [../PRIVACY.md](../PRIVACY.md) for what data ImgFetch handles and where it stays.

For a contributor:

1. [README.md](../README.md) for the product overview and project structure summary.
2. [../CONTRIBUTING.md](../CONTRIBUTING.md) for setup, checks, conventions and the pull request process.
3. [architecture.md](architecture.md) for components, messages, storage and error handling.
4. [project-structure.md](project-structure.md) for the annotated file tree and naming rules.
5. [build.md](build.md) and [tests/README.md](tests/README.md) for build steps and test suites.
6. [decisions/README.md](decisions/README.md) for the architecture decisions behind the current design.

For a presenter:

1. [README.md](../README.md) for the product overview and the quick start.
2. [presentation-diagrams.md](presentation-diagrams.md) for the seven simplified UML style diagrams (seven images for six diagram types, the state machine has two), talk tracks and likely questions.
3. [user-guide.md](user-guide.md) for task based help with downloads, screenshots, the editor and settings.
4. [architecture.md](architecture.md) for the full component list, message protocol and contributor diagrams.

For a security reviewer:

1. [../SECURITY.md](../SECURITY.md) for supported versions and how to report a vulnerability.
2. [security-model.md](security-model.md) for the threat model, mitigations and accepted risks.
3. [permissions.md](permissions.md) for every permission and host permission, and why each one exists.
4. [../PRIVACY.md](../PRIVACY.md) for the data handling claims to check against the code.
5. [tests/README.md](tests/README.md) for the security suite and how to run it.

## All documents

| Document | Purpose | Audience |
| --- | --- | --- |
| [README.md](../README.md) | Product overview, install steps, quick start, shortcuts, privacy summary and FAQ | user, contributor, reviewer |
| [CHANGELOG.md](../CHANGELOG.md) | Notable changes for each version, grouped by kind of change | user, contributor, reviewer |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Development setup, coding conventions, checks and pull request process | contributor |
| [SECURITY.md](../SECURITY.md) | Supported versions and private vulnerability reporting | reviewer, contributor |
| [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) | Contributor Covenant and how conduct reports are handled | contributor, user |
| [PRIVACY.md](../PRIVACY.md) | Full privacy policy: data handled, storage and permissions | user, reviewer |
| [TERMS.md](../TERMS.md) | Terms of use for the extension | user, reviewer |
| [docs/README.md](README.md) | This index, with a purpose and audience for every document | user, contributor, reviewer |
| [user-guide.md](user-guide.md) | Task based guide to downloads, scanning, screenshots, the editor and settings | user |
| [architecture.md](architecture.md) | Component design, message protocol, storage, security boundaries and error handling | contributor, reviewer |
| [presentation-diagrams.md](presentation-diagrams.md) | Seven simplified UML style diagrams for a classroom presentation, with talk tracks and likely questions | contributor, presenter |
| [project-structure.md](project-structure.md) | Annotated file tree grouped by responsibility, plus naming conventions | contributor |
| [permissions.md](permissions.md) | Each manifest permission, the feature that uses it and what happens without it | user, reviewer |
| [security-model.md](security-model.md) | Threat model, trust boundaries, mitigations, scope and accepted risks | reviewer, contributor |
| [limitations.md](limitations.md) | Known limits by area, with the reason for each limit and any workaround | user, contributor |
| [performance.md](performance.md) | Measured performance numbers and the design choices behind them | contributor, reviewer |
| [build.md](build.md) | Prerequisites, check commands and packaging steps for the release zips | contributor |
| [firefox.md](firefox.md) | Firefox port status, compatibility matrix, build and test notes, known limitations | contributor, reviewer |
| [translating.md](translating.md) | Locale layout, message keys, placeholders and how to add a language | contributor |
| [glossary.md](glossary.md) | Short definitions of terms used in the code and the docs | user, contributor, reviewer |
| [manual-frame-time.md](manual-frame-time.md) | Phase 6 item 6 G5 manual worst-frame check, DevTools Performance steps for the owner | contributor |
| [security-review.md](security-review.md) | Phase 5 Part H hostile security review: checklist, fixes, accepted risks | reviewer, contributor |
| [tests/README.md](tests/README.md) | Test suite list (50 unit suites, 453641 checks), run commands, prerequisites and expected counts | contributor, reviewer |
| [tests/manual-test-checklist.md](tests/manual-test-checklist.md) | Manual checks that need a human, a real browser or real hardware | contributor, reviewer |
| [tests/test-report.md](tests/test-report.md) | Generated record of the latest automated test run | contributor, reviewer |
| [../tests/test-e2e/README.md](../tests/test-e2e/README.md) | End-to-end suite guide, fixtures and result files | contributor |
| [decisions/README.md](decisions/README.md) | Index of architecture decision records and their status | contributor, reviewer |
| [history/README.md](history/README.md) | Index of historical build and audit records from earlier work | contributor, reviewer |
| [store-assets/store-listing.md](../store-assets/store-listing.md) | Store listing text, permission justifications and the pre-submission checklist | contributor, reviewer |

Individual decision records are listed in [decisions/README.md](decisions/README.md), and individual historical records are listed in [history/README.md](history/README.md). Those two indexes are the single place that names each record, so this index stays short and no document is listed twice.
