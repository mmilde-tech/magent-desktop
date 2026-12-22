# How mAgent core changes reach Desktop

mAgent Desktop is **two parts**:

| Part | Location | Updates |
|------|----------|---------|
| **Agent core** | your `magent` clone, e.g. `C:\dev\magent` (shared) | `git pull`, your edits — **no copy into Desktop** |
| **Desktop shell + bridge UI** | your `magent-desktop` clone, e.g. `C:\dev\magent-desktop` | Rebuild installer when UI/Electron/bridge Python changes |

## Core (automatic path)

The installed app sets `MAGENT_CORE_PATH` and `PYTHONPATH` to your **`magent`** clone (see `resources\magent-desktop.env` or `%APPDATA%\mAgent\magent-desktop.env`).

So:

1. Edit or `git pull` in your **`magent`** folder
2. **Restart mAgent Desktop** (quit from tray, open shortcut again)

The bridge loads Python from that folder on each start. No reinstall needed for core-only changes.

**MCP** spans both parts: servers, sign-in, and tools live in the core; the Settings → MCP panel ships with Desktop. If the panel says your magent folder is too old, run `git pull` there and restart the app.

If you added Python dependencies in core, run in `magent\.venv`:

```powershell
pip install -e .
```

## Desktop UI / bridge packaging

Changes under `magent-desktop\src`, `electron\`, or `bridge\` need a UI build and reinstall:

```powershell
cd C:\dev\magent-desktop
npm run build:ui
powershell -ExecutionPolicy Bypass -File scripts\Install-Desktop.ps1
```

Or dev hot-reload:

```powershell
cd C:\dev\magent-desktop
npm run dev
```

## Repair paths

If Desktop stops finding core:

```powershell
cd C:\dev\magent-desktop
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File scripts\Install-Desktop.ps1 -SkipBuild
```