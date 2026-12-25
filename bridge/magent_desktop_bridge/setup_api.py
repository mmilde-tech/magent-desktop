# Copyright (c) 2026 M.Milde
# mAgent Desktop — first-run setup over the bridge
"""Run core ``magent setup`` (llama.cpp + model download, config.toml) from the Desktop UI.

Messages to the UI: ``setup_log`` {line}, ``setup_progress`` {pct, done_mb, total_mb}, ``setup_done`` {ok, error,
needs_setup}. The core reads the new config.toml in this process afterwards, so the next ``init`` uses it.
"""

from __future__ import annotations

import asyncio
import threading
from typing import Any, Awaitable, Callable

_lock = threading.Lock()
_MODEL_KEYS = {"auto", "3b", "7b", "30b"}


def needs_setup() -> bool:
    try:
        import config

        fn = getattr(config, "needs_setup", None)
        return bool(fn()) if fn else False
    except Exception:
        return False


def setup_status() -> dict[str, Any]:
    """For ``hello``: whether a first-run setup is needed and what the core would recommend."""
    out: dict[str, Any] = {"needs_setup": needs_setup()}
    if not out["needs_setup"]:
        return out
    try:
        from magent.core import model_recommend
        from magent.platform.hardware import probe

        hw = probe()
        rec = model_recommend.recommend(hw)
        out["setup_hardware"] = hw.summary()
        out["setup_models"] = [
            {
                "key": m.key,
                "label": m.label,
                "size_gb": round(m.size_mib / 1024, 1),
                "recommended": m.key == rec.key,
            }
            for m in model_recommend.CATALOG
        ]
    except Exception as exc:  # setup is optional; never break hello
        out["setup_error"] = str(exc)
    return out


def run_setup(
    model: str,
    send: Callable[[dict[str, Any]], Awaitable[None]],
    loop: asyncio.AbstractEventLoop,
) -> bool:
    """Start setup in a thread. False when one is already running."""
    if not _lock.acquire(blocking=False):
        return False
    model = model if model in _MODEL_KEYS else "auto"

    def emit(payload: dict[str, Any]) -> None:
        asyncio.run_coroutine_threadsafe(send(payload), loop)

    def say(line: str) -> None:
        for part in str(line).splitlines() or [""]:
            emit({"type": "setup_log", "line": part})

    def progress():
        last = [-1]

        def _p(done: int, total: int) -> None:
            if total <= 0:
                return
            pct = int(done * 100 / total)
            if pct != last[0]:
                last[0] = pct
                emit(
                    {
                        "type": "setup_progress",
                        "pct": pct,
                        "done_mb": round(done / 1048576),
                        "total_mb": round(total / 1048576),
                    }
                )

        return _p

    def worker() -> None:
        ok, error = False, ""
        try:
            from magent.core import setup_wizard
            import config

            rc = setup_wizard.run(["--yes", "--model", model], say=say, progress=progress)
            ok = rc == 0
            if ok:
                config.reload_user_config()
            else:
                error = "Setup did not finish - see the log above."
        except Exception as exc:
            error = f"Setup failed: {exc}"
        finally:
            _lock.release()
        emit({"type": "setup_done", "ok": ok, "error": error, "needs_setup": needs_setup()})

    threading.Thread(target=worker, name="magent-setup", daemon=True).start()
    return True
