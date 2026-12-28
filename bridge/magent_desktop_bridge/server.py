# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge to mAgent core

from __future__ import annotations

import argparse
import asyncio
import json
import threading
from pathlib import Path
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from magent_desktop_bridge.auth import BridgeAuthMiddleware, require_ws_auth
from magent_desktop_bridge.version_info import version_payload

from core.execution_loop import AgentRunResult, AgentSession
from core.persist_ui import report_persist_to_ui
from core.startup import bootstrap
from core.turn_repair import repair_orphan_tool_calls
from interface.commands import CommandResult, handle_slash_command
from memory.session_memory import (
    SessionRecord,
    delete_all_session_records,
    delete_session_record,
    latest_resumable_session,
    list_sessions,
    workspace_path_key,
)

from magent_desktop_bridge.bridge_ui import BridgeAgentUI, ConfirmBroker, make_ui
from magent_desktop_bridge.session_api import (
    attach_image_path,
    clear_pending_images,
    list_models_payload,
    session_snapshot,
    set_mode,
    set_permission,
    set_workspace,
    switch_model,
)
from magent_desktop_bridge.settings_api import apply_setting, settings_snapshot, reset_to_defaults
from magent_desktop_bridge import internet_api, mcp_api, providers_api, setup_api
from magent_desktop_bridge.incognito import mark_incognito, persist_turn
from magent_desktop_bridge.transcript_hydrate import chat_items_from_messages
from magent_desktop_bridge.workspace_api import (
    file_changes,
    list_directory,
    mark_backup_session_start,
    new_backup_store,
    read_text_file,
    tree_roots,
)
import config
from interface.commands import _rebuild_messages

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 18742


