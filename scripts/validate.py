#!/usr/bin/env python3
# ImgFetch - smart image downloader
# Copyright (C) 2026 ImgFetch Developer
#
# This program is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this program. If not, see <https://www.gnu.org/licenses/>.
"""ImgFetch static validation: JSON, JS syntax, manifest sanity, no remote code."""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Allow running against an extracted zip: pass the directory as argv[1].
# Files that live in the project but are excluded from store zips.
ZIP_EXCLUDED = {
    'assets/brand/', 'assets/brand/imgfetch-mark-exact.svg',
    'assets/brand/imgfetch-mark-master.png',
    'assets/readme/', 'assets/readme/editor-crop.png',
    'assets/readme/editor-tools-copy-save.png',
    'assets/readme/fullpage-parts-overview.png',
    'assets/readme/hero-scan-and-save.png',
    'assets/readme/languages-and-settings.png',
    'assets/readme/privacy-no-tracking.png',
    'assets/readme/quality-and-formats.png', 'assets/readme/rtl-arabic.png',
    'assets/readme/scan-select-download.png',
    'assets/readme/screenshot-modes.png',
    'assets/readme/social-preview-1280x640.png',
    'store-assets/', 'store-assets/promo-tile-440x280.png',
    'store-assets/promo-marquee-1400x560.png',
    'store-assets/store/', 'store-assets/store/editor-crop.png',
    'store-assets/store/fullpage-parts-overview.png',
    'store-assets/store/hero-scan-and-save.png',
    'store-assets/store/quality-and-formats.png',
    'store-assets/store/scan-select-download.png',
    'store-assets/store/screenshot-modes.png',
    'MANUAL_MATRIX_CHECKLIST.md',
    # GitHub Pages landing page files (see SITE_FILES below): they live
    # at the repo root because Pages serves the root, they are not part
    # of the extension, and scripts/package.sh never includes them.
    'index.html', '404.html', 'robots.txt', 'sitemap.xml', '.nojekyll',
    'google47c418cf8c906833.html',
    'assets/css/', 'assets/js/', 'assets/img/',
    # Classroom diagrams: docs/diagrams/ is not in the package.sh
    # allowlist, so none of its folders ships in a store zip.
    'docs/diagrams/mmd/', 'docs/diagrams/svg/', 'docs/diagrams/png/',
}
# Landing page (GitHub Pages) site files. The repository root also hosts
# the landing page for https://stillware.github.io/ImgFetch/, and Pages
# serves the repository root, so these files must stay at the root with
# these exact names and paths. They are not extension pages: GitHub Pages
# is not an MV3 page, so the extension CSP does not apply to them, and
# they are never shipped in a store or release zip (package.sh uses an
# allowlist that does not include them). Site files are exempt only from
# the extension-only checks (the MV3 inline script rule, the extension
# HTML page GPL notice rule, and the extension file reference rules).
# Checks that make sense for any file in the repo (no em dashes, no
# secrets, the licence header rule for files that can carry a header)
# still apply to them.
SITE_FILES = {
    'index.html', '404.html', 'robots.txt', 'sitemap.xml', '.nojekyll',
    'google47c418cf8c906833.html',
    'assets/css/style.css', 'assets/js/main.js',
}
SITE_DIRS = {
    'assets/css/', 'assets/js/', 'assets/img/',
}
# Google Search Console verification file: its content is issued by
# Google and any change breaks verification, so it cannot carry a
# licence header or a GPL notice. It is exempt from both checks below.
GOOGLE_VERIFICATION_FILE = 'google47c418cf8c906833.html'


def is_site_file(rel):
    """True when rel is a landing page file or lives under a site folder."""
    posix = rel.as_posix()
    if posix in SITE_FILES:
        return True
    return any(posix.startswith(d) for d in SITE_DIRS)

# Argument parsing: one optional positional directory and the --package
# flag. --package means the target is an extracted release zip: the
# packager ships no docs/ tree (except the three shipped guides) and the
# short package README, so the docs listing check and the README version
# line are skipped for that target. The normal repo run (no flag) still
# enforces every docs check exactly as before.
PACKAGE_MODE = "--package" in sys.argv
_argv = [a for a in sys.argv[1:] if a != "--package"]
if len(_argv) > 1:
    print("usage: validate.py [--package] [directory]")
    sys.exit(2)
if _argv:
    ROOT = Path(_argv[0]).resolve()
# IS_ZIP: validating an extracted store zip (not the dev tree).
# docs/project-structure.md documents the repo tree; the zip holds a subset,
# so the reverse tree check (every tree entry exists on disk) is skipped for
# zips.
IS_ZIP = bool(_argv) or PACKAGE_MODE

