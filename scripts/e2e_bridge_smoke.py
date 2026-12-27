# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — end-to-end bridge smoke test (no GPU, no network)
"""Start the real bridge against the mAgent core checkout and a fake OpenAI-compatible model server.

Checks: hello/version, init (session ready), chat turn with a shell confirm (approved), tool result
reaches the model, turn_done, Anthropic skill question (denied), MCP server add + connect + tool list,
timings for each phase.

Usage (from magent-desktop):
    <core>/.venv/Scripts/python scripts/e2e_bridge_smoke.py [--core ../magent]
Exit code 0 = all checks passed.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESKTOP = HERE.parent
MARKER = "e2e-bridge-ok"


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class FakeModel(ThreadingHTTPServer):
    """Step 1: ask to run a shell command. Later steps: plain answer quoting the tool output."""

    daemon_threads = True

    def __init__(self) -> None:
        super().__init__(("127.0.0.1", 0), _ModelHandler)
        self.base = f"http://127.0.0.1:{self.server_address[1]}"
        self.requests: list[dict] = []
        self.tool_output_seen = False
        threading.Thread(target=self.serve_forever, daemon=True).start()


class _ModelHandler(BaseHTTPRequestHandler):
    server: FakeModel

    def log_message(self, *_a) -> None:
        pass

    def _json(self, body: object, code: int = 200) -> None:
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        if self.path.startswith("/health"):
            self._json({"status": "ok"})
        elif self.path.startswith("/v1/models"):
            self._json({"object": "list", "data": [{"id": "fake-coder", "object": "model"}]})
        elif self.path.startswith("/props"):
            self._json({"default_generation_settings": {"n_ctx": 32768}, "n_ctx": 32768})
        else:
            self._json({"error": "not found"}, 404)

    def do_POST(self) -> None:
        n = int(self.headers.get("Content-Length") or 0)
        req = json.loads(self.rfile.read(n) or b"{}")
        if not self.path.startswith("/v1/chat/completions"):
            self._json({"error": "not found"}, 404)
            return
        self.server.requests.append(req)
        msgs = req.get("messages") or []
        tool_msgs = [m for m in msgs if m.get("role") == "tool"]
        if any(MARKER in str(m.get("content")) for m in tool_msgs):
            self.server.tool_output_seen = True
        if not tool_msgs:
            message = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {
                            "name": "run_terminal",
                            "arguments": json.dumps({"command": f"echo {MARKER}"}),
                        },
                    }
                ],
            }
            finish = "tool_calls"
        else:
            message = {"role": "assistant", "content": f"The command printed {MARKER}. Nothing was edited."}
            finish = "stop"
        if req.get("stream"):
            self._stream(message, finish)
        else:
            self._json(
                {
                    "id": "c1",
                    "object": "chat.completion",
                    "created": int(time.time()),
                    "model": "fake-coder",
                    "choices": [{"index": 0, "message": message, "finish_reason": finish}],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
                }
            )

    def _stream(self, message: dict, finish: str) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()

        def chunk(delta: dict, fr: str | None = None) -> None:
            body = {
                "id": "c1",
                "object": "chat.completion.chunk",
                "created": int(time.time()),
                "model": "fake-coder",
                "choices": [{"index": 0, "delta": delta, "finish_reason": fr}],
            }
            self.wfile.write(f"data: {json.dumps(body)}\n\n".encode())
            self.wfile.flush()

        chunk({"role": "assistant"})
        if message.get("tool_calls"):
            for i, tc in enumerate(message["tool_calls"]):
                chunk({"tool_calls": [{"index": i, **tc}]})
        else:
            chunk({"content": message["content"]})
        chunk({}, finish)
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()


async def drive(port: int, token: str, workspace: Path, mcp_base: str | None) -> dict[str, float]:
    import websockets

    timings: dict[str, float] = {}
    uri = f"ws://127.0.0.1:{port}/ws?token={token}"
    async with websockets.connect(uri, max_size=None, origin="http://127.0.0.1") as ws:

        async def wait_for(pred, what: str, timeout: float = 60.0) -> dict:
            end = time.monotonic() + timeout
            while True:
                left = end - time.monotonic()
                if left <= 0:
                    raise TimeoutError(f"timed out waiting for {what}")
                msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=left))
                if msg.get("type") == "error":
                    raise RuntimeError(f"bridge error while waiting for {what}: {msg.get('message')}")
                if msg.get("type") == "confirm_request" and what != "confirm_request":
                    raise RuntimeError(f"unexpected confirm while waiting for {what}: {msg.get('title')}")
                if pred(msg):
                    return msg

        hello = await wait_for(lambda m: m.get("type") == "hello", "hello")
        print(f"  hello: bridge {hello.get('bridge_version')} / core {hello.get('core_version')}")

        t0 = time.monotonic()
        await ws.send(json.dumps({"type": "init", "workspace": str(workspace), "fresh": True,
                                  "mode": "act", "permission": "edit"}))
        ready = await wait_for(lambda m: m.get("type") == "ready", "ready", 90)
        timings["init"] = time.monotonic() - t0
        print(f"  ready: model={ready.get('model_id')} lm_online={ready.get('lm_online')} provider={ready.get('provider')}")
        if (ready.get("provider") or {}).get("local") is not True:
            raise RuntimeError(f"implicit local setup must report a local provider: {ready.get('provider')}")

        t0 = time.monotonic()
        await ws.send(json.dumps({"type": "chat", "text": "Run a shell command that prints a marker."}))
        req = await wait_for(lambda m: m.get("type") == "confirm_request", "confirm_request", 90)
        timings["first_confirm"] = time.monotonic() - t0
        print(f"  confirm: {req.get('title')!r} - approving")
        await ws.send(json.dumps({"type": "confirm_response", "id": req["id"], "ok": True}))
        await wait_for(lambda m: m.get("type") == "turn_done", "turn_done", 120)
        timings["turn"] = time.monotonic() - t0

        # Providers page (core 0.4.0+): the implicit local provider is listed and active; usage answers.
        await ws.send(json.dumps({"type": "list_providers"}))
        prov = await wait_for(lambda m: m.get("type") == "providers", "providers")
        rows = prov.get("rows") or []
        if prov.get("can_switch"):
            if not any(r.get("active") and r.get("local") for r in rows):
                raise RuntimeError(f"providers page must show an active local provider: {rows}")
        print(f"  providers: {[r.get('name') for r in rows]} can_switch={prov.get('can_switch')} {prov.get('note') or ''}")
        await ws.send(json.dumps({"type": "get_usage"}))
        usage = await wait_for(lambda m: m.get("type") == "usage", "usage")
        if prov.get("can_switch") and not usage.get("lines"):
            raise RuntimeError(f"usage must answer with lines: {usage}")
        print(f"  usage: {(usage.get('lines') or ['(core too old)'])[0]}")
        # Internet switch (core 0.4.1+). Read only: setting it would write the user's config.toml.
        await ws.send(json.dumps({"type": "get_internet", "log": True}))
        net = await wait_for(lambda m: m.get("type") == "internet", "internet")
        if net.get("available") and net.get("mode") not in ("off", "ask", "on"):
            raise RuntimeError(f"internet mode must be off/ask/on: {net}")
        print(f"  internet: {net.get('mode') if net.get('available') else '(core too old)'} ({net.get('source', '')})")

        # Anthropic skills (core 0.4.2+): a PowerPoint request asks before the pptx skill is used — with an
        # "Always use this skill" button. Denied here, so nothing is downloaded (no network in this test).
        t0 = time.monotonic()
        await ws.send(json.dumps({"type": "chat", "text": "Make a PowerPoint presentation about the e2e marker."}))
        titles: list[str] = []
        while True:
            msg = await wait_for(lambda m: m.get("type") in ("confirm_request", "turn_done"), "confirm_request", 120)
            if msg["type"] == "turn_done":
                break
            titles.append(str(msg.get("title")))
            if msg.get("title") == "Skill":
                if "pptx" not in str(msg.get("body")) or msg.get("allow_always_label") != "Always use this skill":
                    raise RuntimeError(f"skill question looks wrong: {msg}")
                if msg.get("escalates_to_full"):
                    raise RuntimeError("Always for a skill must never grant FULL access")
            await ws.send(json.dumps({"type": "confirm_response", "id": msg["id"], "ok": False}))
        timings["skill_turn"] = time.monotonic() - t0
        if titles[:1] != ["Skill"]:
            raise RuntimeError(f"expected the skill question first, got {titles}")
        print(f"  skills: asked {titles[0]!r} before the turn - denied")

        if mcp_base:
            t0 = time.monotonic()
            await ws.send(json.dumps({"type": "mcp", "action": "save", "name": "e2e",
                                      "scope": "user", "spec": {"url": f"{mcp_base}/mcp"},
                                      "request_id": "r1"}))
            res = await wait_for(lambda m: m.get("type") == "mcp_result", "mcp_result")
            if not res.get("ok"):
                raise RuntimeError(f"MCP save failed: {res}")

            def connected(m: dict) -> bool:
                if m.get("type") != "mcp_state":
                    return False
                srv = [s for s in m.get("servers") or [] if s.get("name") == "e2e"]
                return bool(srv and srv[0].get("status") == "connected" and srv[0].get("tools"))

            st = await wait_for(connected, "MCP server connected", 30)
            tools = [t["name"] for s in st["servers"] if s["name"] == "e2e" for t in s["tools"]]
            timings["mcp_connect"] = time.monotonic() - t0
            print(f"  mcp: connected, tools={tools}")
    return timings


def first_run_hello(bridge_python: list[str], env: dict[str, str]) -> dict:
    """Start a bridge with no model configured and return its hello (first-run setup offer)."""
    import urllib.request

    import websockets

    port = _free_port()
    proc = subprocess.Popen(
        [*bridge_python, "-m", "magent_desktop_bridge", "--port", str(port)],
        cwd=str(DESKTOP / "bridge"), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        deadline = time.monotonic() + 60
        while True:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1):
                    break
            except OSError:
                if proc.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError("first-run bridge did not start")
                time.sleep(0.2)

        async def _hello() -> dict:
            uri = f"ws://127.0.0.1:{port}/ws?token={env['MAGENT_DESKTOP_BRIDGE_TOKEN']}"
            async with websockets.connect(uri, origin="http://127.0.0.1") as sock:
                return json.loads(await asyncio.wait_for(sock.recv(), timeout=30))

        return asyncio.run(_hello())
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--core", default=str(DESKTOP.parent / "magent"))
    ap.add_argument("--runtime", action="store_true",
                    help="use the bundled runtime\\python.exe (what the installed app runs) instead of the core checkout")
    args = ap.parse_args()
    core = Path(args.core).resolve()
    bridge_python = [sys.executable]
    if args.runtime:
        rt = DESKTOP / "runtime" / ("python.exe" if os.name == "nt" else "bin/python3")
        if not rt.is_file():
            print(f"FAIL: no bundled runtime at {rt} (run scripts/Build-Runtime.ps1)")
            return 1
        bridge_python = [str(rt), "-s"]

    model = FakeModel()
    mcp_server = None
    fixtures = core / "tests" / "fixtures"
    if (fixtures / "mcp_http_server.py").is_file():
        sys.path.insert(0, str(core))
        from tests.fixtures.mcp_http_server import FakeMcpServer

        mcp_server = FakeMcpServer()

    tmp = Path(tempfile.mkdtemp(prefix="magent-e2e-"))
    workspace = tmp / "workspace"
    workspace.mkdir()
    (workspace / "README.md").write_text("# e2e workspace\n", encoding="utf-8")
    dummy = tmp / "dummy.gguf"
    dummy.write_bytes(b"")

    port = _free_port()
    token = "e2e-token"
    env = {
        **os.environ,
        "PYTHONUTF8": "1",
        "MAGENT_DESKTOP_BRIDGE": "1",
        "MAGENT_DESKTOP_BRIDGE_TOKEN": token,
        "PYTHONPATH": os.pathsep.join([str(core), str(DESKTOP / "bridge")]),
        # Isolated state; the fake server answers /health, so no llama-server is started.
        "MAGENT_AGENT_STATE_DIR": str(tmp / "state"),
        "MAGENT_CONFIG_FILE": str(tmp / "no-config.toml"),
        "MAGENT_LLAMA_SERVER": str(dummy),
        "MAGENT_LLAMA_MODEL": str(dummy),
        "MAGENT_LM_STUDIO_HOST": model.base,
        "MAGENT_VISION_LLAMA_MODEL": str(tmp / "no-vision.gguf"),
        "MAGENT_VISION_LM_HOST": model.base,
        "MAGENT_CODER_MODELS": str(dummy),
        "MAGENT_MAX_AGENT_ITERATIONS": "8",
    }
    log = (tmp / "bridge.log").open("w", encoding="utf-8")
    t_start = time.monotonic()
    proc = subprocess.Popen(
        [*bridge_python, "-m", "magent_desktop_bridge", "--port", str(port)],
        cwd=str(DESKTOP / "bridge"), env=env, stdout=log, stderr=subprocess.STDOUT,
    )
    ok = False
    try:
        import urllib.request

        deadline = time.monotonic() + 60
        while True:
            if proc.poll() is not None:
                raise RuntimeError(f"bridge exited early with code {proc.returncode}")
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1):
                    break
            except OSError:
                if time.monotonic() > deadline:
                    raise TimeoutError("bridge /health never came up")
                time.sleep(0.2)
        startup = time.monotonic() - t_start
        print(f"bridge up in {startup:.2f}s ({'bundled runtime' if args.runtime else f'core: {core}'})")
        timings = asyncio.run(drive(port, token, workspace, mcp_server.base if mcp_server else None))
        timings = {"bridge_start": startup, **timings}
        if not model.tool_output_seen:
            raise RuntimeError("approved shell output never reached the model")
        bare = {k: v for k, v in env.items() if not k.startswith(("MAGENT_LLAMA_", "MAGENT_LM_STUDIO", "MAGENT_LLM_STUDIO"))}
        hello = first_run_hello(bridge_python, bare)
        if "needs_setup" not in hello:
            raise RuntimeError("bridge hello has no needs_setup flag")
        if hello["needs_setup"]:
            if not hello.get("setup_models"):
                raise RuntimeError(f"first-run hello without model list: {hello}")
            rec = [m["key"] for m in hello["setup_models"] if m.get("recommended")]
            print(f"  first run: setup offered ({hello.get('setup_hardware')}; recommended {rec})")
        else:
            print("  first run: not offered (this machine has MAGENT_LLAMA_* user variables)")
        print("timings:", {k: round(v, 2) for k, v in timings.items()})
        ok = True
    except Exception as exc:
        print(f"FAIL: {exc}")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        log.close()
        if mcp_server:
            mcp_server.stop()
        model.shutdown()
        if not ok:
            print("--- bridge log (tail) ---")
            print("\n".join((tmp / "bridge.log").read_text(encoding="utf-8", errors="replace").splitlines()[-40:]))
    print("E2E PASS" if ok else "E2E FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
