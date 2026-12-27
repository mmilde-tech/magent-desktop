# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — settings surface for UI

from __future__ import annotations

from typing import Any

from core.user_settings import (
    SETTING_REGISTRY,
    SettingSpec,
    categories,
    get_value,
    reset_to_defaults as _reset_to_defaults,
    set_value,
    specs_for_category,
)


def reset_to_defaults() -> None:
    _reset_to_defaults()

CATEGORY_INTRO: dict[str, str] = {
    "Trust gates": (
        "Automatic checks around edits: syntax, reading files before changes, "
        "verification scripts, and shell safety. Turn gates off only if you know why."
    ),
    "Web smoke": (
        "After web file edits, mAgent can open pages in a headless browser "
        "(Playwright). Useful for layout and contrast issues."
    ),
    "LLM": (
        "How the model is called: streaming, project analysis on startup, "
        "and experimental tool formats."
    ),
    "MCP": "Connections to other apps and services. Manage servers in the MCP tab.",
    "Skills": (
        "Anthropic's public skills (Word, PDF, PowerPoint, Excel, web design, testing …) are used when a "
        "request fits one. mAgent asks first — Allow, Always use this skill, or Deny. /skills lists them."
    ),
    "Chat & UI": (
        "What you see in chat: streaming detail, edit diffs, and confirmation dialogs."
    ),
}

# Shown in “Essential” settings tab — everything else is under Advanced.
ESSENTIAL_SETTING_KEYS: frozenset[str] = frozenset(
    {
        "syntax_gate",
        "read_before_edit",
        "verify_gate",
        "shell_confirm",
        "prompt_full_shell",
        "stream_verbose",
        "llm_stream",
        "edit_diff",
        "auto_analyze_start",
        "max_iterations",
        "web_smoke",
        "smoke_skip_missing",
    }
)


def _spec_payload(spec: SettingSpec) -> dict[str, Any]:
    val = get_value(spec)
    return {
        "key": spec.key,
        "label": spec.label,
        "category": spec.category,
        "kind": spec.kind,
        "hint": spec.hint,
        "value": val,
        "choices": list(spec.int_choices) if spec.int_choices else [],
        "essential": spec.key in ESSENTIAL_SETTING_KEYS,
    }


def settings_snapshot() -> dict[str, Any]:
    by_cat: list[dict[str, Any]] = []
    for cat in categories():
        by_cat.append(
            {
                "id": cat,
                "intro": CATEGORY_INTRO.get(cat, ""),
                "items": [_spec_payload(s) for s in specs_for_category(cat)],
            }
        )
    essential = [_spec_payload(s) for s in SETTING_REGISTRY if s.key in ESSENTIAL_SETTING_KEYS]
    return {
        "categories": by_cat,
        "essential": essential,
        "settings_file_hint": "Saved to .local-agent/ui_settings.json (same as terminal mAgent).",
    }


def apply_setting(key: str, value: Any) -> str | None:
    by_key = {s.key: s for s in SETTING_REGISTRY}
    spec = by_key.get(key)
    if not spec:
        return f"Unknown setting: {key}"
    try:
        if spec.kind == "bool":
            set_value(spec, bool(value))
        else:
            set_value(spec, int(value))
    except (TypeError, ValueError) as exc:
        return str(exc)
    return None