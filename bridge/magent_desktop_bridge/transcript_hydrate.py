# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — rebuild chat UI items from saved LLM messages

from __future__ import annotations

from typing import Any

from core.harness_user_suffix import strip_harness_from_user_message
from core.text_sanitize import strip_think_blocks


def _content_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for part in content:
            if not isinstance(part, dict):
                continue
            if part.get("type") == "text" and isinstance(part.get("text"), str):
                parts.append(part["text"])
        return "\n".join(parts)
    return ""


def chat_items_from_messages(messages: list[dict[str, Any]] | None) -> list[dict[str, str]]:
    """User/agent lines only — matches Desktop ChatTranscript items."""
    items: list[dict[str, str]] = []
    if not messages:
        return items
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        role = msg.get("role")
        if role not in ("user", "assistant"):
            continue
        raw = _content_text(msg.get("content"))
        if role == "user":
            raw = str(strip_harness_from_user_message(raw))
        else:
            raw = strip_think_blocks(raw)
        text = raw.strip()
        if role == "assistant" and not text:
            tool_calls = msg.get("tool_calls") or []
            names: list[str] = []
            for tc in tool_calls:
                if not isinstance(tc, dict):
                    continue
                fn = tc.get("function") if isinstance(tc.get("function"), dict) else {}
                name = str((fn or {}).get("name") or "").strip()
                if name:
                    names.append(name)
            if names:
                items.append(
                    {
                        "kind": "status",
                        "text": f"Tools: {', '.join(names)}",
                    }
                )
            continue
        if not text:
            continue
        kind = "user" if role == "user" else "agent"
        items.append({"kind": kind, "text": text})
    return items