# Folders the static checks never descend into: build output, VCS metadata,
# private notes and hidden folders (any directory starting with ".").
SKIP_DIR_NAMES = {"node_modules", ".git", "dist", "private", "hidden", "local"}


def skipped(rel):
    """True when rel is a .pyc file or lives under a skipped folder."""
    if rel.suffix == ".pyc":
        return True
    for part in rel.parts[:-1]:  # directory components only, not the file name
        if part in SKIP_DIR_NAMES or part.startswith("."):
            return True
    return False


failures = []


def fail(msg):
    failures.append(msg)
    print(f"FAIL: {msg}")


def ok(msg):
    print(f"ok: {msg}")


# 1. manifest.json parses and has required MV3 fields.
manifest_path = ROOT / "manifest.json"
try:
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    ok("manifest.json is valid JSON")
except Exception as e:
    fail(f"manifest.json invalid: {e}")
    manifest = {}

for field in ["manifest_version", "name", "version", "background", "action"]:
    if field not in manifest:
        fail(f"manifest missing required field: {field}")
if manifest.get("manifest_version") != 3:
    fail("manifest_version must be 3")

# Every file referenced by the manifest must exist.
refs = []
bg = manifest.get("background", {})
if isinstance(bg, dict) and bg.get("service_worker"):
    refs.append(bg["service_worker"])
action = manifest.get("action", {})
if isinstance(action, dict):
    if action.get("default_popup"):
        refs.append(action["default_popup"])
if manifest.get("options_page"):
    refs.append(manifest["options_page"])
for size, path in (manifest.get("icons") or {}).items():
    refs.append(path)
for path in refs:
    if not (ROOT / path).exists():
        fail(f"manifest references missing file: {path}")
if refs:
    ok(f"all {len(refs)} manifest file references exist")

# 2. JS syntax check with node.
js_files = sorted(ROOT.rglob("*.js")) + sorted(ROOT.rglob("*.mjs"))
if not js_files:
    fail("no JS files found")
node_ok = True
for f in js_files:
    rel = f.relative_to(ROOT)
    if skipped(rel):
        continue
    r = subprocess.run(["node", "--check", str(f)], capture_output=True, text=True)
    if r.returncode != 0:
        node_ok = False
        fail(f"syntax error in {rel}: {r.stderr.strip()[:300]}")
if node_ok:
    ok(f"node --check passed for {len(js_files)} JS files")

# 3. No remote code: extension JS/HTML must not fetch remote scripts.
remote_re = re.compile(r"""src\s*=\s*["']https?://|from\s+["']https?://|import\s*\(\s*["']https?://""")
for f in list(ROOT.rglob("*.js")) + list(ROOT.rglob("*.mjs")) + list(ROOT.rglob("*.html")):
    rel = f.relative_to(ROOT)
    if skipped(rel) or rel.parts[0] in ("docs", "hidden", "tests"):
        continue
    try:
        text = f.read_text(encoding='utf-8')
    except Exception:
        continue
    for i, line in enumerate(text.splitlines(), 1):
        if remote_re.search(line):
            fail(f"remote code reference in {rel}:{i}: {line.strip()[:100]}")
ok("no remote script references in extension code")

# 3b. No inline scripts: MV3's CSP blocks them, so every page script must be
# external (this silently broke pages/annotate.html once, never again).
# Landing page files are exempt: GitHub Pages is not an MV3 page, and
# index.html needs a tiny inline theme script before first paint plus a
# JSON-LD block, while 404.html needs the same theme script.
inline_re = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>", re.IGNORECASE)
for f in ROOT.rglob("*.html"):
    rel = f.relative_to(ROOT)
    if skipped(rel) or rel.parts[0] in ("docs", "hidden"):
        continue
    if is_site_file(rel):
        continue
    try:
        text = f.read_text(encoding='utf-8')
    except Exception:
        continue
    if inline_re.search(text):
        fail(f"inline <script> in {rel}, MV3 CSP blocks it; use an external file")
ok("no inline scripts in extension pages")

# 4. No innerHTML with untrusted data patterns (quick heuristic).
dangerous = re.compile(r"\.innerHTML\s*=")
for f in list(ROOT.rglob("*.js")) + list(ROOT.rglob("*.mjs")):
    rel = f.relative_to(ROOT)
    if skipped(rel) or rel.parts[0] in ("docs", "hidden", "tests"):
        continue
    text = f.read_text(encoding="utf-8")
    if dangerous.search(text):
        fail(f"{rel} uses innerHTML (use textContent/DOM instead)")

