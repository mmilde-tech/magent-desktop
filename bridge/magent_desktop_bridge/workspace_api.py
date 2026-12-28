# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — workspace file tree + read (IDE peek)

from __future__ import annotations

from pathlib import Path

from security.protected_paths import protected_path_reason_resolved

SKIP_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    ".local-agent",
    "dist",
    "dist-installer",
    ".pytest_cache",
}

TEXT_EXTENSIONS = {
    ".py",
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".json",
    ".md",
    ".html",
    ".css",
    ".scss",
    ".yaml",
    ".yml",
    ".toml",
    ".xml",
    ".svg",
    ".txt",
    ".bat",
    ".ps1",
    ".sh",
    ".csv",
    ".sql",
    ".env",
    ".gitignore",
}


def _safe_rel(workspace: Path, rel: str) -> Path | None:
    base = workspace.resolve()
    target = (base / rel.replace("\\", "/").lstrip("/")).resolve()
    try:
        target.relative_to(base)
    except ValueError:
        return None
    return target


def list_directory(workspace: Path, rel: str = "", *, limit: int = 200) -> dict:
    root = _safe_rel(workspace, rel) if rel else workspace.resolve()
    if root is None or not root.is_dir():
        return {"error": "invalid path", "entries": []}
    entries: list[dict] = []
    try:
        children = sorted(root.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
    except OSError as exc:
        return {"error": str(exc), "entries": []}
    for child in children:
        if child.name.startswith(".") and child.name not in (".env",):
            if child.is_dir() and child.name in SKIP_DIRS:
                continue
            if child.is_dir():
                continue
        if child.is_dir() and child.name in SKIP_DIRS:
            continue
        rel_path = child.relative_to(workspace.resolve()).as_posix()
        entries.append(
            {
                "name": child.name,
                "path": rel_path,
                "kind": "dir" if child.is_dir() else "file",
            }
        )
        if len(entries) >= limit:
            break
    return {"path": rel or ".", "entries": entries}


def tree_roots(workspace: Path, *, depth: int = 2, max_files: int = 400) -> dict:
    """Shallow tree for sidebar file explorer."""
    base = workspace.resolve()
    nodes: list[dict] = []
    count = 0

    def walk(dir_path: Path, level: int, parent_rel: str) -> None:
        nonlocal count
        if level > depth or count >= max_files:
            return
        try:
            items = sorted(dir_path.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
        except OSError:
            return
        for item in items:
            if item.name in SKIP_DIRS or (item.name.startswith(".") and item.name != ".env"):
                continue
            rel = item.relative_to(base).as_posix()
            if item.is_dir():
                nodes.append({"path": rel, "name": item.name, "kind": "dir", "depth": level})
                count += 1
                walk(item, level + 1, rel)
            else:
                if item.suffix.lower() in TEXT_EXTENSIONS or not item.suffix:
                    nodes.append({"path": rel, "name": item.name, "kind": "file", "depth": level})
                    count += 1
            if count >= max_files:
                return

    walk(base, 0, "")
    return {"workspace": str(base), "nodes": nodes}


def read_text_file(workspace: Path, rel: str, *, max_bytes: int = 400_000) -> dict:
    target = _safe_rel(workspace, rel)
    if target is None:
        return {"error": "path outside workspace"}
    blocked = protected_path_reason_resolved(workspace, rel)
    if blocked:
        return {"error": blocked, "path": rel}
    if not target.is_file():
        return {"error": "not a file"}
    try:
        size = target.stat().st_size
        if size > max_bytes:
            return {
                "error": f"file too large ({size} bytes; max {max_bytes})",
                "path": rel,
            }
        data = target.read_bytes()
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            return {"error": "binary file", "path": rel}
        return {"path": rel, "content": text, "language": _language_for(target)}
    except OSError as exc:
        return {"error": str(exc), "path": rel}


def _language_for(path: Path) -> str:
    ext = path.suffix.lower()
    return {
        ".py": "python",
        ".ts": "typescript",
        ".tsx": "typescript",
        ".js": "javascript",
        ".jsx": "javascript",
        ".json": "json",
        ".md": "markdown",
        ".html": "html",
        ".css": "css",
        ".scss": "scss",
        ".yaml": "yaml",
        ".yml": "yaml",
        ".toml": "toml",
        ".xml": "xml",
        ".sql": "sql",
        ".sh": "shell",
        ".ps1": "powershell",
        ".bat": "bat",
    }.get(ext, "plaintext")

def new_backup_store(workspace: Path):
    """BackupStore that remembers where this Desktop session's edits start.

    BackupStore loads the persisted change log on construction, so every record
    appended after that belongs to the current session.
    """
    from security.backups import BackupStore

    store = BackupStore(workspace)
    mark_backup_session_start(store)
    return store


def mark_backup_session_start(store) -> None:
    """Remember how many change records existed when this Desktop session began."""
    if store is not None and not hasattr(store, "desktop_session_start"):
        store.desktop_session_start = len(store.changes)


def file_changes(store, workspace: Path, rel: str) -> dict:
    """Content of a file before the agent's first edit in this session.

    original is "" for a file the agent created, None when the file was not
    changed in this session (or its backup was pruned).
    """
    rel_norm = rel.replace("\\", "/").lstrip("/")
    if _safe_rel(workspace, rel_norm) is None:
        return {"error": "path outside workspace"}
    if protected_path_reason_resolved(workspace, rel_norm):
        return {"path": rel_norm, "changed": False, "original": None}
    if store is None:
        return {"path": rel_norm, "changed": False, "original": None}
    mark_backup_session_start(store)
    start = int(getattr(store, "desktop_session_start", 0) or 0)
    first = next(
        (rec for rec in store.changes[start:] if rec.relative_path == rel_norm),
        None,
    )
    if first is None:
        return {"path": rel_norm, "changed": False, "original": None}
    if first.operation == "created_file":
        return {"path": rel_norm, "changed": True, "created": True, "original": ""}
    try:
        original = Path(first.backup_file).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return {"path": rel_norm, "changed": True, "original": None}
    return {"path": rel_norm, "changed": True, "created": False, "original": original}
