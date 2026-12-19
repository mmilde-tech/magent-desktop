# macOS port — plan (not started)

Status: **planned**. mAgent Desktop ships for Windows only today; the website says
“macOS version coming soon”. This note records what a Mac build needs so the work can
start without re-investigating.

## Summary

Medium effort — packaging and install scripts, not a rewrite. Electron, the React UI,
the Python bridge and almost all of the mAgent core are already cross-platform. The
Windows-only parts are the installer build, the bundled Python runtime, the llama-server
download, process/port cleanup and some user-facing text.

## Already portable

- Electron + React UI; `electron/main.cjs` already has `darwin` branches (window-all-closed).
- Bridge (`bridge/magent_desktop_bridge`) — no Windows-only imports.
- Core shell tool: uses `bash`/`sh` off Windows (`magent/core/shell_runtime.py`).
- Core MCP client, test runner, validators have non-Windows branches.
- Core unit tests already run on Ubuntu in CI.
- llama.cpp publishes macOS builds (Metal on Apple Silicon).

## Work items

| # | Area | Today | Mac change | Size |
|---|------|-------|-----------|------|
| 1 | Installer | `electron-builder --win`, NSIS (`package.json` → `build.win`, `nsis`) | Add `build.mac`: `dmg` + `zip`, `arch: [arm64, x64]` (or `universal`), `category: public.app-category.developer-tools`; `.icns` icon from `scripts/build-icon.mjs` | S |
| 2 | Bundled Python | `scripts/bootstrap-runtime.ps1` — Windows embeddable zip, `runtime/python.exe` | `scripts/bootstrap-runtime.sh` using python-build-standalone (relocatable CPython) → `runtime/bin/python3`; same pip installs + `.env.desktop.local` | M |
| 3 | Python lookup | `electron/main.cjs` `packagedRuntimePython()` / `firstExistingPython()` hard-code `python.exe` and `.venv/Scripts/` | Pick per platform: `runtime/bin/python3`, `.venv/bin/python`; fallback `python3` | S |
| 4 | llama-server | `magent/kit/bootstrap-llama.ps1` downloads `bin-win-*` zips, expects `llama-server.exe` | Shell variant fetching `bin-macos-arm64` / `bin-macos-x64`; no `.exe` suffix; `chmod +x`; clear quarantine (`xattr -dr com.apple.quarantine`) | S–M |
| 5 | Stop llama-server | `magent/core/llama_server.py` uses `netstat -ano` + `taskkill /T`; no-op on POSIX | `lsof -ti tcp:<port>` + `os.killpg` / `kill -TERM`, then `-KILL` | S |
| 6 | Stale bridge port | `main.cjs` `killProcessListeningOnPort()` uses PowerShell `Get-NetTCPConnection`; returns early off Windows | `lsof -ti tcp:18742 \| xargs kill` | S |
| 7 | User-facing text | Errors say “open PowerShell, run `scripts\setup.ps1`”; SETUP_GUIDE Windows-only | Platform-specific wording; `scripts/setup.sh`; Mac section in SETUP_GUIDE | S |
| 8 | Clipboard images | `magent/core/vision.py` — Windows only | Optional: `osascript`/`pngpaste`, or Electron `clipboard.readImage()` in the renderer | Optional |
| 9 | Release scripts | All PowerShell | Keep on Windows; Mac build runs in CI (below) | — |

## Non-code blockers

1. **Build machine.** electron-builder builds `.dmg` only on macOS. Use a GitHub Actions
   `macos-14` (arm64) runner: bootstrap runtime → `npm run build:ui` → `electron-builder --mac`,
   upload the dmg to the release next to the Windows `.exe`. Still needs a real-Mac smoke test.
2. **Signing / notarization.** Unsigned apps are blocked by Gatekeeper (user must right-click →
   Open or run `xattr`). Clean install needs an Apple Developer account ($99/yr), a
   *Developer ID Application* certificate and notarization (`notarize` in electron-builder config,
   `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID` secrets). First release can ship
   unsigned with instructions, as Windows does today (`signAndEditExecutable: false`).
3. **Bundled native code** inside `runtime/` (Python `.so`/`.dylib`, llama-server) must be signed too
   once signing is on, or notarization fails.

## Suggested order

1. Items 3, 5, 6 (code paths — can be unit-tested on Windows/Linux).
2. Items 1, 2, 4 (build + bootstrap scripts) and a CI macOS job producing an unsigned dmg.
3. Real-Mac test: install, first run, model download, a full agent turn, quit (llama-server stops).
4. Item 7 docs + website download button; then signing/notarization.