# 5. Permissions used in code should be declared (spot check).
declared = set(manifest.get("permissions", []))
code = "\n".join(
    f.read_text(encoding="utf-8")
    for f in list(ROOT.rglob("*.js")) + list(ROOT.rglob("*.mjs"))
    if not skipped(f.relative_to(ROOT))
    and f.relative_to(ROOT).parts[0] not in ("docs", "hidden", "tests")
)
for perm, api in {
    "contextMenus": "contextMenus",
    "downloads": "downloads.download",
    "storage": "storage.local",
    "scripting": "scripting.executeScript",
    "offscreen": "offscreen.createDocument",
    "notifications": "notifications.create",
}.items():
    if api in code and perm not in declared:
        fail(f"code uses chrome.{api} but '{perm}' not declared")
ok("permission usage matches declarations")

# 5b. Firefox manifest: derive it to a temp location (never into the
# repo root) and check it against the root manifest. Skipped for
# extracted store zips, which ship no scripts/ folder.
firefox_generator = ROOT / "scripts" / "make-firefox-manifest.mjs"
if IS_ZIP:
    ok("Firefox manifest check skipped for extracted zip (no generator shipped)")
elif not firefox_generator.exists():
    fail("scripts/make-firefox-manifest.mjs is missing")
else:
    firefox_manifest = {}
    with tempfile.TemporaryDirectory(prefix="imgfetch-firefox-") as firefox_tmp:
        firefox_path = Path(firefox_tmp) / "manifest.json"
        gen = subprocess.run(
            ["node", str(firefox_generator), str(manifest_path), str(firefox_path)],
            capture_output=True, text=True)
        if gen.returncode != 0:
            fail(f"Firefox manifest generator failed: {(gen.stderr or '').strip()[:300]}")
        else:
            try:
                firefox_manifest = json.loads(firefox_path.read_text(encoding='utf-8'))
                ok("derived Firefox manifest is valid JSON")
            except Exception as e:
                fail(f"derived Firefox manifest invalid: {e}")
    if firefox_manifest:
        firefox_refs = []
        firefox_bg = firefox_manifest.get("background", {})
        if isinstance(firefox_bg, dict):
            firefox_refs.extend(firefox_bg.get("scripts", []) or [])
            if "service_worker" in firefox_bg:
                fail("Firefox manifest still has a service_worker key")
            if firefox_bg.get("scripts") != ([bg.get("service_worker")] if isinstance(bg, dict) else []):
                fail("Firefox background scripts do not match the root service_worker")
            if isinstance(bg, dict) and "type" in bg and firefox_bg.get("type") != bg["type"]:
                fail("Firefox background type does not match the root background type")
        firefox_action = firefox_manifest.get("action", {})
        if isinstance(firefox_action, dict):
            if firefox_action.get("default_popup"):
                firefox_refs.append(firefox_action["default_popup"])
            firefox_refs.extend((firefox_action.get("default_icon") or {}).values())
        if firefox_manifest.get("options_page"):
            firefox_refs.append(firefox_manifest["options_page"])
        firefox_refs.extend((firefox_manifest.get("icons") or {}).values())
        for path in firefox_refs:
            if not (ROOT / path).exists():
                fail(f"Firefox manifest references missing file: {path}")
        if firefox_refs:
            ok(f"all {len(firefox_refs)} Firefox manifest file references exist")
        firefox_perms = firefox_manifest.get("permissions", [])
        expected_firefox_perms = [p for p in manifest.get("permissions", []) if p != "offscreen"]
        if firefox_perms != expected_firefox_perms:
            fail(f"Firefox permissions {firefox_perms} do not equal root permissions minus offscreen")
        if "offscreen" in firefox_perms:
            fail("Firefox manifest still has the offscreen permission")
        if "minimum_chrome_version" in firefox_manifest:
            fail("Firefox manifest still has minimum_chrome_version")
        for perm, api in {
            "contextMenus": "contextMenus",
            "downloads": "downloads.download",
            "storage": "storage.local",
            "scripting": "scripting.executeScript",
            "notifications": "notifications.create",
        }.items():
            if api in code and perm not in firefox_perms:
                fail(f"code uses chrome.{api} but '{perm}' not declared in Firefox manifest")
        ok("Firefox permission usage matches declarations")
        gecko = ((firefox_manifest.get("browser_specific_settings") or {}).get("gecko") or {})
        if gecko.get("id") != "imgfetch@stillware":
            fail(f"Firefox gecko id is {gecko.get('id')!r}, expected 'imgfetch@stillware'")
        if gecko.get("strict_min_version") != "142.0":
            fail(f"Firefox strict_min_version is {gecko.get('strict_min_version')!r}, expected '142.0'")
        if gecko.get("data_collection_permissions") != {"required": ["none"]}:
            fail("Firefox data_collection_permissions is not {'required': ['none']}")
        if gecko.get("id") == "imgfetch@stillware" and gecko.get("strict_min_version") == "142.0":
            ok("Firefox gecko id, strict_min_version and data collection declaration are correct")
        stripped_root = {k: v for k, v in manifest.items()
                         if k not in ("background", "permissions", "minimum_chrome_version", "commands")}
        stripped_firefox = {k: v for k, v in firefox_manifest.items()
                            if k not in ("background", "permissions", "browser_specific_settings",
                                         "commands", "optional_host_permissions")}
        if stripped_firefox != stripped_root:
            fail("Firefox manifest other fields do not match the root manifest")
        else:
            ok("Firefox manifest preserves all other root fields")
        if firefox_manifest.get("optional_host_permissions") != manifest.get("host_permissions", []):
            fail("Firefox optional_host_permissions do not equal root host_permissions")
        else:
            ok("Firefox optional_host_permissions match host_permissions")
        expected_commands = json.loads(json.dumps(manifest.get("commands", {})))
        for name, key in {"imgfetch-scan-page": "Alt+Shift+S",
                          "imgfetch-capture-element": "Alt+Shift+C"}.items():
            if name in expected_commands and "suggested_key" in expected_commands[name]:
                expected_commands[name]["suggested_key"]["default"] = key
        if firefox_manifest.get("commands") != expected_commands:
            fail("Firefox commands do not match root commands with Firefox key overrides")
        else:
            ok("Firefox commands match root commands with Firefox key overrides")


