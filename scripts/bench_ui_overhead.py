# Copyright (c) 2026 M.Milde
# mAgent Desktop — terminal vs Desktop speed check (no GPU, no network)
"""Is mAgent Desktop slower than the terminal edition? Same core, same fake model, same turns.

terminal path: bootstrap() + session.run_turn() in one process (what `magent` does under the Textual UI)
desktop path:  the real bridge process, driven over its WebSocket exactly like the Electron UI

The fake model streams a long answer (default 800 chunks) so per-token event overhead shows up.
Prints median turn time for each path and the difference.

Usage (from magent-desktop):
    <core>/.venv/Scripts/python scripts/bench_ui_overhead.py [--turns 5] [--chunks 800]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import subprocess
import sys
import tempfile
import textwrap
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESKTOP = HERE.parent


class StreamModel(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, chunks: int, delay: float) -> None:
        super().__init__(("127.0.0.1", 0), _Handler)
        self.base = f"http://127.0.0.1:{self.server_address[1]}"
        self.chunks = chunks
        self.delay = delay
        threading.Thread(target=self.serve_forever, daemon=True).start()


class _Handler(BaseHTTPRequestHandler):
    server: StreamModel

    def log_message(self, *_a) -> None:
        pass

    def _json(self, body: object) -> None:
        data = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        if self.path.startswith("/v1/models"):
            self._json({"object": "list", "data": [{"id": "fake-coder", "object": "model"}]})
        elif self.path.startswith("/props"):
            self._json({"default_generation_settings": {"n_ctx": 32768}, "n_ctx": 32768})
        else:
            self._json({"status": "ok"})

    def do_POST(self) -> None:
        n = int(self.headers.get("Content-Length") or 0)
        req = json.loads(self.rfile.read(n) or b"{}")
        words = [f"word{i} " for i in range(self.server.chunks)]
        if not req.get("stream"):
            msg = {"role": "assistant", "content": "".join(words)}
            self._json({"id": "c", "object": "chat.completion", "created": 0, "model": "fake-coder",
                        "choices": [{"index": 0, "message": msg, "finish_reason": "stop"}],
                        "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2}})
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()

        def chunk(delta: dict, fr: str | None = None) -> None:
            body = {"id": "c", "object": "chat.completion.chunk", "created": 0, "model": "fake-coder",
                    "choices": [{"index": 0, "delta": delta, "finish_reason": fr}]}
            self.wfile.write(f"data: {json.dumps(body)}\n\n".encode())

        chunk({"role": "assistant"})
        for w in words:
            chunk({"content": w})
            if self.server.delay:
                self.wfile.flush()
                time.sleep(self.server.delay)
        chunk({}, "stop")
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()


def _env(core: Path, tmp: Path, model: StreamModel, token: str) -> dict[str, str]:
    dummy = tmp / "dummy.gguf"
    dummy.write_bytes(b"")
    return {
        **os.environ,
        "PYTHONUTF8": "1",
        "MAGENT_DESKTOP_BRIDGE": "1",
        "MAGENT_DESKTOP_BRIDGE_TOKEN": token,
        "PYTHONPATH": os.pathsep.join([str(core), str(DESKTOP / "bridge")]),
        "MAGENT_AGENT_STATE_DIR": str(tmp / "state"),
        "MAGENT_CONFIG_FILE": str(tmp / "none.toml"),
        "MAGENT_LLAMA_SERVER": str(dummy),
        "MAGENT_LLAMA_MODEL": str(dummy),
        "MAGENT_CODER_MODELS": str(dummy),
        "MAGENT_LM_STUDIO_HOST": model.base,
        "MAGENT_VISION_LLAMA_MODEL": str(tmp / "none.gguf"),
        "MAGENT_VISION_LM_HOST": model.base,
    }


PROMPT = "Explain in a few words what a README file is for."

_TERMINAL_SCRIPT = textwrap.dedent(
    """
    import argparse, json, statistics, sys, time
    from pathlib import Path
    from magent.core.startup import bootstrap
    from tests.harness.capture_ui import CaptureUI
    ws, turns, prompt = Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    ns = argparse.Namespace(workspace=ws, model=None, read_only=False, resume=None, classic=False,
                            tui=False, no_analyze=True, analyze=False)
    t0 = time.perf_counter()
    session, model_id, *_rest = bootstrap(ns)
    init = time.perf_counter() - t0
    ui = CaptureUI()
    times = []
    for _ in range(turns):
        t = time.perf_counter()
        run = session.run_turn(prompt, ui)
        # Same post-turn work as magent/interface/textual_app.py after run_turn.
        session.persist(last_user_preview=prompt, run=run)
        session.record_turn_to_project_memory(prompt, run)
        session.refresh_system_prompt()
        times.append(time.perf_counter() - t)
    print(json.dumps({"init": init, "turns": times}))
    """
)


def run_terminal(core: Path, env: dict[str, str], ws: Path, turns: int) -> dict:
    out = subprocess.run(
        [sys.executable, "-c", _TERMINAL_SCRIPT, str(ws), str(turns), PROMPT],
        cwd=str(core), env=env, capture_output=True, text=True, timeout=600,
    )
    if out.returncode != 0:
        raise RuntimeError(f"terminal path failed:\n{out.stderr[-3000:]}")
    return json.loads(out.stdout.strip().splitlines()[-1])


async def _drive_bridge(port: int, token: str, ws: Path, turns: int) -> dict:
    import websockets

    uri = f"ws://127.0.0.1:{port}/ws?token={token}"
    async with websockets.connect(uri, max_size=None, origin="http://127.0.0.1") as sock:
        async def wait(kind: str, timeout: float = 300) -> int:
            n = 0
            end = time.monotonic() + timeout
            while True:
                msg = json.loads(await asyncio.wait_for(sock.recv(), timeout=end - time.monotonic()))
                n += 1
                if msg.get("type") == "error":
                    raise RuntimeError(msg.get("message"))
                if msg.get("type") == kind:
                    return n

        await wait("hello")
        t0 = time.perf_counter()
        await sock.send(json.dumps({"type": "init", "workspace": str(ws), "fresh": True, "mode": "act"}))
        await wait("ready")
        init = time.perf_counter() - t0
        times, events = [], []
        for _ in range(turns):
            t = time.perf_counter()
            await sock.send(json.dumps({"type": "chat", "text": PROMPT}))
            events.append(await wait("turn_done"))
            times.append(time.perf_counter() - t)
        return {"init": init, "turns": times, "events_per_turn": statistics.median(events)}


def run_desktop(core: Path, env: dict[str, str], ws: Path, turns: int, token: str) -> dict:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    t_start = time.perf_counter()
    proc = subprocess.Popen(
        [sys.executable, "-m", "magent_desktop_bridge", "--port", str(port)],
        cwd=str(DESKTOP / "bridge"), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1)
                break
            except OSError:
                if proc.poll() is not None or time.perf_counter() - t_start > 60:
                    raise RuntimeError("bridge did not start")
                time.sleep(0.1)
        startup = time.perf_counter() - t_start
        res = asyncio.run(_drive_bridge(port, token, ws, turns))
        res["process_start"] = startup
        return res
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--core", default=str(DESKTOP.parent / "magent"))
    ap.add_argument("--turns", type=int, default=5)
    ap.add_argument("--chunks", type=int, default=800)
    ap.add_argument("--delay", type=float, default=0.0, help="seconds between streamed chunks")
    args = ap.parse_args()
    core = Path(args.core).resolve()
    model = StreamModel(args.chunks, args.delay)
    results = {}
    for name in ("terminal", "desktop"):
        tmp = Path(tempfile.mkdtemp(prefix=f"magent-bench-{name}-"))
        ws = tmp / "ws"
        ws.mkdir()
        (ws / "README.md").write_text("# bench\n", encoding="utf-8")
        env = _env(core, tmp, model, "bench-token")
        results[name] = (run_terminal if name == "terminal" else
                         lambda c, e, w, t: run_desktop(c, e, w, t, "bench-token"))(core, env, ws, args.turns)
    term = statistics.median(results["terminal"]["turns"])
    desk = statistics.median(results["desktop"]["turns"])
    print(f"streamed chunks per answer: {args.chunks}, turns: {args.turns}")
    print(f"terminal  init {results['terminal']['init']:.2f}s  turn median {term:.3f}s")
    print(f"desktop   init {results['desktop']['init']:.2f}s  turn median {desk:.3f}s  "
          f"(bridge process start {results['desktop']['process_start']:.2f}s, "
          f"{results['desktop']['events_per_turn']:.0f} UI events/turn)")
    diff = desk - term
    print(f"desktop - terminal per turn: {diff * 1000:+.0f} ms ({(desk / term - 1) * 100:+.1f} %)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