class SessionHub:
    def __init__(self) -> None:
        self.session: AgentSession | None = None
        self.model_id: str = ""
        self.lm_online: bool = False
        self.ui: BridgeAgentUI | None = None
        self.broker = ConfirmBroker()
        self._emit_loop: asyncio.AbstractEventLoop | None = None
        self._ws: WebSocket | None = None
        self._turn_lock = threading.Lock()
        self._busy = False
        self.incognito = False
        self._tasks: set[asyncio.Task[None]] = set()
        self._prompt_queue: list[dict[str, Any]] = []
        self._pending_interrupt: dict[str, Any] | None = None
        mcp_api.watch(self._on_mcp_change)

    def _on_mcp_change(self, workspace: Path) -> None:
        """Runs on MCP worker threads: push live server status to the UI."""
        if not (self._emit_loop and self._ws and self.session):
            return
        if self.session.workspace.resolve() == workspace:
            asyncio.run_coroutine_threadsafe(
                self.send(mcp_api.state_message(workspace)), self._emit_loop
            )

    async def run_mcp_action(self, msg: dict[str, Any]) -> None:
        reply: dict[str, Any] = {"type": "mcp_result", "request_id": msg.get("request_id")}
        session = self.session
        if not session:
            await self.send({**reply, "ok": False, "error": "Open a project first"})
            return
        try:
            result = await asyncio.to_thread(mcp_api.run_action, session.workspace, msg)
        except Exception as exc:
            result = {"ok": False, "error": f"MCP action failed: {exc}"}
        if msg.get("action") in ("save", "remove", "enable") and not self._busy:
            session.refresh_system_prompt()
        await self.send(await asyncio.to_thread(mcp_api.state_message, session.workspace))
        await self.send({**reply, **result})

    def queue_room(self) -> bool:
        return (
            config.MAX_QUEUED_PROMPTS > 0
            and len(self._prompt_queue) < config.MAX_QUEUED_PROMPTS
        )

    def enqueue_prompt(self, line: str, *, slash: bool) -> tuple[bool, str | None]:
        if config.MAX_QUEUED_PROMPTS <= 0:
            return False, "Queuing is disabled"
        if len(self._prompt_queue) >= config.MAX_QUEUED_PROMPTS:
            return False, f"Queue full (max {config.MAX_QUEUED_PROMPTS})"
        self._prompt_queue.append({"line": line, "slash": slash})
        return True, None

    def schedule_interrupt(self, line: str, *, slash: bool) -> None:
        self._pending_interrupt = {"line": line, "slash": slash}
        if self.ui:
            self.ui.status("Interrupting current task — your new prompt runs next…")
        self.cancel()

    def _drain_prompt_queue(self) -> None:
        if self._busy or not self.session or not self.ui:
            return
        if self._pending_interrupt:
            item = self._pending_interrupt
            self._pending_interrupt = None
            line = str(item.get("line", "")).strip()
            if line:
                self.run_turn_async(line, slash=bool(item.get("slash")))
            return
        if not self._prompt_queue:
            return
        item = self._prompt_queue.pop(0)
        line = str(item.get("line", "")).strip()
        if not line:
            self._drain_prompt_queue()
            return
        waiting = len(self._prompt_queue)
        if waiting:
            self.ui.status(f"Running queued prompt ({waiting} more waiting)…")
        else:
            self.ui.status("Running queued prompt…")
        self.run_turn_async(line, slash=bool(item.get("slash")))

    def _queue_depth(self) -> int:
        n = len(self._prompt_queue)
        if self._pending_interrupt:
            n += 1
        return n

    def _wire_ui_to_session(self) -> None:
        if not self.ui or not self.session:
            return
        session = self.session
        self.ui.full_shell_auto_allow = session.full_shell_auto_allow
        self.ui.token_totals_provider = lambda: (
            self.session.token_totals if self.session else None
        )
        from magent_desktop_bridge.session_api import context_snapshot_for_session

        hub = self

        def _context_snap(prompt_est: int | None = None) -> Any:
            if not hub.session:
                return None
            return context_snapshot_for_session(
                hub.session, prompt_token_est=prompt_est
            )

        self.ui.context_snapshot_provider = _context_snap

    def bind_ws(self, ws: WebSocket, loop: asyncio.AbstractEventLoop) -> None:
        self._ws = ws
        self._emit_loop = loop

        def _send(msg: dict[str, Any], *, block: bool = False) -> None:
            if self._emit_loop is None or self._ws is None:
                return
            fut = asyncio.run_coroutine_threadsafe(self._ws.send_json(msg), self._emit_loop)
            # Never block the turn thread on UI previews — that stalls LM Studio streaming.
            if not block:
                return
            try:
                fut.result(timeout=30)
            except Exception:
                pass

        self.broker.attach_sender(lambda m: _send(m, block=False))

        def emit(msg: dict[str, Any]) -> None:
            _send(msg, block=False)

        if self.ui is None:
            self.ui = make_ui(emit, self.broker)
            self._wire_ui_to_session()
        else:
            self.ui.emit = emit

    def start_task(self, coro: Any) -> None:
        task = asyncio.create_task(coro)
        self._tasks.add(task)  # the event loop keeps only weak references
        task.add_done_callback(self._tasks.discard)

    async def send(self, msg: dict[str, Any]) -> None:
        if self._ws:
            await self._ws.send_json(msg)

    async def push_session_state(self) -> None:
        if not self.session:
            return
        await self.send(
            {
                "type": "session_state",
                **session_snapshot(self.session, busy=self._busy, incognito=self.incognito),
                "queue_depth": self._queue_depth(),
                "provider": _provider_info(),
                "internet": internet_api.payload(),
            }
        )

    def bootstrap_session(
        self,
        *,
        workspace: Path,
        model: str | None = None,
        resume: str | None = None,
        read_only: bool = False,
        no_analyze: bool = True,
    ) -> str | None:
        ns = argparse.Namespace(
            workspace=workspace,
            model=model,
            read_only=read_only,
            resume=resume,
            classic=False,
            tui=False,
            no_analyze=no_analyze,
            analyze=False,
        )

        def status(_msg: str) -> None:
            if self.ui:
                self.ui.status(_msg)

        session, model_id, ws_path, permission, lm_online, err = bootstrap(
            ns, status_cb=status if not no_analyze else None
        )
        if err or not session or not model_id or not ws_path or permission is None:
            return err or "bootstrap failed"
        self.session = session
        mark_backup_session_start(getattr(session, "backups", None))
        self.model_id = model_id
        self.lm_online = lm_online
        # Desktop UI: verbose stream flushes huge tool-arg previews over WS; keep terminal default.
        session.stream_verbose = False
        self._wire_ui_to_session()
        for note in session.startup_notices:
            if self.ui:
                self.ui.error(note)
        session.startup_notices.clear()
        return None

    def run_turn_async(self, line: str, *, slash: bool) -> None:
        if not self.session or not self.ui:
            return

        def worker() -> None:
            with self._turn_lock:
                self._busy = True
                ui = self.ui
                assert ui is not None
                session = self.session
                assert session is not None
                incog = self.incognito
                try:
                    if slash or line.startswith("/"):
                        result: CommandResult = handle_slash_command(
                            line, session=session, ui=ui
                        )
                        if result.should_exit:
                            asyncio.run_coroutine_threadsafe(
                                self.send({"type": "exit_requested"}),
                                self._emit_loop or asyncio.get_event_loop(),
                            )
                        if self._emit_loop:
                            asyncio.run_coroutine_threadsafe(
                                self.push_session_state(), self._emit_loop
                            )
                        return

                    images = list(session.pending_images)
                    session.pending_images.clear()
                    ui.user_input_echo(line)
                    try:
                        run = session.run_turn(line, ui, image_paths=images)
                    except Exception as exc:
                        try:
                            session.messages = repair_orphan_tool_calls(session.messages)
                        except Exception:
                            pass
                        run = AgentRunResult(False, error=str(exc))
                        ui.error(f"Unexpected agent error: {exc}")
                    persist_turn(
                        session,
                        ui,
                        incognito=incog,
                        last_user_preview=line,
                        run=run,
                    )
                    if not incog:
                        try:
                            session.record_turn_to_project_memory(line, run)
                            session.refresh_system_prompt()
                        except OSError:
                            pass
                    if run.error:
                        ui.error(run.error)
                    elif run.finished and not run.assistant_text:
                        ui.status("Done (no text response).")
                finally:
                    self._busy = False
                    if self._emit_loop:
                        loop = self._emit_loop

                        async def _done() -> None:
                            await self.send({"type": "turn_done"})
                            await self.push_session_state()
                            if not incog:
                                await self.send(
                                    {
                                        "type": "sessions",
                                        "rows": _session_rows_for_hub(self),
                                    }
                                )

                        asyncio.run_coroutine_threadsafe(_done(), loop)
                    self._drain_prompt_queue()

        threading.Thread(target=worker, name="magent-turn", daemon=True).start()

    def cancel(self) -> None:
        self.broker.deny_all_pending()
        if self.session:
            self.session.signal_cancel()