# 6. Brand check: user-visible name should be ImgFetch, either directly or
# through the chrome.i18n manifest key __MSG_appName__.
brand_name = manifest.get("name")
if brand_name not in ("ImgFetch", "__MSG_appName__"):
    fail(f"manifest name is {brand_name!r}, expected 'ImgFetch' or '__MSG_appName__'")
elif brand_name == "__MSG_appName__":
    # The _locales tree is added by a later change; skip gracefully until then.
    locales_dir = ROOT / "_locales"
    if not locales_dir.is_dir():
        ok("manifest uses __MSG_appName__; _locales not present yet, appName sub-check skipped")
    else:
        try:
            app_name_msg = json.loads((locales_dir / "en" / "messages.json").read_text(encoding="utf-8"))
            app_name = (app_name_msg.get("appName") or {}).get("message")
        except Exception as e:
            fail(f"_locales/en/messages.json unreadable: {e}")
            app_name = None
        if app_name == "ImgFetch":
            ok("manifest __MSG_appName__ resolves to 'ImgFetch' via _locales/en/messages.json")
        elif app_name is not None:
            fail(f"_locales/en/messages.json appName is {app_name!r}, expected 'ImgFetch'")
else:
    ok("manifest name is ImgFetch")

# 7. B5: docs/project-structure.md documents the real file tree.
# The tree lists basenames under each directory, so match on basenames
# (they are unique in this project, enforced below).
readme_text = (ROOT / "README.md").read_text(encoding="utf-8")
struct_path = ROOT / "docs" / "project-structure.md"
if PACKAGE_MODE:
    # The packager ships no docs/project-structure.md, so there is no
    # listing to check against in package mode.
    struct_text = ""
else:
    try:
        struct_text = struct_path.read_text(encoding="utf-8")
        ok("docs/project-structure.md is readable")
    except Exception as e:
        fail(f"docs/project-structure.md is unreadable: {e}")
        struct_text = ""
tree_files = []
for f in sorted(ROOT.rglob("*")):
    if not f.is_file():
        continue
    rel = f.relative_to(ROOT)
    if skipped(rel):
        continue
    if "__pycache__" in rel.parts or rel.suffix == ".pyc":
        continue
    # Generated e2e evidence, lives in TEST_REPORT.md, not in the zip.
    if rel.match("tests/test-e2e/results-*.json"):
        continue
    tree_files.append(rel.as_posix())
# _locales/**/messages.json shares one basename across 21 locale folders by
# design, so it is ignored in the uniqueness check. README.md is
# conventional in subdirectories; allow it to repeat.
# README images (assets/readme/, 1600x1000) and store screenshots
# (store-assets/store/, 1280x800) are size variants of the same
# compositions, so seven basenames appear in both folders by design.
# Landing page copies assets/img/icon-128.png and assets/img/icon-512.png
# duplicate icons/icon-128.png and icons/icon-512.png by design: the
# landing page references them by those paths (see ADR 0009).
dupes_scope = [
    p for p in tree_files
    if not (p.startswith("_locales/") and Path(p).name == "messages.json")
    and not p.startswith("assets/readme/")
    and not p.startswith("store-assets/store/")
    and p not in ("assets/img/icon-128.png", "assets/img/icon-512.png")
]
basenames = [Path(p).name for p in dupes_scope]
dupes = {b for b in basenames if b != 'README.md' and basenames.count(b) > 1}
if dupes:
    fail(f"basename check needs unique names, duplicates: {sorted(dupes)}")
