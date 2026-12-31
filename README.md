# mAgent Desktop

Installable **desktop shell** for [mAgent](https://github.com/mmilde-tech/magent) — same agent core as the terminal / Textual edition, separate UI project.

**Setup guide (HTML):** open [`SETUP_GUIDE.html`](SETUP_GUIDE.html) in a browser (or double-click [`OPEN_SETUP_GUIDE.bat`](OPEN_SETUP_GUIDE.bat)). Regenerate embedded docs: `python scripts/embed_setup_guide_docs.py`.

| You want… | Use… |
|-----------|------|
| **Terminal mAgent (CLI)** | `magent` in PowerShell / Windows Terminal — repo [magent](https://github.com/mmilde-tech/magent) |
| **mAgent Desktop (window)** | Start menu **mAgent Desktop** — repo [magent-desktop](https://github.com/mmilde-tech/magent-desktop) |

Installing Desktop does **not** install or replace terminal mAgent. See **[docs/INSTALL-WINDOWS.md](docs/INSTALL-WINDOWS.md)**.

## Layout

```
C:\dev\
  magent\                      ← core source (terminal `magent` — do not mix with Desktop)
  magent-desktop\              ← Desktop **source**: build installer here only

<install folder>\              ← **installed app** (mAgent.exe, folder chosen in the setup wizard) — run this day to day
```

Place `magent-desktop` **next to** your `magent` clone. The installer records the path of your `magent` clone and uses its `.venv` for Python (see `.env.desktop.local` baked into the install).

The commands below use `C:\dev\magent` and `C:\dev\magent-desktop` as examples — use your own folders.

Core updates: `git pull` or edit in `magent`, then **restart mAgent Desktop** — core is loaded live via **PYTHONPATH** (not copied). See [docs/CORE_SYNC.md](docs/CORE_SYNC.md).

The UI uses **Shadcn UI** (Tailwind + Radix): collapsible tool/diff panels, custom scrollbars.

**App icon:** white circle + bold **m** (matches the product logo). Regenerate: `npm run generate:icon` (needs Pillow in `..\magent\.venv` or `pip install Pillow`).

Setup reuses `magent\.venv` when it exists and only adds `fastapi` / `uvicorn` for the bridge.

Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Setup (Windows)

```powershell
cd C:\dev\magent-desktop
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

Requires **Python 3.11+**, **Node.js** and an **mAgent** core checkout next to this folder. The model is set up on first start (or with `magent setup`).

## Run without a terminal

`npm` commands only work inside your **`magent-desktop`** folder (where `package.json` is).

**Desktop shortcut (dev folder)**  
Double-click **`Launch-mAgent-Desktop.cmd`**, or run once:

```powershell
cd C:\dev\magent-desktop
powershell -ExecutionPolicy Bypass -File scripts\Create-Desktop-Shortcut.ps1
```

That adds **mAgent Desktop** on your Desktop (no PowerShell window).

### Install Desktop (end users — **no commands**)

Double-click from the repo:

- **`Install mAgent Desktop.bat`** (in repo root), or  
- **`release\Install mAgent Desktop.bat`**, or  
- **`release\mAgent-Desktop-Setup-<version>.exe`**

Standard Windows wizard → Start menu **mAgent Desktop**. To **update**, run the newer `.exe` again.

**First start:** if no AI model is set up yet, Desktop offers **Set up automatically** — it detects your memory
and graphics card, downloads the official llama.cpp runtime and a coding model that fits (1.8–17 GB, each file
SHA-256 checked) and starts using it. Nothing else to install. (Same as `magent setup` in the terminal; an
existing terminal setup is used as is.)

**Uninstall:** Settings → Apps → **mAgent Desktop**.

### Build the setup `.exe` (developers only)

```powershell
cd C:\dev\magent-desktop
powershell -ExecutionPolicy Bypass -File scripts\Build-Installer.ps1
```

Output: **`release\`** — give that folder (or the `.exe`) to users.

Build also archives older `release\*.exe` into **`release\archive\`** (local only) and refreshes **`.gitignore`** so Git tracks only the current installer.

### Ship to GitHub (fully automated)

From `magent-desktop`:

| Command | What it does |
|---------|----------------|
| **`npm run release`** | Build installer → archive old exes → sync `.gitignore` → commit → push |
| **`npm run release:build`** | Build only (no git) |
| **`npm run release:publish`** | Require a built installer in `release\`; commit + push |
| **`npm run publish:github`** | Push source/docs changes only (no new `.exe` required) |

PowerShell equivalents: `powershell -ExecutionPolicy Bypass -File scripts\Release-Desktop.ps1`, `powershell -ExecutionPolicy Bypass -File scripts\Publish-GitHub.ps1`, `powershell -ExecutionPolicy Bypass -File scripts\Publish-GitHub.ps1 -SourceOnly`.

`-ExecutionPolicy Bypass` lets Windows run the script (it blocks `.ps1` files by default) without changing any system setting.

Temp/build artifacts and old installers stay on disk but are ignored via **`.gitignore`** (no manual cleanup before push).

The installed app uses **your `magent` clone** for the agent core (`MAGENT_CORE_PATH`).

**Do not run** `mAgent.exe` from inside your `magent-desktop` source folder — that folder is source only. Use the **Desktop shortcut** or the Start menu entry **mAgent Desktop**.

If you see `spawn ... python.exe ENOENT`, run:

```powershell
cd C:\dev\magent-desktop
powershell -ExecutionPolicy Bypass -File scripts\Repair-Desktop.ps1
```

## Run in development (hot reload)

```powershell
cd C:\dev\magent-desktop
npm run dev
```

## What's new (0.3.70)

- **Redesigned dialogs**: Settings, setup, permission, busy-prompt, delete and command-palette dialogs share one
  quieter look — grouped rows instead of one card per setting, smaller tabs and switches (blue when on), a fixed-size
  Settings window, and no focus ring flashing on open
- **Fixed highlights**: the current chat in the sidebar, dropdown items on hover and the selected palette row show
  again (a duplicate `--accent` color variable had hidden them)

## What's new (0.3.69)

- **Bundles mAgent core 0.5.0 — model tiers**: step, context and prompt budgets now scale with the model and your
  GPU (`compact` / `standard` / `large` / `frontier`); small local setups behave exactly as before. Claude and
  cloud providers skip the local tool-call repair. llama-server that runs out of memory while loading is
  restarted with a smaller context.

## What's new (0.3.68)

- **Plan checklist icons**: the step in progress shows a spinning arc on its circle (no more pulsing dots), and a
  finished step turns into a blue circle with a white checkmark

## What's new (0.3.67)

- **Files always in the sidebar**: the project file tree sits under the chats (the header **Files** button is
  gone); click **Files** to fold it to one row, and the folder icon opens the project in Explorer
- **Changes in the file preview**: a file the agent changed in this chat opens as an inline diff — added lines
  green, removed lines red — with a **Changes / File** toggle; the preview reloads after each agent edit

## What's new (0.3.66)

- **Anthropic skills**: when a request fits one of Anthropic's public skills (Word, PDF, PowerPoint, Excel,
  web design, web app testing, MCP server building …) the approval dialog asks first — **Allow** (this request),
  **Always use this skill**, or **Deny**. "Always" never changes shell permissions. Settings → Skills switches
  the feature or "Use without asking"; `/skills` in the command palette lists them (core 0.4.2)
- **Agent sets up MCP connections**: ask e.g. "set up an MCP connection to Figma and check that it works" —
  the agent finds the server, adds it after your approval, signs in and tests it (core 0.4.2)

## What's new (0.3.65)

- **Collapsible prompt and plan**: click the chevron by **You** to fold your prompt to a two-line preview
  (long prompts start folded); click the plan header to fold the checklist to one line that still shows the
  step being worked on

## What's new (0.3.64)

- **Internet button** in the header: 🔒 Private (nothing goes online, no cloud models) · Ask first (default:
  each web search, page, git push or download is shown and waits for you in the normal approval dialog) ·
  🌐 On (searches and git fetch/pull run freely; pushes and installs still ask). Replaces the Ask-only Web
  switch: web search now works in Agent mode too (core 0.4.1)
- **Settings → Internet**: the switch explained, and this session's activity log of online actions
- First-run setup asks the internet question once; `/internet` in the command palette

## What's new (0.3.63)

- **Settings → Providers**: see every model provider (local or ☁ cloud), check it, and switch the running
  session with one click; cloud providers show a one-time notice of what is sent (core 0.4.0)
- **Usage this session** on the same page: tokens per model and an estimated cloud cost
- `/provider` and `/usage` in the command palette; the header badge follows a provider switch

## What's new (0.3.62)

- **local / ☁ badge** next to the model picker: shows whether requests stay on your computer (core 0.3.4 providers)

## What's new (0.3.61)

- **First-run setup in the app** — no terminal needed to get a local model (core 0.3.3)
- Bundled core 0.3.3: one-command terminal install, `config.toml`, llama.cpp picks GPU layers itself
- `scripts/bench_ui_overhead.py` — measures Desktop vs terminal turn time on the same core (same speed within noise)
- `scripts/e2e_bridge_smoke.py --runtime` tests the bundled runtime the installer ships

## What's new (0.3.58)

From the shared core (update `magent`, then restart Desktop):

- **Vision model on demand** — loads only for a message with an attached image and unloads after the job, so the coder keeps the memory
- **Faster reading** — every edit request starts with a map of the project; long files answer with an outline first, single functions can be read by name, and text already in the chat is not read again
- **Fixing until done** — found issues are saved in the project and fixed one at a time with a fresh context (up to 4 passes); send `continue` to resume, also in a new session
- **Honest step limit** — a turn that runs out of steps says "Not finished" and leaves a hand-off note
- **Incognito** — writes no issue list to the project and runs a single pass
- **Core 0.2.0 (public preview)** — the `magent` core is now licensed under **Apache-2.0** (credit kept in its `NOTICE` file); Desktop now reports the real core version (was always `0.1.0`)

## What's new (0.3.57)

- **Autonomous permission** — new **Autonomous** option (⚠ *no prompts* badge) in the permission menu for unattended runs: workspace edits, shell, project-local installs and tests run without Allow/Deny dialogs; `.env` / `.git` / MCP config, paths outside the workspace, `git push`, `sudo`, global installs and secret-leaking commands are refused automatically. Asks once before switching on; the chip turns amber while active. Needs the updated `magent` core.
- **Approval dialog** — long commands, paths or JSON no longer stretch the dialog off screen; the message wraps and scrolls, the buttons stay visible

## What's new (0.3.56)

- **Web search in Ask mode** — a **Web** (globe) switch next to the model menu, shown in Ask mode only. When on, Ask answers can search the web and read pages; the sites used appear as small icons beside **Thinking…** and under each search (click one to open it). Agent and Plan modes never search. Off by default — queries leave your computer. Needs the updated `magent` core (`ddgs` is in its requirements). Guide: [magent docs/QUICKSTART.md](https://github.com/mmilde-tech/magent/blob/main/docs/QUICKSTART.md)

From the shared core (update `magent`, then restart Desktop — no reinstall):

- **Batch edits** — several edits sent in one `edit_file` call no longer fail when one edit adds text a later edit also names; failures name the edit and the line numbers
- **Pasted browser errors** — "Cross-Origin Request Blocked" on a double-clicked page now triggers the one-step fix
- **verify_runtime** — accepts the `{"type": "wait_for", ...}` step form and explains malformed steps

## What's new (0.3.53–0.3.55)

- **Settings → MCP** — connect other apps and services as agent tools: add a server with a form or paste JSON from Cursor / Claude Code, sign in through the browser, switch single tools on or off, and choose which run without asking. Same servers as `/mcp` in terminal mAgent. Guide: [magent docs/MCP.md](https://github.com/mmilde-tech/magent/blob/main/docs/MCP.md)
- **One progress row** — the animated highlight now runs on the **Thinking…** row itself, not on a second timer above it
- **Commands palette (Ctrl+K)** — fixed the missing side padding

From the shared core (update `magent`, then restart Desktop — no reinstall):

- **Reading outside the workspace** — asks first and shows the full path; changes stay inside the workspace
- **Long files** — a new file cut off by the reply limit keeps its finished lines and the model continues
- **Backslashes in edits** — escapes such as `\n` or `\d` in code are no longer lost

## Desktop features (v0.3)

- **Ctrl+K command palette** — searchable slash commands (insert or run)
- **Incognito** — session id `priv-*`, no session JSON / project memory writes
- **Files + Monaco** — workspace tree and read-only file peek
- **`npm run build:runtime`** — embeddable Python with `magent-agent` + bridge pip-installed (core 0.3+); `npm run release:build` runs it automatically, so the installer no longer needs a source checkout. Installed builds pick up core changes only from a new installer; dev (`npm run dev`) still uses `../magent` live.

## Desktop features (v0.2)

- **Agent / Ask / Plan** and **Read only / Edit / Full** selectors (same as `/act`, `/ask`, `/plan`, `/permissions`)
- **Model picker** (lists models from llama-server / LM Studio)
- **Image attach** (+ button) for vision turns
- **Markdown** chat rendering and live streaming text
- **Settings** sidebar entry:
  - **Essential** — common safety and UI toggles
  - **Advanced** — full `SETTING_REGISTRY` (trust gates, web smoke, LLM)
  - **MCP** — servers, sign-in, tools, approvals
  - **Paths & server** — read-only `MAGENT_*` paths from your environment
- Persists to `.local-agent/ui_settings.json` (shared with terminal mAgent)

## Safety

- No files under `magent/` are required for Desktop to work.
- Desktop never replaces the `magent` CLI entry point.
- Shared state (sessions, `.local-agent`) uses the same paths as terminal mAgent — avoid running both UIs on the **same session id** at once.

## License

mAgent Desktop is licensed under the **MIT License** — see [LICENSE](LICENSE).

The mAgent core it loads (`magent` repo) is licensed separately under the **Apache License 2.0** — see its `LICENSE` and `NOTICE` files.