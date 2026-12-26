# Copyright (c) 2026 M.Milde
# mAgent Desktop — internet switch over the bridge
"""Internet switch (off / ask / on) for the header button and Settings -> Internet.

Needs mAgent core with ``__api_version__`` >= 3 (0.4.1). Older cores report ``available: false``.
Approvals of online actions reuse the normal confirm dialog (bridge_ui.confirm_action).

UI message: ``internet`` {available, mode, source, summary, log: [{time, kind, detail, outcome}], note}.
"""

from __future__ import annotations

from typing import Any

from magent_desktop_bridge.providers_api import core_api

MIN_API = 3


def payload(with_log: bool = False) -> dict[str, Any]:
    if core_api() < MIN_API:
        return {
            "available": False, "mode": "ask", "source": "", "summary": "", "log": [],
            "note": "The internet switch needs mAgent core 0.4.1 or newer - update the core.",
        }
    from magent.security import internet

    mode = internet.mode()
    return {
        "available": True,
        "mode": mode,
        "source": internet.source(),
        "summary": internet.SUMMARY[mode],
        "log": internet.log_rows()[-200:] if with_log else [],
        "note": "",
    }


def set_mode(session: Any, mode: str) -> dict[str, Any]:
    """Switch now and save as the default. Going off also forgets this session's approvals."""
    if core_api() < MIN_API:
        return payload()
    from magent.security import internet

    internet.set_mode(mode)
    approved = getattr(session, "internet_approved", None)
    if mode == "off" and approved is not None:
        approved.clear()
    return payload(with_log=True)


def clear_log() -> dict[str, Any]:
    if core_api() >= MIN_API:
        from magent.security import internet

        internet.clear_log()
    return payload(with_log=True)
