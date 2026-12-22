# Install mAgent Desktop (Windows)

**No PowerShell required.** Use the setup wizard like any normal Windows app.

## Install or update

1. Open folder: **`magent-desktop\release\`**
2. Double-click **`Install mAgent Desktop.bat`**  
   — or double-click **`mAgent-Desktop-Setup-<version>.exe`** directly.
3. Next → Install (approve UAC if prompted).
4. Launch **mAgent Desktop** from Start menu or desktop.

**Update later:** run a newer **`mAgent-Desktop-Setup-….exe`** again (same steps). It upgrades the installed app.

**Uninstall:** Settings → Apps → **mAgent Desktop** → Uninstall.

Sidebar badge shows **`Desktop <version>`** (matches the setup file version).

---

## mAgent Desktop vs terminal mAgent

| | **mAgent Desktop** | **Terminal mAgent (CLI)** |
|--|---------------------|---------------------------|
| Install | Setup `.exe` above | Python / `.venv` in your `magent` repo |
| Open | Start menu **mAgent Desktop** | `magent` in PowerShell |

Desktop install does **not** change terminal mAgent.

After updating Desktop, update the **magent** folder too (`git pull`, then restart the app): features such as MCP servers live there.

You still need **llama-server / LM Studio** on port **8080** and your **magent** core folder (e.g. `C:\dev\magent`).

---

## For developers only (build the `.exe` once)

Users should only need files in **`release\`**. To **create** that setup after code changes:

```powershell
cd C:\dev\magent-desktop
powershell -ExecutionPolicy Bypass -File scripts\Build-Installer.ps1
```

Then share or copy the **`release`** folder (or just the `.exe` + `Install mAgent Desktop.bat`).

Optional: `powershell -ExecutionPolicy Bypass -File scripts\Install-Desktop.ps1` builds and silently installs on your machine (automation — not for end users).