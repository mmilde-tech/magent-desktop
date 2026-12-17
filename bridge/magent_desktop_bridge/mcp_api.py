# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — MCP servers surface for UI (logic lives in mAgent core)

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

try:
    from core import mcp_config, mcp_hub

    if not hasattr(mcp_hub, "prepare_mcp_for_turn"):
        raise ImportError("core MCP support is too old")
except ImportError:  # Desktop can run against an older magent clone
    mcp_config = None  # type: ignore[assignment]
    mcp_hub = None  # type: ignore[assignment]


def watch(callback: Callable[[Path], None]) -> None:
    if mcp_hub:
        mcp_hub.add_mcp_listener(callback)


def state_message(workspace: Path) -> dict[str, Any]:
    if not mcp_hub:
        return {"type": "mcp_state", "supported": False}
    return {"type": "mcp_state", "supported": True, **mcp_hub.get_mcp_hub(workspace).snapshot()}


def refresh(workspace: Path) -> None:
    """Apply config and the MCP on/off setting without waiting for servers."""
    if mcp_hub:
        mcp_hub.prepare_mcp_for_turn(workspace, wait=0)
        mcp_hub.get_mcp_hub(workspace).sync()


def run_action(workspace: Path, msg: dict[str, Any]) -> dict[str, Any]:
    """Run one UI action; returns ``{"ok": …, "error"?, "definition"?}``."""
    if not mcp_hub:
        return {"ok": False, "error": "Update the magent folder (git pull) to use MCP here."}
    try:
        return {"ok": True, **_run(workspace, msg)}
    except (mcp_config.McpConfigError, OSError) as exc:
        return {"ok": False, "error": str(exc)}


def _run(workspace: Path, msg: dict[str, Any]) -> dict[str, Any]:
    action = str(msg.get("action", ""))
    name = str(msg.get("name", ""))
    hub = mcp_hub.get_mcp_hub(workspace)
    if action == "refresh":
        refresh(workspace)
    elif action == "definition":
        # Holds env / header values: sent only to fill the edit form, never broadcast.
        srv = mcp_config.find_server(workspace, name)
        return {"definition": {"label": srv.label, "scope": srv.scope, "spec": srv.raw}}
    elif action == "save":
        spec = msg.get("spec")
        if not isinstance(spec, dict):
            raise mcp_config.McpConfigError("Server definition must be an object")
        mcp_config.save_server(
            workspace,
            name,
            spec,
            scope=str(msg.get("scope") or mcp_config.SCOPE_USER),
            replace=str(msg.get("replace") or "") or None,
        )
        refresh(workspace)
    elif action == "remove":
        mcp_config.remove_server(workspace, name)
        refresh(workspace)
    elif action == "enable":
        mcp_config.set_server_enabled(workspace, name, bool(msg.get("on")))
        refresh(workspace)
    elif action == "tool":
        mcp_config.set_tool_flag(
            workspace, name, str(msg.get("tool", "")), str(msg.get("flag", "")), bool(msg.get("on"))
        )
        hub.sync()
    elif action == "reconnect":
        hub.reconnect(name)
    elif action == "login":
        hub.login(name)
    elif action == "cancel_login":
        hub.cancel_login(name)
    elif action == "logout":
        hub.logout(name)
    else:
        raise mcp_config.McpConfigError(f"Unknown MCP action: {action}")
    return {}
