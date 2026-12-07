# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge UI for mAgent core
"""Bake markdown docs into setup-guide-docs.js for SETUP_GUIDE.html (offline-friendly)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "setup-guide-docs.js"

DOC_PATHS = [
    "README.md",
    "docs/INSTALL-WINDOWS.md",
    "docs/ARCHITECTURE.md",
    "docs/CORE_SYNC.md",
]


def _render_md(text: str) -> str:
    try:
        import markdown
    except ImportError as exc:
        raise SystemExit(
            "Install markdown: pip install markdown  (or use magent\\.venv)"
        ) from exc
    return markdown.markdown(
        text,
        extensions=["fenced_code", "tables", "sane_lists"],
        output_format="html5",
    )


def _title_from_md(text: str, fallback: str) -> str:
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("# "):
            return line[2:].strip()
    return fallback


def main() -> int:
    payload: dict[str, dict[str, str]] = {}
    for rel in DOC_PATHS:
        path = ROOT / rel
        if not path.is_file():
            print(f"skip missing {rel}", file=sys.stderr)
            continue
        raw = path.read_text(encoding="utf-8")
        payload[rel.replace("\\", "/")] = {
            "title": _title_from_md(raw, path.stem),
            "html": _render_md(raw),
        }
    js = (
        "// Auto-generated — run: python scripts/embed_setup_guide_docs.py\n"
        "window.MAGENT_GUIDE_DOCS = "
        + json.dumps(payload, ensure_ascii=False)
        + ";\n"
    )
    OUT.write_text(js, encoding="utf-8")
    print(f"Wrote {OUT} ({len(payload)} docs)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())