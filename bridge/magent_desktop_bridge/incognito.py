# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — private sessions (no disk persist)

from __future__ import annotations

import uuid
from typing import Any

from core.execution_loop import AgentSession
from core.persist_ui import report_persist_to_ui
from memory.session_memory import SessionRecord


def mark_incognito(session: AgentSession) -> None:
    """Ephemeral session: in-memory transcript, no ui_settings/session JSON writes."""
    rec = session.session_record
    if rec:
        try:
            old_path = rec.path()
            if old_path.is_file():
                old_path.unlink(missing_ok=True)
        except OSError:
            pass
        rec.id = f"priv-{uuid.uuid4().hex[:10]}"
        rec.title = "(incognito)"
        rec.save = lambda: None  # type: ignore[method-assign]


def persist_turn(
    session: AgentSession,
    ui: Any,
    *,
    incognito: bool,
    last_user_preview: str | None,
    run: Any,
) -> None:
    if incognito:
        result = session.persist(last_user_preview=last_user_preview, run=run)
        if result.rolled_back:
            ui.status("Incognito — transcript rolled back in memory (not saved to disk).")
        return
    report_persist_to_ui(ui, session.persist(last_user_preview=last_user_preview, run=run))