missing_from_tree = [] if PACKAGE_MODE else [p for p in tree_files if Path(p).name not in struct_text]
for p in missing_from_tree:
    fail(f"project-structure.md does not mention real project file: {p}")
if PACKAGE_MODE:
    ok("docs/project-structure.md listing check skipped in package mode (docs not shipped)")
elif not missing_from_tree and not dupes:
    ok(f"project-structure.md mentions all {len(tree_files)} project files")
# Reverse direction: names listed in the tree block must exist.
# Skipped for extracted store zips (the tree documents the full repo).
listed_names = set()
for line in struct_text.splitlines():
    m = re.search(r"[├└]──\s+([^\s#]+)", line)
    if m:
        listed_names.add(m.group(1).strip())
known_basenames = {Path(p).name for p in tree_files}
reverse_bad = 0
zip_excluded_basenames = {Path(p.rstrip('/')).name for p in ZIP_EXCLUDED}
if IS_ZIP:
    ok("project-structure.md tree reverse check skipped for extracted zip")
else:
    for name in sorted(listed_names):
        # Project-only files (brand assets, store graphics, manual matrix) are
        # excluded from store zips; do not fail when validating an extracted zip.
        # The tree lists basenames, so match on basename as well as full path.
        if (name in ZIP_EXCLUDED or name.rstrip('/') in zip_excluded_basenames
                or any(name == p or p.startswith(name) for p in ZIP_EXCLUDED)):
            continue
        if name.endswith('/'):
            # Directory entry: must exist as a directory somewhere in the tree.
            # The tree's first line names the project root itself; allow it.
            stripped = name.rstrip('/')
            if stripped in (".", ROOT.name):
                continue
            found = any(
                (ROOT / p / stripped).is_dir()
                for p in [Path('.'), Path('tests'), Path('scripts'), Path('docs'), Path('assets')]
            ) or (ROOT / stripped).is_dir()
            if not found:
                fail(f"project-structure.md lists unknown directory: {name}")
                reverse_bad += 1
        elif "/" in name:
            if not (ROOT / name).exists():
                fail(f"project-structure.md lists missing path: {name}")
                reverse_bad += 1
        elif name not in known_basenames:
            fail(f"project-structure.md lists unknown file: {name}")
            reverse_bad += 1
    if reverse_bad == 0:
        ok("project-structure.md tree entries all exist")

# 7b. B5: docs/diagrams/ holds one .mmd, one .svg and one .png per diagram.
# The three folders must hold the same base names, and nothing else may sit
# in them, so a diagram is never shipped without its source or its images.
# Skipped for extracted store zips: the packager ships no docs/diagrams/.
diagrams_bad = []
if PACKAGE_MODE:
    ok("docs/diagrams folder check skipped in package mode (docs not shipped)")
else:
    diagrams_root = ROOT / "docs" / "diagrams"
    if not diagrams_root.is_dir():
        fail("docs/diagrams/ is missing")
    else:
        folders = {"mmd": ".mmd", "svg": ".svg", "png": ".png"}
        stems = {}
        for folder, ext in folders.items():
            folder_path = diagrams_root / folder
            if not folder_path.is_dir():
                fail(f"docs/diagrams/{folder}/ is missing")
                continue
            for entry in sorted(folder_path.iterdir()):
                if not entry.name.endswith(ext):
                    diagrams_bad.append(
                        f"docs/diagrams/{folder}/{entry.name} is not a {ext} file"
                    )
            stems[folder] = sorted(
                p.stem for p in folder_path.glob(f"*{ext}")
            )
        for stem in stems.get("mmd", []):
            if stem not in stems.get("svg", []):
                diagrams_bad.append(
                    f"docs/diagrams/mmd/{stem}.mmd has no matching svg"
                )
            if stem not in stems.get("png", []):
                diagrams_bad.append(
                    f"docs/diagrams/mmd/{stem}.mmd has no matching png"
                )
        for stem in stems.get("svg", []):
            if stem not in stems.get("mmd", []):
                diagrams_bad.append(
                    f"docs/diagrams/svg/{stem}.svg has no matching mmd"
                )
        for stem in stems.get("png", []):
            if stem not in stems.get("mmd", []):
                diagrams_bad.append(
                    f"docs/diagrams/png/{stem}.png has no matching mmd"
                )
        for b in diagrams_bad:
            fail(b)
        if not diagrams_bad:
            total = sum(len(v) for v in stems.values())
            ok(
                f"docs/diagrams holds {len(stems['mmd'])} diagrams in "
                f"mmd/, svg/ and png/ ({total} files)"
            )

