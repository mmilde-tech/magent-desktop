# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge to mAgent core

from __future__ import annotations

import threading
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable

from security.package_install import PackageInstallRequest, format_package_install_prompt


EmitFn = Callable[[dict[str, Any]], None]
ConfirmFn = Callable[[str, str, bool], bool]
ProjectTestFn = Callable[[str, str], str]
TokenTotalsFn = Callable[[], Any]
ContextSnapFn = Callable[[int | None], Any]


def _progress_payload(progress: Any) -> dict[str, Any] | None:
    if progress is None:
        return None
    from core.llm_stream_stats import progress_status_suffix, prompt_progress_hint

    return {
        "prompt_total": progress.prompt_total,
        "prompt_processed": progress.prompt_processed,
        "prompt_tokens": progress.prompt_tokens,
        "prompt_est": progress.prompt_est,
        "completion_tokens": progress.completion_tokens,
        "completion_est": progress.completion_est,
        "elapsed_sec": progress.elapsed_sec,
        "tokens_per_sec": progress.tokens_per_sec,
        "status_suffix": progress_status_suffix(progress) or None,
        "prompt_hint": prompt_progress_hint(progress),
    }


@dataclass
class BridgeAgentUI:
    """Agent UI adapter: core execution loop → WebSocket JSON events."""

    emit: EmitFn
    confirm: ConfirmFn
    confirm_project_test: ProjectTestFn
    broker: ConfirmBroker | None = None
    full_shell_auto_allow: bool = False
    token_totals_provider: TokenTotalsFn | None = None
    context_snapshot_provider: ContextSnapFn | None = None
    _log_section: str | None = field(default=None, init=False)
    _last_assistant_sent: str = field(default="", init=False)
    _last_preview_at: float = field(default=0.0, init=False)
    _last_preview_hint: str = field(default="", init=False)

    def _event(self, event_name: str, **payload: Any) -> None:
        self.emit({"type": "event", "event": event_name, **payload})

    def _enter_log_section(self, name: str) -> None:
        if self._log_section != name:
            self._log_section = name
            self._event("log_section", name=name)

    def show_splash(self, **_kwargs: Any) -> None:
        pass

    def user_input_echo(self, text: str) -> None:
        self._enter_log_section("user")
        self._event("user_message", text=text)

    def assistant_message(self, text: str) -> None:
        t = text.strip()
        if not t:
            return
        if t == self._last_assistant_sent:
            return
        self._last_assistant_sent = t
        self._enter_log_section("agent")
        self._event("assistant_message", text=text)

    def status(self, message: str) -> None:
        self._enter_log_section("activity")
        self._event("status", message=message)

    def error(self, message: str) -> None:
        self._enter_log_section("error")
        self._event("error", message=message)

    def activity_note(self, message: str) -> None:
        self._event("activity_note", message=message)

    def iteration_start(self, n: int) -> None:
        self._event("iteration_start", step=n)

    def begin_turn_activity(self) -> None:
        self._last_assistant_sent = ""
        self._event("turn_activity", phase="begin")

    def end_turn_activity(self) -> None:
        self._event("turn_activity", phase="end")

    def _context_meter_payload(self, prompt_token_est: int | None = None) -> dict[str, Any]:
        if not self.context_snapshot_provider:
            return {}
        snap = self.context_snapshot_provider(prompt_token_est)
        if snap is None:
            return {}
        from magent_desktop_bridge.session_api import context_meter_event_fields

        return context_meter_event_fields(snap)

    def llm_wait_start(
        self, step: int, model_id: str, *, context_tokens_est: int = 0
    ) -> None:
        payload: dict[str, Any] = {
            "phase": "start",
            "step": step,
            "model_id": model_id,
            "context_tokens_est": context_tokens_est,
        }
        payload.update(
            self._context_meter_payload(context_tokens_est if context_tokens_est else None)
        )
        self._event("llm_wait", **payload)

    def llm_wait_tick(self, elapsed_sec: int, step: int, model_id: str) -> None:
        self._event(
            "llm_wait",
            phase="tick",
            elapsed_sec=elapsed_sec,
            step=step,
            model_id=model_id,
        )

    def llm_wait_end(self) -> None:
        self._event("llm_wait", phase="end")

    def llm_live_preview(self, hint: str, step: int, model_id: str, *, progress=None) -> None:
        import time

        now = time.monotonic()
        if hint == self._last_preview_hint and now - self._last_preview_at < 0.35:
            return
        if now - self._last_preview_at < 0.25:
            return
        self._last_preview_at = now
        self._last_preview_hint = hint
        payload: dict[str, Any] = {"hint": hint, "step": step, "model_id": model_id}
        prog = _progress_payload(progress)
        if prog:
            payload["progress"] = prog
        self._event("llm_preview", **payload)

    def session_tokens_updated(self) -> None:
        if not self.token_totals_provider:
            return
        totals = self.token_totals_provider()
        if totals is None:
            return
        payload: dict[str, Any] = {
            "prompt_in": int(totals.prompt_in),
            "completion_out": int(totals.completion_out),
            "llm_calls": int(totals.llm_calls),
            "uses_estimates": bool(totals.uses_estimates),
        }
        payload.update(self._context_meter_payload())
        self._event("session_tokens", **payload)

    def tool_call(self, name: str, args: str) -> None:
        self._enter_log_section("tools")
        self._event("tool_call", name=name, args=args[:8000])

    def tool_result(self, name: str, result: dict) -> None:
        safe = {
            "success": result.get("success"),
            "error": str(result.get("error", ""))[:2000],
        }
        sources = result.get("sources")
        if isinstance(sources, list):
            # Web search/fetch: which sites the answer draws on (shown as site icons).
            safe["sources"] = [
                {"url": str(s.get("url", ""))[:500], "title": str(s.get("title", ""))[:200]}
                for s in sources[:10]
                if isinstance(s, dict) and str(s.get("url", "")).startswith(("http://", "https://"))
            ]
        self._event("tool_result", name=name, result=safe)

    def stream_token(self, token: str) -> None:
        self._event("stream_token", token=token)

    def end_stream(self) -> None:
        self._event("end_stream")

    def step_timeline_event(self, event: str, label: str) -> None:
        self._event("timeline", event=event, label=label)

    def plan_update(self, steps: list[dict[str, Any]]) -> None:
        """update_plan checklist → Desktop plan card (no model call)."""
        self._event(
            "plan",
            title="Plan",
            steps=[{"text": str(s.get("text", ""))[:200], "done": bool(s.get("done"))} for s in steps[:20]],
        )

    def fix_plan_update(self, state: object | None) -> None:
        issues = list(getattr(state, "issues", None) or [])
        if not issues:
            self._event("fix_plan", state=str(state)[:4000] if state else None)
            return
        steps = [
            {
                "text": f"{i.file or 'project'} — {i.problem}"[:200],
                "done": i.status in ("done", "unverified"),
            }
            for i in issues[:20]
        ]
        self._event("plan", title="Fix plan", steps=steps)

    def syntax_gate_summary(self, report: Any) -> None:
        self._emit_gate(report, "syntax")

    def delivery_gate_summary(self, report: Any) -> None:
        self._emit_gate(report, "delivery")

    def verify_gate_summary(self, report: Any) -> None:
        self._emit_gate(report, "verify")

    def read_before_edit_summary(self, report: Any) -> None:
        lines = report.activity_lines() if hasattr(report, "activity_lines") else []
        self._event("read_before_edit", lines=lines)

    def turn_completion_summary(
        self,
        *,
        modified_paths: list[str],
        trust: Any,
        path_crosscheck: str | None = None,
        explore_read_turn: bool = False,
        mode_footer: str | None = None,
        fuzzy_edits: list[dict[str, str]] | None = None,
    ) -> None:
        from core.turn_completion import format_turn_completion_block

        block = format_turn_completion_block(
            modified_paths,
            trust,
            path_crosscheck=path_crosscheck,
            explore_read_turn=explore_read_turn,
            fuzzy_edits=fuzzy_edits,
        )
        gates = [{"label": label, "status": status} for label, status in trust.gate_rows()]
        self._event(
            "turn_completion",
            text=block,
            modified_paths=list(modified_paths),
            gates=gates,
            path_crosscheck=path_crosscheck,
            explore_read_turn=explore_read_turn,
            mode_footer=mode_footer,
        )

    def confirm_action(self, reason: str) -> bool:
        return self.confirm("Confirm", reason, False)

    def confirm_full_shell(self, reason: str) -> bool:
        if self.full_shell_auto_allow:
            return True
        if self.broker:
            return bool(
                self.broker.request(
                    "FULL access",
                    reason,
                    True,
                    escalates_to_full=True,
                    allow_always_label="Allow always (full shell for this session)",
                ).get("ok")
            )
        return self.confirm("FULL access", reason, True)

    def confirm_project_test_run(self, reason: str, command: str) -> str:
        return self.confirm_project_test(reason, command)

    def confirm_skill_use(self, reason: str) -> str:
        """Anthropic skill for this request (core/anthropic_skills.py): "once" | "always" | "cancel"."""
        if not self.broker:
            return "once" if self.confirm("Skill", reason, False) else "cancel"
        r = self.broker.request("Skill", reason, True, allow_always_label="Always use this skill")
        if not r.get("ok"):
            return "cancel"
        return "always" if r.get("allow_always") else "once"

    def confirm_package_install(self, req: PackageInstallRequest, reason: str) -> bool:
        body = reason or format_package_install_prompt(req)
        if req.global_install:
            body += "\n\n⚠ GLOBAL / user-site install"
        return self.confirm("Package install", body, False)

    def models_table(self, llms: list, current: str | None) -> None:
        rows = []
        for m in llms:
            tags = []
            if m.loaded:
                tags.append("loaded")
            if current and m.id == current:
                tags.append("current")
            rows.append({"id": m.id, "tags": tags})
        self._event("models_table", rows=rows)

    def sessions_table(self, rows: list[dict[str, str]], current_id: str | None) -> None:
        self._event("sessions_table", rows=rows, current_id=current_id)

    def show_diff(self, text: str) -> None:
        self._event("diff", text=text[:12000])

    def show_edit_diff(self, info: dict) -> None:
        from config import MAX_EDIT_DIFF_LINES
        from security.diff_format import truncate_unified_diff

        path = str(info.get("path", "?"))
        raw = str(info.get("diff", "") or "")
        if raw in ("(no textual difference)", "(no backup — file was not modified via agent yet)"):
            self.status(f"{path} — {raw}")
            return
        body, truncated = truncate_unified_diff(raw, MAX_EDIT_DIFF_LINES, path=path)
        self._event(
            "edit_diff",
            info={
                "path": path,
                "lines_added": int(info.get("lines_added", 0)),
                "lines_removed": int(info.get("lines_removed", 0)),
                "diff": body,
                "truncated": truncated,
            },
        )

    def show_memory(self, title: str, body: str) -> None:
        self._event("memory", title=title, body=body[:16000])

    def help_text(self) -> None:
        from interface.terminal_ui import AgentUI

        # Reuse static help without instantiating Rich console output
        ui = AgentUI()
        self._event("help", message="See terminal /help for full list; use slash commands in the composer.")

    def _emit_gate(self, report: Any, kind: str) -> None:
        lines = report.activity_lines() if hasattr(report, "activity_lines") else []
        self._event("gate", kind=kind, lines=lines)