def create_app(hub: SessionHub) -> FastAPI:
    app = FastAPI(title="mAgent Desktop Bridge")
    app.add_middleware(
        BridgeAuthMiddleware,
        skip_paths=frozenset({"/health"}),
    )

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "magent-desktop-bridge", **version_payload()}

    @app.get("/api/settings")
    def http_settings() -> dict[str, Any]:
        return settings_snapshot()

    @app.get("/api/workspace/tree")
    def workspace_tree() -> dict[str, Any]:
        if not hub.session:
            return {"error": "no session", "nodes": []}
        return tree_roots(hub.session.workspace)

    @app.get("/api/workspace/list")
    def workspace_list(path: str = "") -> dict[str, Any]:
        if not hub.session:
            return {"error": "no session", "entries": []}
        return list_directory(hub.session.workspace, path)

    @app.get("/api/workspace/file")
    def workspace_file(path: str = "") -> dict[str, Any]:
        if not hub.session:
            return {"error": "no session"}
        if not path:
            return {"error": "path required"}
        return read_text_file(hub.session.workspace, path)

    @app.get("/api/workspace/file-changes")
    def workspace_file_changes(path: str = "") -> dict[str, Any]:
        """Original content of a file the agent changed this session (for the diff peek)."""
        if not hub.session:
            return {"error": "no session"}
        if not path:
            return {"error": "path required"}
        return file_changes(
            getattr(hub.session, "backups", None), hub.session.workspace, path
        )

    @app.get("/api/env-hints")
    def env_hints() -> dict[str, str]:
        """Read-only paths users often set outside the app (setx / kit)."""
        return {
            "llama_server": config.LLAMA_SERVER_EXE or "(not set)",
            "llama_model": config.LLAMA_MODEL_PATH or "(not set)",
            "lm_studio_host": config.LM_STUDIO_HOST,
            "vision_model": config.VISION_LLAMA_MODEL_PATH or "(not set)",
            "state_dir": str(config.STATE_DIR),
        }

    @app.websocket("/ws")
    async def ws_endpoint(ws: WebSocket) -> None:
        await require_ws_auth(ws)
        loop = asyncio.get_running_loop()
        hub.bind_ws(ws, loop)
        await hub.send(
            {"type": "hello", **version_payload(), **(await asyncio.to_thread(setup_api.setup_status))}
        )
        if hub.session:

            async def _sync_client() -> None:
                try:
                    await hub.push_session_state()
                except Exception:
                    pass

            asyncio.create_task(_sync_client())
        try:
            while True:
                raw = await ws.receive_text()
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    await ws.send_json({"type": "error", "message": "invalid JSON"})
                    continue
                try:
                    await handle_client_message(hub, msg)
                except Exception as exc:
                    await ws.send_json(
                        {
                            "type": "error",
                            "message": f"Bridge handler error: {exc}",
                        }
                    )
        except WebSocketDisconnect:
            pass

    return app