# 8. B5: every export from core/*.js must be used somewhere (no dead exports).
# Dev-tree check only: the store zip excludes tests/, which exercise some
# exports, so this does not apply to extracted zips.
search_roots = [
    f
    for f in list(ROOT.rglob("*.js")) + list(ROOT.rglob("*.mjs"))
    if not skipped(f.relative_to(ROOT))
    and f.relative_to(ROOT).parts[0] not in ("docs", "hidden", "dist", "node_modules")
]
if IS_ZIP:
    ok("dead-exports check skipped for extracted zip (tests/ not shipped)")
else:
    core_exports = {}
    for f in sorted((ROOT / "core").glob("*.js")):
        text = f.read_text(encoding='utf-8')
        for m in re.finditer(
            r"export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)", text
        ):
            core_exports.setdefault(m.group(1), f.name)
        for m in re.finditer(r"export\s*\{\s*([^}]+?)\s*\}", text):
            for part in m.group(1).split(","):
                nm = part.strip().split(" as ")[-1].strip()
                if nm and re.match(r"^[A-Za-z_$][\w$]*$", nm):
                    core_exports.setdefault(nm, f.name)
    dead = []
    for name, deffile in sorted(core_exports.items()):
        hits = 0
        for f in search_roots:
            n = len(re.findall(r"\b" + re.escape(name) + r"\b", f.read_text(encoding='utf-8')))
            if f.name == deffile:
                n = max(0, n - 1)  # the export declaration itself doesn't count
            hits += n
            if hits > 0:
                break
        if hits == 0:
            dead.append(f"core/{deffile} exports '{name}' but nothing uses it")
    for d in dead:
        fail(d)
    if not dead:
        ok(f"all {len(core_exports)} core exports are used somewhere")

# 9. B5: forbidden patterns in shipped extension code.
forbidden = [
    (re.compile(r"\beval\s*\("), "eval()"),
    (re.compile(r"\bnew\s+Function\s*\("), "new Function()"),
    (re.compile(r"\bconsole\.log\s*\("), "console.log (use console.debug)"),
    (re.compile(r"\bTODO\b|\bFIXME\b|\bXXX\b"), "TODO/FIXME marker"),
]
prod_js = [
    f
    for f in search_roots
    if f.relative_to(ROOT).parts[0] not in ("tests", "scripts")
]
for rx, label in forbidden:
    hits = []
    for f in prod_js:
        for i, line in enumerate(f.read_text(encoding='utf-8').splitlines(), 1):
            if rx.search(line):
                hits.append(f"{f.relative_to(ROOT)}:{i}")
    for h in hits:
        fail(f"forbidden pattern {label} in {h}")
    if not hits:
        ok(f"no {label} in shipped code")

# 9c. About page must carry the GPL section 5d notice (Appropriate Legal
# Notices) and must not point at docs/ paths that are not shipped.
about_html = (ROOT / "options" / "options.html").read_text(encoding='utf-8')
for snippet in [
    "ABSOLUTELY NO WARRANTY",
    "GNU General Public License v3 or later",
    "aboutLicenceLink",
]:
    if snippet not in about_html:
        fail(f"options/options.html About section is missing: {snippet!r}")
if "docs/PRIVACY.md" in about_html:
    fail("About section still points at docs/PRIVACY.md (not shipped)")
if not [l for l in about_html.splitlines() if 'id="aboutLicence"' in l]:
    fail("About section is missing the licence notice paragraph")
if "ABSOLUTELY NO WARRANTY" in about_html:
    ok("About section carries the GPL legal notice")

print()
# 9b. Licence headers: every shipped .js/.mjs/.html/.css must carry the
# GPL header ("Copyright (C) 2026 ImgFetch Developer") near the top.
header_marker = "Copyright (C) 2026 ImgFetch Developer"
headerless = []
for f in list(ROOT.rglob("*.js")) + list(ROOT.rglob("*.mjs")) + \
        list(ROOT.rglob("*.html")) + list(ROOT.rglob("*.css")):
    rel = f.relative_to(ROOT)
    if skipped(rel) or rel.parts[0] in ("docs", "hidden", "dist", "node_modules"):
        continue
    # The Google verification file must stay byte identical, so it
    # cannot carry a header (see GOOGLE_VERIFICATION_FILE above).
    if rel.as_posix() == GOOGLE_VERIFICATION_FILE:
        continue
    head = f.read_text(encoding="utf-8", errors="replace")[:2000]
    if header_marker not in head:
        headerless.append(str(rel))