@dataclass
class ConfirmBroker:
    """Thread-safe confirm requests routed through the async WebSocket loop."""

    _lock: threading.Lock = field(default_factory=threading.Lock)
    _pending: dict[str, threading.Event] = field(default_factory=dict)
    _results: dict[str, dict[str, Any]] = field(default_factory=dict)
    _send: Callable[[dict[str, Any]], None] | None = None
    _last_request: dict[str, Any] | None = field(default=None, init=False)

    def attach_sender(self, send: Callable[[dict[str, Any]], None]) -> None:
        self._send = send
        with self._lock:
            if self._last_request and self._pending:
                send(dict(self._last_request))

    def request(
        self,
        title: str,
        body: str,
        allow_always: bool,
        *,
        escalates_to_full: bool = False,
        allow_always_label: str | None = None,
    ) -> dict[str, Any]:
        if not self._send:
            return {"ok": False, "allow_always": False}
        req_id = uuid.uuid4().hex[:12]
        ev = threading.Event()
        payload = {
            "type": "confirm_request",
            "id": req_id,
            "title": title,
            "body": body,
            "allow_always": allow_always,
            "escalates_to_full": escalates_to_full,
            "allow_always_label": allow_always_label
            or (
                "Allow always (full shell for this session)"
                if escalates_to_full
                else "Allow always"
            ),
        }
        with self._lock:
            self._pending[req_id] = ev
            self._last_request = payload
        self._send(payload)
        if not ev.wait(timeout=600):
            with self._lock:
                self._pending.pop(req_id, None)
                self._results.pop(req_id, None)
                if self._last_request and self._last_request.get("id") == req_id:
                    self._last_request = None
            return {"ok": False, "allow_always": False}
        with self._lock:
            result = self._results.pop(req_id, {"ok": False, "allow_always": False})
            self._pending.pop(req_id, None)
            if self._last_request and self._last_request.get("id") == req_id:
                self._last_request = None
        return result

    def deny_all_pending(self) -> None:
        with self._lock:
            for req_id, ev in list(self._pending.items()):
                self._results[req_id] = {"ok": False, "allow_always": False}
                ev.set()
            self._pending.clear()
            self._last_request = None

    def resolve(self, req_id: str, ok: bool, allow_always: bool = False) -> bool:
        with self._lock:
            ev = self._pending.get(req_id)
            if not ev:
                return False
            self._results[req_id] = {"ok": ok, "allow_always": allow_always}
            if self._last_request and self._last_request.get("id") == req_id:
                self._last_request = None
            ev.set()
        return True


def make_ui(
    emit: EmitFn,
    broker: ConfirmBroker,
) -> BridgeAgentUI:
    def _confirm(title: str, body: str, allow_always: bool) -> bool:
        r = broker.request(title, body, allow_always)
        return bool(r.get("ok"))

    def _project_test(reason: str, command: str) -> str:
        body = f"{reason}\n\nCommand:\n{command}"
        r = broker.request("Project tests", body, True)
        if not r.get("ok"):
            return "cancel"
        if r.get("allow_always"):
            return "always"
        return "once"

    ui = BridgeAgentUI(emit=emit, confirm=_confirm, confirm_project_test=_project_test)
    ui.broker = broker
    return ui