def _provider_info() -> dict[str, Any]:
    """Active model provider for the UI badge (core 0.3.4+; older cores report local)."""
    try:
        from magent import providers

        p = providers.active_provider()
        return {"name": p.name, "kind": p.kind, "local": p.is_local, "label": p.label}
    except Exception:
        return {"name": "local", "kind": "", "local": True, "label": "local"}


def _session_rows_for_hub(hub: SessionHub) -> list[dict[str, str]]:
    if not hub.session:
        return []
    return list_sessions(workspace=str(hub.session.workspace))


def _session_mutation_blocked(hub: SessionHub) -> str | None:
    if hub._busy:
        return "Session is busy — wait for the current turn or cancel first."
    return None


async def handle_client_message(hub: SessionHub, msg: dict[str, Any]) -> None:
    mtype = msg.get("type")
    if mtype == "sync":
        if hub.session:
            await hub.push_session_state()
        return

    if mtype == "run_setup":
        loop = asyncio.get_running_loop()
        if not setup_api.run_setup(str(msg.get("model") or "auto"), hub.send, loop):
            await hub.send({"type": "error", "message": "Setup is already running."})
        return

    if mtype == "init":
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        ws_path = Path(str(msg.get("workspace", ""))).expanduser()
        if not ws_path.is_dir():
            await hub.send({"type": "error", "message": f"Workspace not found: {ws_path}"})
            return
        hub.incognito = bool(msg.get("incognito"))
        if hub.incognito and msg.get("resume"):
            await hub.send({"type": "error", "message": "Cannot resume a session in incognito mode"})
            return
        resume_id = None if hub.incognito else msg.get("resume")
        if (
            not resume_id
            and not hub.incognito
            and not bool(msg.get("fresh"))
        ):
            auto = latest_resumable_session(str(ws_path))
            if auto:
                resume_id = auto
        err = await asyncio.to_thread(
            hub.bootstrap_session,
            workspace=ws_path,
            model=msg.get("model"),
            resume=resume_id,
            read_only=bool(msg.get("read_only")),
            no_analyze=msg.get("no_analyze", True),
        )
        if err:
            await hub.send({"type": "error", "message": err})
            return
        assert hub.session
        if hub.incognito:
            mark_incognito(hub.session)
        if msg.get("mode"):
            set_mode(hub.session, str(msg.get("mode", "act")))
        if msg.get("permission"):
            set_permission(hub.session, str(msg.get("permission", "edit")))
        transcript = chat_items_from_messages(hub.session.messages)
        resumed = bool(resume_id)
        await hub.send(
            {
                "type": "ready",
                "session_id": hub.session.session_record.id if hub.session.session_record else "",
                "model_id": hub.model_id,
                "workspace": str(hub.session.workspace),
                "permission": hub.session.permission.value,
                "lm_online": hub.lm_online,
                "provider": _provider_info(),
                "resumed": resumed,
                "transcript": transcript,
                "prior_llm_messages": len(hub.session.messages),
            }
        )
        await hub.push_session_state()
        await hub.send({"type": "sessions", "rows": _session_rows_for_hub(hub)})
        await hub.send({"type": "models", **list_models_payload(hub.session.model_id)})
        return

    if mtype == "list_sessions":
        await hub.send({"type": "sessions", "rows": _session_rows_for_hub(hub)})
        return

    if mtype == "delete_session":
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        sid = str(msg.get("session_id", "")).strip()
        err = delete_session_record(sid)
        if err:
            await hub.send({"type": "error", "message": err})
            return
        if (
            hub.session
            and hub.session.session_record
            and hub.session.session_record.id == sid
        ):
            s = hub.session
            if not hub.incognito:
                rec = SessionRecord.new(s.workspace, s.model_id, s.permission)
                s.session_record = rec
                s.token_totals.reset()
                providers_api.reset_usage()
                s.messages = []
                s.backups = new_backup_store(s.workspace)
                _rebuild_messages(s)
                rec.save()
            await hub.push_session_state()
            await hub.send({"type": "event", "event": "session_reset"})
        await hub.send({"type": "sessions", "rows": _session_rows_for_hub(hub)})
        return

    if mtype == "delete_all_sessions":
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        ws = str(msg.get("workspace") or "").strip()
        if not ws and hub.session:
            ws = str(hub.session.workspace)
        if not ws:
            await hub.send({"type": "error", "message": "No workspace — open a project first"})
            return
        _, err = delete_all_session_records(workspace=ws)
        if err:
            await hub.send({"type": "error", "message": err})
            return
        if (
            hub.session
            and not hub.incognito
            and workspace_path_key(str(hub.session.workspace)) == workspace_path_key(ws)
        ):
            s = hub.session
            rec = SessionRecord.new(s.workspace, s.model_id, s.permission)
            s.session_record = rec
            s.token_totals.reset()
            providers_api.reset_usage()
            s.messages = []
            s.backups = new_backup_store(s.workspace)
            _rebuild_messages(s)
            rec.save()
            await hub.push_session_state()
            await hub.send({"type": "event", "event": "session_reset"})
        await hub.send({"type": "sessions", "rows": _session_rows_for_hub(hub)})
        return

    if mtype == "confirm_response":
        ok = bool(msg.get("ok"))
        allow_always = bool(msg.get("allow_always"))
        hub.broker.resolve(str(msg.get("id", "")), ok, allow_always)
        if ok and allow_always and hub.session and msg.get("escalates_to_full"):
            hub.session.full_shell_auto_allow = True
            hub.session.permission = config.PermissionMode.FULL
            if hub.ui:
                hub.ui.full_shell_auto_allow = True
            _rebuild_messages(hub.session)
        return

    if mtype == "cancel":
        hub.cancel()
        if hub.ui and hasattr(hub.ui, "end_turn_activity"):
            hub.ui.end_turn_activity()
        await hub.send({"type": "event", "event": "cancelled"})
        await hub.push_session_state()
        return

    if mtype in ("chat", "slash"):
        text = str(msg.get("text", "")).strip()
        if not text:
            return
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        slash = mtype == "slash" or text.startswith("/")
        if hub._busy:
            if msg.get("interrupt"):
                hub.schedule_interrupt(text, slash=slash)
                return
            if msg.get("queue") or not config.PROMPT_BUSY_CHOICE_DIALOG:
                ok, err = hub.enqueue_prompt(text, slash=slash)
                if ok:
                    await hub.send(
                        {
                            "type": "event",
                            "event": "prompt_queued",
                            "depth": len(hub._prompt_queue),
                            "text": text[:400],
                        }
                    )
                    await hub.push_session_state()
                else:
                    await hub.send({"type": "error", "message": err or "Could not queue prompt"})
                return
            await hub.send(
                {
                    "type": "busy_prompt",
                    "text": text[:400],
                    "slash": slash,
                    "queue_enabled": hub.queue_room(),
                }
            )
            return
        hub.run_turn_async(text, slash=slash)
        return

    if mtype == "get_settings":
        await hub.send({"type": "settings", **settings_snapshot()})
        return

    if mtype == "set_setting":
        err = apply_setting(str(msg.get("key", "")), msg.get("value"))
        if err:
            await hub.send({"type": "error", "message": err})
        else:
            await hub.send({"type": "settings", **settings_snapshot()})
            if msg.get("key") == "mcp_enabled" and hub.session:
                hub.start_task(hub.run_mcp_action({"action": "refresh"}))
        return

    if mtype == "mcp":
        # Not awaited: stopping a server may take seconds and must not block the socket.
        hub.start_task(hub.run_mcp_action(msg))
        return

    if mtype == "reset_settings":
        reset_to_defaults()
        await hub.send({"type": "settings", **settings_snapshot()})
        if hub.session:
            hub.start_task(hub.run_mcp_action({"action": "refresh"}))
        return

    if mtype == "list_providers":
        await hub.send({"type": "providers", **(await asyncio.to_thread(providers_api.providers_payload))})
        return

    if mtype == "use_provider":
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        name = str(msg.get("name", ""))
        res = await asyncio.to_thread(
            providers_api.use_provider, hub.session, name, bool(msg.get("consent"))
        )
        if res.get("consent_text"):
            await hub.send({"type": "provider_consent", "name": name, "text": res["consent_text"]})
            return
        if not res.get("ok"):
            await hub.send({"type": "error", "message": res.get("message") or "Provider not changed."})
        else:
            hub.model_id = hub.session.model_id
            await hub.send(
                {"type": "provider_changed", "provider": _provider_info(), "model_id": hub.model_id,
                 "message": res.get("message", "")}
            )
            payload = await asyncio.to_thread(list_models_payload, hub.session.model_id)
            await hub.send({"type": "models", **payload})
            await hub.push_session_state()
        await hub.send({"type": "providers", **(await asyncio.to_thread(providers_api.providers_payload))})
        return

    if mtype == "test_provider":
        name = str(msg.get("name", ""))
        lines = await asyncio.to_thread(providers_api.test_provider, name)
        await hub.send({"type": "provider_test", "name": name, "lines": lines})
        return

    if mtype == "get_internet":
        await hub.send({"type": "internet", **internet_api.payload(with_log=bool(msg.get("log")))})
        return

    if mtype == "set_internet":
        # Allowed during a turn: switching off must apply to the next online action at once.
        mode = str(msg.get("mode", "")).strip().lower()
        if mode not in ("off", "ask", "on"):
            await hub.send({"type": "error", "message": f"Unknown internet mode: {mode}"})
            return
        data = await asyncio.to_thread(internet_api.set_mode, hub.session, mode)
        await hub.send({"type": "internet", **data})
        await hub.send({"type": "providers", **(await asyncio.to_thread(providers_api.providers_payload))})
        return

    if mtype == "clear_internet_log":
        await hub.send({"type": "internet", **internet_api.clear_log()})
        return

    if mtype == "get_usage":
        await hub.send({"type": "usage", **providers_api.usage_payload()})
        return

    if mtype == "list_models":
        mid = hub.session.model_id if hub.session else ""
        payload = await asyncio.to_thread(list_models_payload, mid)
        await hub.send({"type": "models", **payload})
        return

    if mtype == "set_model":
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        err = await asyncio.to_thread(
            switch_model, hub.session, str(msg.get("model_id", ""))
        )
        if err:
            await hub.send({"type": "error", "message": err})
        payload = await asyncio.to_thread(list_models_payload, hub.session.model_id)
        await hub.send({"type": "models", **payload})
        await hub.push_session_state()
        return

    if mtype == "set_mode":
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        set_mode(hub.session, str(msg.get("mode", "act")))
        await hub.push_session_state()
        return

    if mtype == "set_permission":
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        err = set_permission(hub.session, str(msg.get("permission", "edit")))
        if err:
            await hub.send({"type": "error", "message": err})
        await hub.push_session_state()
        return

    if mtype == "set_workspace":
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        err = set_workspace(hub.session, Path(str(msg.get("workspace", ""))))
        if err:
            await hub.send({"type": "error", "message": err})
        await hub.push_session_state()
        return

    if mtype == "attach_image":
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        err = attach_image_path(hub.session, Path(str(msg.get("path", ""))))
        if err:
            await hub.send({"type": "error", "message": err})
        await hub.push_session_state()
        return

    if mtype == "clear_attachments":
        if hub.session:
            clear_pending_images(hub.session)
            await hub.push_session_state()
        return

    if mtype == "new_session":
        busy = _session_mutation_blocked(hub)
        if busy:
            await hub.send({"type": "error", "message": busy})
            return
        if not hub.session:
            await hub.send({"type": "error", "message": "Send init first"})
            return
        hub._prompt_queue.clear()
        hub._pending_interrupt = None
        s = hub.session
        if not hub.incognito:
            s.persist()
        rec = SessionRecord.new(s.workspace, s.model_id, s.permission)
        s.session_record = rec
        s.token_totals.reset()
        providers_api.reset_usage()
        s.messages = []
        s.paths_read_session.clear()
        s.path_read_digests_session.clear()
        s.backups = new_backup_store(s.workspace)
        _rebuild_messages(s)
        if hub.incognito:
            mark_incognito(s)
        else:
            rec.save()
        if not hub.incognito:
            await hub.send({"type": "sessions", "rows": _session_rows_for_hub(hub)})
        await hub.push_session_state()
        await hub.send({"type": "event", "event": "session_reset"})
        return

    await hub.send({"type": "error", "message": f"unknown type: {mtype}"})


def run_server(host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> None:
    import uvicorn

    hub = SessionHub()
    app = create_app(hub)
    uvicorn.run(app, host=host, port=port, log_level="info")