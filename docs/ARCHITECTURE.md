# mAgent Desktop — architecture

## Goals

| Goal | Approach |
|------|----------|
| Desktop UI like Atomic / Cursor / Claude Desktop | Electron + React (dark shell, sidebar, composer) |
| Separate from terminal mAgent | New repo folder: `magent-desktop` (sibling to `magent`) |
| Shared agent brain | `pip install -e ../magent` — imports `core.*`, `interface.*`, `memory.*` unchanged |
| Terminal build stays safe | **No required edits** to `magent`; desktop-only code lives here |
| Installable app | `electron-builder` → Windows `.exe` (macOS/Linux later) |

## Layout

```
magent/                 # existing CLI + Textual (unchanged)
magent-desktop/
  bridge/               # Python WebSocket API → AgentSession
  electron/             # Window, spawn bridge, open-folder
  src/                  # React UI
  docs/
```

## Runtime

```mermaid
flowchart LR
  subgraph desktop [magent-desktop]
    UI[Electron + React]
    BR[bridge server :18742]
  end
  subgraph magent_pkg [magent pip package]
    SESS[AgentSession]
    LOOP[execution_loop]
    TOOLS[tools / security]
  end
  UI <-->|WebSocket JSON| BR
  BR --> SESS
  SESS --> LOOP
  LOOP --> TOOLS
  BR --> LM[llama-server / LM Studio]
```

1. Electron starts (or attaches to) a **local-only** Python bridge on `127.0.0.1`.
2. Bridge calls `core.startup.bootstrap()` (same as `magent` CLI).
3. `BridgeAgentUI` implements the same surface as `TextualAgentUI` / `AgentUI`, emitting JSON events.
4. User prompts run `session.run_turn()` on a **worker thread** (same pattern as Textual `@work`).
5. Confirm dialogs block the worker until the UI sends `confirm_response` (mirrors Textual modals).

## WebSocket protocol (v1)

**Client → bridge**

| type | Purpose |
|------|---------|
| `init` | `workspace`, optional `resume`, `model`, `read_only` |
| `chat` | User message text |
| `slash` | Slash command line |
| `cancel` | `session.signal_cancel()` |
| `confirm_response` | Answer to `confirm_request` |
| `list_sessions` | Refresh sidebar |
| `mcp` | MCP action (`action`, `request_id`) |

**Bridge → client**

| type | Purpose |
|------|---------|
| `ready` | `session_id`, `model_id`, `workspace`, `permission` |
| `error` | Fatal or turn error |
| `event` | `assistant_message`, `stream_token`, `end_stream`, `tool_call`, `status`, … |
| `confirm_request` | Modal payload |
| `sessions` | Session list for sidebar |
| `turn_done` | Turn finished (persist complete) |
| `mcp_state` | MCP servers, status, tools (pushed on change) |
| `mcp_result` | Answer to one `mcp` request (`request_id`) |

## Version coupling

- Desktop adds `../../magent` to **PYTHONPATH** and reuses `magent/.venv` when present (see `setup.ps1`).
- After `git pull` in `magent`, restart the desktop app (or bridge) — no publish step.
- Optional: CI builds desktop against a tagged `magent` revision.

## What we deliberately avoid (v1)

- Embedding a full code editor (Monaco) — workspace still opens in Cursor/VS Code; desktop is the **agent shell**.
- Bundling Python inside the installer — v1 expects local Python + `scripts/setup.ps1`; later: embedded CPython in the installer.
- Tauri — needs Rust toolchain; Electron matches the ecosystem you referenced and works on your machine today.

## Roadmap

1. **v0.1**: chat, sessions, workspace picker, confirmations.
2. **v0.2**: mode/model/permission bar, image attach, markdown stream, settings panel.
3. **v0.3** (current): slash palette (Ctrl+K), incognito sessions, Monaco file peek + tree, `bootstrap-runtime.ps1` for packaged Python.

## MCP servers

Settings → **MCP** talks to the core over the WebSocket: `{type: "mcp", action, request_id}` → `mcp_result`, plus `mcp_state` pushed on every status change. `bridge/magent_desktop_bridge/mcp_api.py` only forwards to `core/mcp_config.py` and `core/mcp_hub.py`; see magent `docs/MCP.md`.
