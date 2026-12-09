# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — session / model helpers

from __future__ import annotations

from pathlib import Path
from typing import Any

from config import PermissionMode
from core import lmstudio
from core.agent_mode import current_mode_key, set_agent_mode
from core.execution_loop import AgentSession
from core.vision import import_image_file
from interface.commands import _rebuild_messages
from core.context_meter import (
    ContextMemorySnapshot,
    context_memory_head_plain,
    context_memory_status_note,
    snapshot_context_memory,
)


def context_snapshot_for_session(
    session: AgentSession, *, prompt_token_est: int | None = None
) -> ContextMemorySnapshot:
    pe = prompt_token_est
    if pe is None:
        pe = int(getattr(session, "_last_prompt_token_est", 0) or 0) or None
    tool_schemas = getattr(session, "_turn_tool_schemas", None)
    if tool_schemas is None:
        from core.tool_registry import openai_tool_schemas

        tool_schemas = openai_tool_schemas(
            workspace=session.workspace,
            permission=session.permission,
            ask_only=bool(session.ask_mode),
        )
    return snapshot_context_memory(
        session.messages,
        session.model_id,
        last_compact_at=float(getattr(session, "_last_context_compact_at", 0.0)),
        prompt_token_est=pe,
        tool_schemas=tool_schemas,
    )


def context_meter_event_fields(snap: ContextMemorySnapshot) -> dict[str, Any]:
    return {
        "context_percent": snap.percent,
        "context_band": snap.band,
        "context_head": context_memory_head_plain(snap),
        "context_note": context_memory_status_note(snap),
        "context_model_ctx_tokens": snap.model_ctx_tokens,
    }
from memory.project_memory import ensure_project_memory
from security.backups import BackupStore


def session_snapshot(
    session: AgentSession, *, busy: bool = False, incognito: bool = False
) -> dict[str, Any]:
    stash = session.permission_stash
    sid = session.session_record.id if session.session_record else ""
    totals = session.token_totals
    ctx = context_snapshot_for_session(session)
    return {
        "session_id": sid,
        "workspace": str(session.workspace),
        "model_id": session.model_id,
        "mode": current_mode_key(session),
        "permission": session.permission.value,
        "permission_after_ask": stash.value if stash else session.permission.value,
        "pending_images": [p.name for p in session.pending_images],
        "busy": busy,
        "incognito": incognito,
        "token_prompt_in": totals.prompt_in,
        "token_completion_out": totals.completion_out,
        "token_llm_calls": totals.llm_calls,
        "token_uses_estimates": totals.uses_estimates,
        "context_percent": ctx.percent,
        "context_band": ctx.band,
        "context_head": context_memory_head_plain(ctx),
        "context_note": context_memory_status_note(ctx),
        "context_model_ctx_tokens": ctx.model_ctx_tokens,
    }


def set_mode(session: AgentSession, mode_key: str) -> None:
    set_agent_mode(session, mode_key)
    _rebuild_messages(session)


def set_permission(session: AgentSession, value: str) -> str | None:
    try:
        mode = PermissionMode(value.lower().strip())
    except ValueError:
        return f"Invalid permission: {value}"
    if session.ask_mode:
        session.permission_stash = mode
        session.permission = PermissionMode.READ_ONLY
    else:
        session.permission = mode
        session.permission_stash = None
    _rebuild_messages(session)
    return None


def set_workspace(session: AgentSession, path: Path) -> str | None:
    if not path.is_dir():
        return f"Not a directory: {path}"
    session.workspace = path.resolve()
    session.backups = BackupStore(session.workspace)
    ensure_project_memory(session.workspace)
    _rebuild_messages(session)
    return None


def _prepare_model_server() -> str | None:
    """Match terminal mAgent: load user llama env + start llama-server when configured."""
    import config
    from core import llama_server
    from core.user_settings import load_and_apply

    load_and_apply()
    config.refresh_vision_settings()
    return llama_server.ensure_all_running()


def list_models_payload(current_id: str) -> dict[str, Any]:
    from core import llama_server
    from core.user_settings import load_and_apply

    import config

    load_and_apply()
    config.refresh_vision_settings()
    coder_health = llama_server._health_status(config.LM_STUDIO_HOST)
    if coder_health == 200:
        prep_err = None
    else:
        prep_err = llama_server.ensure_all_running()
    if prep_err:
        return {"error": prep_err, "models": []}
    try:
        llms = lmstudio.list_llms()
    except Exception as exc:
        return {"error": str(exc), "models": []}
    return {
        "models": [
            {
                "id": m.id,
                "loaded": m.loaded,
                "current": m.id == current_id,
            }
            for m in llms
        ],
        "current": current_id,
    }


def switch_model(session: AgentSession, model_id: str) -> str | None:
    try:
        llms = lmstudio.list_llms()
        new_id = lmstudio.resolve_llm_choice(model_id, llms)
    except Exception as exc:
        return str(exc)
    session.model_id = new_id
    try:
        lmstudio.ensure_model_loaded(new_id)
    except Exception:
        pass
    session.persist()
    return None


def attach_image_path(session: AgentSession, source: Path) -> str | None:
    path, err = import_image_file(session.workspace, source)
    if err:
        return err
    if path:
        session.pending_images.append(path)
    return None


def clear_pending_images(session: AgentSession) -> None:
    session.pending_images.clear()