for h in headerless:
    fail(f"missing licence header: {h}")
if not headerless:
    ok("all shipped JS/HTML/CSS files carry the licence header")

# 9d. Every extension .html page must carry the GPL notice near the top
# (same marker and 2000-char window as the licence-header check).
# Landing page files are exempt: they are not extension pages, and the
# licence header check above already covers index.html and 404.html.
html_bad = []
for f in ROOT.rglob("*.html"):
    rel = f.relative_to(ROOT)
    if skipped(rel) or rel.parts[0] in ("docs", "hidden", "dist", "node_modules"):
        continue
    if is_site_file(rel):
        continue
    head = f.read_text(encoding="utf-8", errors="replace")[:2000]
    if header_marker not in head:
        html_bad.append(str(rel))
for h in html_bad:
    fail(f"missing GPL notice in extension HTML page: {h}")
if not html_bad:
    ok("all extension HTML pages carry the GPL notice")

print()
if failures:
    print(f"{len(failures)} FAILURE(S) in static checks")
    sys.exit(1)
print("ALL STATIC CHECKS PASSED, running docs/claims linter...")

# 10. Docs/claims linter (final-round pattern check #9): README, CHANGELOG,
# docs and the manifest must agree with each other and with reality.
# Test counts are generated by RUNNING the tests, never typed by hand.
import os

manifest_version = manifest.get("version", "")

# 10a. Version: README's "Version X" line and CHANGELOG must name the
# manifest version.
if PACKAGE_MODE:
    # The shipped README is the short package README (README-package.md),
    # which carries no version line; the version is still checked in the
    # manifest itself and in CHANGELOG.md below.
    ok("README version line skipped in package mode (short package README)")
elif f"Version {manifest_version}" not in readme_text:
    fail(f"README does not state 'Version {manifest_version}' (manifest)")
else:
    ok(f"README states Version {manifest_version}")
changelog_text = (ROOT / "CHANGELOG.md").read_text(encoding='utf-8')
if manifest_version not in changelog_text:
    fail(f"CHANGELOG.md does not mention version {manifest_version}")
else:
    ok(f"CHANGELOG.md mentions version {manifest_version}")

# 10b. Shortcuts: every suggested_key in the manifest must appear in README.
suggested = []
for cmd, spec in (manifest.get("commands") or {}).items():
    key = ((spec or {}).get("suggested_key") or {}).get("default")
    if key:
        suggested.append(key)
missing_keys = [k for k in suggested if k not in readme_text]
if missing_keys:
    fail(f"README shortcut list misses manifest suggested keys: {missing_keys}")
else:
    ok(f"README lists all {len(suggested)} manifest suggested shortcuts")

# 10c. Permissions: docs/permissions.md must justify every manifest permission.
perms_doc = (ROOT / "docs" / "permissions.md").read_text(encoding='utf-8')
missing_perms = [p for p in declared if p not in perms_doc]
if missing_perms:
    fail(f"docs/permissions.md does not mention permissions: {missing_perms}")
else:
    ok(f"docs/permissions.md covers all {len(declared)} permissions")
# 10c2. Optional permissions: docs/permissions.md must justify every
# optional manifest permission too (B2: downloads.open).
optional_declared = manifest.get("optional_permissions", [])
missing_optional = [p for p in optional_declared if p not in perms_doc]
if missing_optional:
    fail(f"docs/permissions.md does not mention optional permissions: {missing_optional}")
else:
    ok(f"docs/permissions.md covers all {len(optional_declared)} optional permissions")

# 10d. Test counts: run every tests/test-*.mjs, parse "N passed", and require
# the project-structure.md tree comment for that file to state the same N.
test_env = dict(os.environ)
# Dev-only test dependencies (jsdom) live outside the repo. Point
# IMGFETCH_TESTDEPS at the folder holding them; unset, the jsdom suite
# self-skips and its count check is waived.
testdeps = os.environ.get("IMGFETCH_TESTDEPS")
local_jsdom = Path(testdeps) / "node_modules" if testdeps else None
if local_jsdom is not None and not local_jsdom.is_dir():
    fail(f"IMGFETCH_TESTDEPS is set but '{local_jsdom}' does not exist")
elif local_jsdom is not None:
    test_env["NODE_PATH"] = str(local_jsdom) + (
        ":" + test_env["NODE_PATH"] if test_env.get("NODE_PATH") else ""
    )
