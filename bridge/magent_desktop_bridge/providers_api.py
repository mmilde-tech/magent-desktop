# Copyright (c) 2026 M.Milde
# mAgent Desktop — model providers and usage over the bridge
"""Providers page: list, switch (with the one-time cloud notice), check; usage and estimated cost.

Needs mAgent core with ``__api_version__`` >= 2 (0.4.0). Older cores get a clear "update core" message.

UI messages: ``providers`` {rows, can_switch, note}, ``provider_consent`` {name, text} (the UI shows the
notice and sends ``use_provider`` again with ``consent: true``), ``provider_test`` {name, lines},
``usage`` {lines, cost_usd, unpriced, budget_usd}.
"""

from __future__ import annotations

from typing import Any

MIN_API = 2


def core_api() -> int:
    try:
        import magent

        return int(getattr(magent, "__api_version__", 1))
    except Exception:
        return 0


def _too_old() -> str | None:
    if core_api() < MIN_API:
        return "This needs mAgent core 0.4.0 or newer - update the core (git pull, or reinstall)."
    return None


def providers_payload() -> dict[str, Any]:
    old = _too_old()
    if old:
        return {"rows": [], "can_switch": False, "note": old}
    from magent.core.provider_switch import provider_rows
    from magent.providers import cloud_allowed

    note = "" if cloud_allowed() else "Cloud providers are turned off on this computer."
    return {"rows": provider_rows(), "can_switch": True, "note": note}


def use_provider(session: Any, name: str, consent: bool) -> dict[str, Any]:
    """Switch the session. Returns {ok, message, model_id} or {consent_text} when the notice must be shown."""
    old = _too_old()
    if old:
        return {"ok": False, "message": old}
    from magent.core.provider_switch import switch_provider

    shown: list[str] = []

    def confirm(text: str) -> bool:
        shown.append(text)
        return consent

    res = switch_provider(session, name, confirm=confirm)
    if not res.ok and shown and not consent:
        return {"ok": False, "consent_text": shown[0]}
    return {"ok": res.ok, "message": res.message, "model_id": res.model_id}


def test_provider(name: str) -> list[dict[str, Any]]:
    old = _too_old()
    if old:
        return [{"ok": False, "line": old}]
    from magent.core.provider_cli import test_lines

    return [{"ok": ok, "line": line} for ok, line in test_lines(name)]


def usage_payload() -> dict[str, Any]:
    if core_api() < MIN_API:
        return {"lines": [], "cost_usd": 0.0, "unpriced": False, "budget_usd": None}
    from magent.core.usage import SESSION, session_budget_usd

    cost, unpriced = SESSION.total_cost()
    return {
        "lines": SESSION.lines(),
        "cost_usd": round(cost, 6),
        "unpriced": unpriced,
        "budget_usd": session_budget_usd(),
    }


def reset_usage() -> None:
    if core_api() >= MIN_API:
        from magent.core.usage import SESSION

        SESSION.reset()