count_fail = 0
for tf in ([] if PACKAGE_MODE else sorted((ROOT / "tests").glob("test-*.mjs"))):
    r = subprocess.run(
        ["node", str(tf)], capture_output=True, text=True, env=test_env, timeout=120
    )
    out = (r.stdout or "") + (r.stderr or "")
    if "SKIPPED" in out:
        ok(f"{tf.name}: skipped (optional dependency missing), count check waived")
        continue
    m = re.search(r"(\d+)\s+passed,\s*(\d+)\s+failed", out)
    if not m or r.returncode != 0:
        fail(f"{tf.name}: did not run green: {(out.strip()[:200])}")
        count_fail += 1
        continue
    passed, failed = int(m.group(1)), int(m.group(2))
    if failed:
        fail(f"{tf.name}: {failed} test(s) failed")
        count_fail += 1
        continue
    # Find the project-structure.md tree line for this file and its claimed count.
    claimed = None
    for line in struct_text.splitlines():
        if tf.name in line:
            cm = re.search(r"#\s*(\d+)", line)
            if cm:
                claimed = int(cm.group(1))
            break
    if claimed is None:
        fail(f"project-structure.md tree has no count comment for {tf.name}")
        count_fail += 1
    elif claimed != passed:
        fail(f"project-structure.md claims {claimed} for {tf.name} but the run shows {passed}")
        count_fail += 1
if PACKAGE_MODE:
    ok("project-structure.md test count check skipped in package mode (tests/ not shipped)")
elif count_fail == 0:
    ok("project-structure.md test counts match real test runs")

# F4: shortcuts must agree across manifest, README, user-guide, and welcome.
# Welcome page uses chrome.commands.getAll() dynamically, so it must not
# hardcode shortcut strings.
manifest_cmds = manifest.get('commands', {})
expected = {}
for name, cmd in manifest_cmds.items():
    sk = cmd.get('suggested_key', {})
    if sk.get('default'):
        expected[name] = sk['default']
readme_text_full = (ROOT / "README.md").read_text(encoding='utf-8')
guide_text = (ROOT / "docs" / "user-guide.md").read_text(encoding='utf-8')
welcome_html = (ROOT / "pages" / "welcome.html").read_text(encoding='utf-8')
for name, shortcut in expected.items():
    if shortcut not in readme_text_full:
        fail(f"README missing shortcut {shortcut} for {name}")
    if shortcut not in guide_text:
        fail(f"user-guide missing shortcut {shortcut} for {name}")
# Welcome must not hardcode (it reads live via getAll); Ctrl+Shift+C was wrong.
if 'Ctrl+Shift+C' in welcome_html:
    fail("welcome.html still contains the wrong Ctrl+Shift+C")
if re.search(r'Ctrl\+Shift\+[SXE]', welcome_html):
    fail("welcome.html hardcodes shortcuts; use chrome.commands.getAll()")
if not failures or all('shortcut' not in f.lower() and 'welcome' not in f.lower() for f in failures):
    ok("shortcuts agree across manifest, README, user-guide; welcome is dynamic")

# Format conversion in the single-download path must route through
# convertSource (per-format encoders: GIF/BMP/SVG have dedicated converters).
# The old inline CONVERT_IMAGE call rejected gif/bmp/svg, which fell back to
# the source URL saved as PNG ("Save as GIF" saved a PNG).
sw_text = (ROOT / "background" / "service-worker.js").read_text(encoding='utf-8')
if 'convert-failed-internal' in sw_text:
    fail("service-worker still uses the inline CONVERT_IMAGE conversion path")
else:
    ok("no inline CONVERT_IMAGE conversion path in service-worker")
if 'convertSource(finalUrl, want, settings, pageUrl)' not in sw_text:
    fail("single-download conversion does not route through convertSource")
else:
    ok("single-download conversion routes through convertSource")

# 11. Round 7: docs link check. Every relative link and anchor between the
# markdown files must resolve (scripts/check-docs-links.mjs, offline).
# Skipped for extracted store zips: a zip ships only a subset of the docs,
# so links to unshipped documents cannot resolve there.
link_checker = ROOT / "scripts" / "check-docs-links.mjs"
if IS_ZIP:
    ok("docs link check skipped for extracted zip (docs subset)")
elif not link_checker.exists():
    fail("scripts/check-docs-links.mjs is missing")
else:
    r = subprocess.run(
        ["node", str(link_checker)], capture_output=True, text=True
    )
    link_out = ((r.stdout or "") + (r.stderr or "")).strip()
    if r.returncode != 0:
        fail(f"docs link check failed: {link_out[:500]}")
    else:
        last = link_out.splitlines()[-1] if link_out else ""
        ok(f"docs link check passed ({last})")

print()
if failures:
    print(f"{len(failures)} FAILURE(S)")
    sys.exit(1)
print("ALL CHECKS PASSED (including docs/claims linter)")
