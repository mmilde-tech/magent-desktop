import { useCallback, useEffect, useRef, useState } from "react";
import { isLmConnectionError } from "../lib/errors";
import type { McpRequest, McpResult, McpState } from "../lib/mcp";
import {
  formatLiveActivityLine,
  formatSessionTokens,
  formatWaitTickLine,
  isModelWaitActivity,
  livePreviewTargetsStream,
  type LiveProgress,
  type SessionTokenTotals,
} from "../lib/liveTokens";
import { appendModeFooterToAgentText } from "../components/TurnCompletionBlock";
import { parseContextMemory, type ContextMemory } from "../components/SessionContextMeter";

/** A site a web_search / web_fetch result came from (Ask mode web search). */
export type WebSource = { url: string; title: string };

/** One step of the agent's update_plan checklist (or a fix-plan issue). */
export type PlanStep = { text: string; done: boolean };
export type PlanState = { title: string; steps: PlanStep[] };

export type ChatItem =
  | { kind: "user"; text: string }
  | { kind: "agent"; text: string }
  | { kind: "status"; text: string }
  | { kind: "error"; text: string }
  | { kind: "tool"; name: string; detail: string }
  | {
      kind: "edit_diff";
      path: string;
      linesAdded: number;
      linesRemoved: number;
      diff: string;
      truncated?: boolean;
    }
  | { kind: "diff"; text: string }
  | { kind: "sources"; sources: WebSource[] }
  | { kind: "plan"; title: string; steps: PlanStep[] }
  | {
      kind: "turn_complete";
      modifiedPaths: string[];
      gates: { label: string; status: string }[];
      exploreReadTurn?: boolean;
      note?: string | null;
    };

export type SessionRow = {
  id: string;
  title: string;
  workspace: string;
  updated_at: string;
};

export type ConfirmRequest = {
  id: string;
  title: string;
  body: string;
  allow_always: boolean;
  escalates_to_full?: boolean;
  allow_always_label?: string;
};

export type ReadyState = {
  session_id: string;
  model_id: string;
  workspace: string;
  permission: string;
  lm_online: boolean;
  provider: ProviderInfo;
  resumed: boolean;
  priorLlmMessages: number;
};

function normWorkspacePath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

function parseGatesFromCompletionText(text: string): { label: string; status: string }[] {
  const gates: { label: string; status: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/·\s*([^:]+):\s*(\w+)/);
    if (m) gates.push({ label: m[1].trim(), status: m[2].trim() });
    const md = line.match(/^\s*-\s*.\s*\*\*([^*]+):\*\*\s*(\w+)/);
    if (md) gates.push({ label: md[1].trim(), status: md[2].trim() });
  }
  if (!gates.length) {
    return [
      "Syntax",
      "Delivery",
      "Read-before-edit",
      "Web smoke",
      "Runtime verify",
      "Verify hooks",
      "Project tests",
    ].map((label) => ({ label, status: "skipped" }));
  }
  return gates;
}

function parseTranscript(raw: unknown): ChatItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ChatItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const kind = String((row as { kind?: string }).kind || "");
    const text = String((row as { text?: string }).text || "");
    if (!text.trim()) continue;
    if (kind === "user") items.push({ kind: "user", text });
    else if (kind === "agent") items.push({ kind: "agent", text });
    else if (kind === "status") items.push({ kind: "status", text });
  }
  return items;
}

export type SessionState = {
  session_id: string;
  workspace: string;
  model_id: string;
  mode: string;
  permission: string;
  permission_after_ask: string;
  pending_images: string[];
  busy: boolean;
  incognito: boolean;
  queue_depth?: number;
};

export type ModelRow = { id: string; loaded: boolean; current: boolean };

export type SettingItem = {
  key: string;
  label: string;
  category: string;
  kind: "bool" | "int";
  hint: string;
  value: boolean | number;
  choices: number[];
  essential: boolean;
};

export type SettingsPayload = {
  categories: { id: string; intro: string; items: SettingItem[] }[];
  essential: SettingItem[];
  settings_file_hint: string;
};

export type ProviderInfo = { name: string; kind: string; local: boolean; label: string };

export type ProviderRow = {
  name: string;
  kind: string;
  where: string;
  model: string;
  local: boolean;
  label: string;
  active: boolean;
  consent: boolean;
  problem: string | null;
};

export type ProvidersState = {
  rows: ProviderRow[];
  canSwitch: boolean;
  note: string;
  consent: { name: string; text: string } | null;
  test: { name: string; lines: { ok: boolean; line: string }[] } | null;
  usage: { lines: string[]; costUsd: number; unpriced: boolean; budgetUsd: number | null } | null;
  message: string;
};

const EMPTY_PROVIDERS: ProvidersState = {
  rows: [],
  canSwitch: false,
  note: "",
  consent: null,
  test: null,
  usage: null,
  message: "",
};

export type InternetMode = "off" | "ask" | "on";

export type InternetLogRow = { time: string; kind: string; detail: string; outcome: string };

/** Internet switch (core security/internet.py): off = private, ask = approve each online action, on. */
export type InternetState = {
  available: boolean;
  mode: InternetMode;
  source: string;
  summary: string;
  log: InternetLogRow[];
  note: string;
};

const DEFAULT_INTERNET: InternetState = {
  available: false,
  mode: "ask",
  source: "",
  summary: "",
  log: [],
  note: "",
};

function parseInternet(msg: Record<string, unknown>, prev: InternetState, keepLog: boolean): InternetState {
  const mode = String(msg.mode || "ask");
  return {
    available: Boolean(msg.available),
    mode: (mode === "off" || mode === "on" ? mode : "ask") as InternetMode,
    source: String(msg.source || ""),
    summary: String(msg.summary || ""),
    log: keepLog ? prev.log : ((msg.log as InternetLogRow[]) || []),
    note: String(msg.note || ""),
  };
}

export type SetupModel = { key: string; label: string; size_gb: number; recommended: boolean };

export type SetupState = {
  running: boolean;
  done: boolean;
  error: string;
  log: string[];
  progress: { pct: number; doneMb: number; totalMb: number } | null;
  hardware: string;
  models: SetupModel[];
};

export function useBridge() {
  const wsRef = useRef<WebSocket | null>(null);
  const intentionalCloseRef = useRef(false);
  const streamBuf = useRef("");
  const initPendingRef = useRef<string | null>(null);
  const lastLiveActivityAt = useRef(0);
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState<ReadyState | null>(null);
  const [sessionState, setSessionState] = useState<SessionState | null>(null);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [liveStream, setLiveStream] = useState("");
  const [liveActivity, setLiveActivity] = useState<string | null>(null);
  /** Sites web search used so far this turn — shown beside the live "Thinking…" line. */
  const [liveSources, setLiveSources] = useState<WebSource[]>([]);
  /** Plan checklist updated this turn — pinned above the live line, saved to the chat at turn end. */
  const [livePlan, setLivePlan] = useState<PlanState | null>(null);
  const livePlanRef = useRef<PlanState | null>(null);
  const [sessionTokens, setSessionTokens] = useState<SessionTokenTotals | null>(null);
  const [contextMemory, setContextMemory] = useState<ContextMemory | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [mcp, setMcp] = useState<McpState | null>(null);
  const mcpPending = useRef(new Map<string, (r: McpResult) => void>());
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [queueDepth, setQueueDepth] = useState(0);
  const [modelEngaged, setModelEngaged] = useState(false);
  const modelEngagedRef = useRef(false);
  const readyRef = useRef<ReadyState | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [lmError, setLmError] = useState<string | null>(null);
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [providers, setProviders] = useState<ProvidersState>(EMPTY_PROVIDERS);
  const [internet, setInternet] = useState<InternetState>(DEFAULT_INTERNET);

  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  /** Self-heal if a stale onclose left connected=false while the socket is open. */
  useEffect(() => {
    const id = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        setConnected((c) => (c ? c : true));
        setBridgeError((e) => (e?.startsWith("Connecting") ? null : e));
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, []);

  const append = useCallback((item: ChatItem) => {
    setItems((prev) => [...prev, item]);
  }, []);

  const clearEphemeral = useCallback(() => {
    streamBuf.current = "";
    setLiveStream("");
    setLiveActivity(null);
    modelEngagedRef.current = false;
    setModelEngaged(false);
  }, []);

  const markModelEngaged = useCallback(() => {
    modelEngagedRef.current = true;
    setModelEngaged(true);
    setLiveActivity((a) => (a && isModelWaitActivity(a) ? null : a));
  }, []);

  const noteModelEngaged = useCallback(
    (hint: string) => {
      const h = hint.trim();
      if (!h || isModelWaitActivity(h)) return;
      if (/^Reading prompt/i.test(h)) return;
      markModelEngaged();
    },
    [markModelEngaged],
  );

  const updateLivePlan = useCallback((plan: PlanState | null) => {
    livePlanRef.current = plan;
    setLivePlan(plan);
  }, []);

  /** Turn ended: keep the final plan in the transcript (no active step marker). */
  const finalizePlan = useCallback(() => {
    const plan = livePlanRef.current;
    if (!plan) return;
    updateLivePlan(null);
    if (plan.steps.length) setItems((prev) => [...prev, { kind: "plan", ...plan }]);
  }, [updateLivePlan]);

  const normalizeAgent = (s: string) => s.trim().replace(/\r\n/g, "\n");

  const appendAgent = useCallback((text: string) => {
    const t = normalizeAgent(text);
    if (!t) return;
    setItems((prev) => {
      const last = prev[prev.length - 1];
      if (last?.kind === "agent" && normalizeAgent(last.text) === t) return prev;
      return [...prev, { kind: "agent", text }];
    });
  }, []);

  const handleMessage = useCallback(
    (msg: Record<string, unknown>) => {
      const type = msg.type as string;
      if (type === "ready") {
        const readyWs = normWorkspacePath(String(msg.workspace || ""));
        const pending = initPendingRef.current;
        if (pending && readyWs && readyWs !== pending) {
          return;
        }
        const transcript = parseTranscript(msg.transcript);
        const priorLlmMessages = Number(msg.prior_llm_messages) || 0;
        const resumed = Boolean(msg.resumed);
        setReady({
          session_id: String(msg.session_id),
          model_id: String(msg.model_id),
          workspace: String(msg.workspace),
          permission: String(msg.permission),
          lm_online: Boolean(msg.lm_online),
          provider: (msg.provider as ProviderInfo) || { name: "local", kind: "", local: true, label: "local" },
          resumed,
          priorLlmMessages,
        });
        setItems(transcript);
        initPendingRef.current = null;
        setBridgeError(null);
        setLmError(null);
        return;
      }
      if (type === "session_state") {
        const stateWs = normWorkspacePath(String(msg.workspace || ""));
        const pending = initPendingRef.current;
        if (pending && stateWs && stateWs !== pending) {
          return;
        }
        setSessionState({
          session_id: String(msg.session_id),
          workspace: String(msg.workspace),
          model_id: String(msg.model_id),
          mode: String(msg.mode),
          permission: String(msg.permission),
          permission_after_ask: String(msg.permission_after_ask),
          pending_images: (msg.pending_images as string[]) || [],
          busy: Boolean(msg.busy),
          incognito: Boolean(msg.incognito),
        });
        if (msg.token_llm_calls !== undefined || msg.token_prompt_in !== undefined) {
          setSessionTokens(
            formatSessionTokens({
              prompt_in: Number(msg.token_prompt_in) || 0,
              completion_out: Number(msg.token_completion_out) || 0,
              llm_calls: Number(msg.token_llm_calls) || 0,
              uses_estimates: Boolean(msg.token_uses_estimates),
            }),
          );
        }
        const ctx = parseContextMemory(msg);
        if (ctx) setContextMemory(ctx);
        setBusy(Boolean(msg.busy));
        setQueueDepth(Number(msg.queue_depth) || 0);
        if (msg.internet && typeof msg.internet === "object") {
          // session_state carries no log: keep the one loaded by Settings -> Internet.
          setInternet((prev) => parseInternet(msg.internet as Record<string, unknown>, prev, true));
        }
        setReady((r) =>
          r
            ? {
                ...r,
                model_id: String(msg.model_id),
                workspace: String(msg.workspace),
                permission: String(msg.permission),
                session_id: String(msg.session_id),
                provider: (msg.provider as ProviderInfo) || r.provider,
              }
            : r,
        );
        return;
      }
      if (type === "sessions") {
        setSessions((msg.rows as SessionRow[]) || []);
        return;
      }
      if (type === "models") {
        if (msg.error) {
          setLmError(String(msg.error));
        } else {
          setLmError(null);
        }
        setModels((msg.models as ModelRow[]) || []);
        return;
      }
      if (type === "settings") {
        setSettings({
          categories: (msg.categories as SettingsPayload["categories"]) || [],
          essential: (msg.essential as SettingItem[]) || [],
          settings_file_hint: String(msg.settings_file_hint || ""),
        });
        return;
      }
      if (type === "mcp_state") {
        setMcp(msg as unknown as McpState);
        return;
      }
      if (type === "setup_log") {
        const line = String(msg.line ?? "");
        setSetup((prev) => (prev ? { ...prev, log: [...prev.log.slice(-300), line] } : prev));
        return;
      }
      if (type === "setup_progress") {
        setSetup((prev) =>
          prev
            ? {
                ...prev,
                progress: {
                  pct: Number(msg.pct) || 0,
                  doneMb: Number(msg.done_mb) || 0,
                  totalMb: Number(msg.total_mb) || 0,
                },
              }
            : prev,
        );
        return;
      }
      if (type === "setup_done") {
        setSetup((prev) =>
          prev
            ? {
                ...prev,
                running: false,
                done: Boolean(msg.ok),
                progress: null,
                error: msg.ok ? "" : String(msg.error || "Setup failed"),
              }
            : prev,
        );
        if (msg.ok) setLmError(null);
        return;
      }
      if (type === "providers") {
        setProviders((p) => ({
          ...p,
          rows: (msg.rows as ProviderRow[]) || [],
          canSwitch: Boolean(msg.can_switch),
          note: String(msg.note || ""),
        }));
        return;
      }
      if (type === "internet") {
        setInternet((prev) => parseInternet(msg, prev, false));
        return;
      }
      if (type === "provider_consent") {
        setProviders((p) => ({ ...p, consent: { name: String(msg.name), text: String(msg.text) } }));
        return;
      }
      if (type === "provider_test") {
        setProviders((p) => ({
          ...p,
          test: { name: String(msg.name), lines: (msg.lines as { ok: boolean; line: string }[]) || [] },
        }));
        return;
      }
      if (type === "provider_changed") {
        const provider = msg.provider as ProviderInfo;
        setReady((r) => (r ? { ...r, provider, model_id: String(msg.model_id || r.model_id) } : r));
        setProviders((p) => ({ ...p, consent: null, message: String(msg.message || "") }));
        return;
      }
      if (type === "usage") {
        setProviders((p) => ({
          ...p,
          usage: {
            lines: (msg.lines as string[]) || [],
            costUsd: Number(msg.cost_usd) || 0,
            unpriced: Boolean(msg.unpriced),
            budgetUsd: msg.budget_usd == null ? null : Number(msg.budget_usd),
          },
        }));
        return;
      }
      if (type === "mcp_result") {
        mcpPending.current.get(String(msg.request_id))?.(msg as unknown as McpResult);
        return;
      }
      if (type === "hello") {
        if (msg.needs_setup) {
          setSetup((prev) => ({
            running: false,
            log: prev?.log || [],
            progress: null,
            done: false,
            error: String(msg.setup_error || ""),
            hardware: String(msg.setup_hardware || ""),
            models: (msg.setup_models as SetupModel[]) || [],
          }));
        } else {
          setSetup((prev) => (prev?.running ? prev : null));
        }
        const proto = String(msg.protocol_version || "");
        const bridgeVer = String(msg.bridge_version || "");
        if (proto && proto !== "1") {
          setBridgeError(`Bridge protocol mismatch (${proto}). Restart mAgent Desktop.`);
        } else if (bridgeVer) {
          setBridgeError(null);
        }
        return;
      }
      if (type === "confirm_request") {
        setConfirm({
          id: String(msg.id),
          title: String(msg.title),
          body: String(msg.body),
          allow_always: Boolean(msg.allow_always),
          escalates_to_full: Boolean(msg.escalates_to_full),
          allow_always_label: msg.allow_always_label ? String(msg.allow_always_label) : undefined,
        });
        return;
      }
      if (type === "busy_prompt") {
        append({
          kind: "status",
          text: "Agent busy — choose queue, interrupt, or wait in the dialog.",
        });
        return;
      }
      if (type === "error") {
        const text = String(msg.message);
        if (text.includes("Send init first")) {
          const r = readyRef.current;
          const ws = wsRef.current;
          if (r?.workspace && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "init",
                workspace: r.workspace,
                resume: r.session_id || undefined,
                no_analyze: true,
              }),
            );
            return;
          }
        }
        initPendingRef.current = null;
        if (isLmConnectionError(text)) {
          setLmError(text);
        } else {
          setBridgeError(text);
        }
        setBusy(false);
        clearEphemeral();
        finalizePlan();
        append({ kind: "error", text });
        return;
      }
      if (type === "turn_done") {
        clearEphemeral();
        finalizePlan();
        setLiveSources([]);
        setBusy(false);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "list_sessions" }));
        }
        return;
      }
      if (type === "event") {
        const ev = String(msg.event);
        if (ev === "user_message") {
          append({ kind: "user", text: String(msg.text) });
        } else if (ev === "assistant_message") {
          markModelEngaged();
          clearEphemeral();
          appendAgent(String(msg.text));
        } else if (ev === "stream_token") {
          markModelEngaged();
          streamBuf.current += String(msg.token);
          setLiveStream(streamBuf.current);
        } else if (ev === "llm_preview") {
          const hint = String(msg.hint || "");
          const progress = (msg.progress as LiveProgress | undefined) ?? undefined;
          if (!hint) return;
          if (!livePreviewTargetsStream(hint)) {
            const line = formatLiveActivityLine(hint, progress);
            const now = Date.now();
            const prep = hint.startsWith("Preparing tool");
            if (!prep || now - lastLiveActivityAt.current >= 280) {
              lastLiveActivityAt.current = now;
              setLiveActivity(line);
            }
            noteModelEngaged(hint);
          } else {
            const suffix = progress?.status_suffix?.trim();
            setLiveActivity(suffix || null);
            streamBuf.current = hint;
            setLiveStream(hint);
            noteModelEngaged(hint);
          }
        } else if (ev === "llm_wait") {
          const phase = String(msg.phase || "");
          if (phase === "start") {
            const ctx = Number(msg.context_tokens_est) || 0;
            const step = Number(msg.step) || 0;
            const ctxSnap = parseContextMemory(msg);
            if (ctxSnap) setContextMemory(ctxSnap);
            setLiveActivity((a) => {
              if (modelEngagedRef.current) return a;
              return formatWaitTickLine(step, 0, ctx);
            });
          } else if (phase === "tick") {
            const elapsed = Number(msg.elapsed_sec) || 0;
            const step = Number(msg.step) || 0;
            setLiveActivity((a) => {
              if (modelEngagedRef.current) return a;
              return formatWaitTickLine(step, elapsed);
            });
          }
        } else if (ev === "session_tokens") {
          setSessionTokens(
            formatSessionTokens({
              prompt_in: Number(msg.prompt_in) || 0,
              completion_out: Number(msg.completion_out) || 0,
              llm_calls: Number(msg.llm_calls) || 0,
              uses_estimates: Boolean(msg.uses_estimates),
            }),
          );
          const ctxFromTokens = parseContextMemory(msg);
          if (ctxFromTokens) setContextMemory(ctxFromTokens);
        } else if (ev === "turn_activity") {
          if (msg.phase === "begin") {
            setBusy(true);
            setLiveSources([]);
            updateLivePlan(null);
          } else if (msg.phase === "end") {
            clearEphemeral();
            setModelEngaged(false);
            modelEngagedRef.current = false;
          }
        } else if (ev === "cancelled") {
          clearEphemeral();
          finalizePlan();
          setLiveSources([]);
          setModelEngaged(false);
          modelEngagedRef.current = false;
          setBusy(false);
        } else if (ev === "end_stream") {
          clearEphemeral();
        } else if (ev === "status" || ev === "activity_note") {
          markModelEngaged();
          append({ kind: "status", text: String(msg.message) });
        } else if (ev === "error") {
          append({ kind: "error", text: String(msg.message) });
        } else if (ev === "tool_call") {
          markModelEngaged();
          append({
            kind: "tool",
            name: String(msg.name),
            detail: String(msg.args || ""),
          });
        } else if (ev === "tool_result") {
          const res =
            (msg.result as { success?: boolean; error?: string; sources?: WebSource[] }) || {};
          const found = (res.sources || []).filter((s) => /^https?:\/\//.test(s.url));
          if (found.length) {
            append({ kind: "sources", sources: found });
            setLiveSources((prev) => {
              const seen = new Set(prev.map((s) => s.url));
              return [...prev, ...found.filter((s) => !seen.has(s.url))];
            });
          }
          const ok = Boolean(res.success);
          const err = String(res.error || "");
          append({
            kind: "status",
            text: ok
              ? `Tool ${String(msg.name)} finished OK.`
              : `Tool ${String(msg.name)} failed${err ? `: ${err.slice(0, 200)}` : "."}`,
          });
        } else if (ev === "gate" || ev === "read_before_edit") {
          const lines = (msg.lines as string[]) || [];
          if (lines.length) {
            append({ kind: "status", text: lines.slice(0, 6).join("\n") });
          }
        } else if (ev === "help") {
          append({ kind: "status", text: String(msg.message || "Type /help in the composer.") });
        } else if (ev === "memory") {
          append({
            kind: "status",
            text: `Memory — ${String(msg.title || "")}\n${String(msg.body || "").slice(0, 1200)}`,
          });
        } else if (ev === "plan") {
          const raw = Array.isArray(msg.steps) ? (msg.steps as Record<string, unknown>[]) : [];
          updateLivePlan({
            title: String(msg.title || "Plan"),
            steps: raw
              .map((s) => ({ text: String(s?.text || "").trim(), done: Boolean(s?.done) }))
              .filter((s) => s.text),
          });
        } else if (ev === "timeline" || ev === "fix_plan") {
          const label = String(msg.label || msg.state || "").slice(0, 400);
          if (label) append({ kind: "status", text: label });
        } else if (ev === "edit_diff") {
          markModelEngaged();
          const info = (msg.info as Record<string, unknown>) || {};
          append({
            kind: "edit_diff",
            path: String(info.path || "?"),
            linesAdded: Number(info.lines_added) || 0,
            linesRemoved: Number(info.lines_removed) || 0,
            diff: String(info.diff || ""),
            truncated: Boolean(info.truncated),
          });
        } else if (ev === "diff") {
          markModelEngaged();
          append({ kind: "diff", text: String(msg.text || "") });
        } else if (ev === "turn_completion") {
          markModelEngaged();
          clearEphemeral();
          const modeFooter = String(msg.mode_footer || "").trim();
          if (modeFooter) {
            setItems((prev) => {
              let next = prev;
              for (let i = prev.length - 1; i >= 0; i--) {
                const item = prev[i];
                if (item.kind !== "agent") continue;
                const patched = appendModeFooterToAgentText(item.text, modeFooter);
                if (patched === item.text) return prev;
                next = [...prev];
                next[i] = { kind: "agent", text: patched };
                break;
              }
              return next;
            });
          }
          const gatesRaw = msg.gates as unknown;
          const gates =
            Array.isArray(gatesRaw) && gatesRaw.length
              ? gatesRaw.map((g) => {
                  const row = g as Record<string, unknown>;
                  return {
                    label: String(row.label || ""),
                    status: String(row.status || "skipped"),
                  };
                })
              : parseGatesFromCompletionText(String(msg.text || ""));
          const pathsRaw = msg.modified_paths as unknown;
          const modifiedPaths = Array.isArray(pathsRaw)
            ? pathsRaw.map((p) => String(p))
            : [];
          append({
            kind: "turn_complete",
            modifiedPaths,
            gates,
            exploreReadTurn: Boolean(msg.explore_read_turn),
            note: msg.path_crosscheck ? String(msg.path_crosscheck) : null,
          });
        } else if (ev === "prompt_queued") {
          const depth = Number(msg.depth) || 0;
          setQueueDepth(depth);
          append({
            kind: "status",
            text: depth === 1 ? "Prompt queued — runs when the current task finishes." : `${depth} prompts queued.`,
          });
        } else if (ev === "session_reset") {
          streamBuf.current = "";
          setLiveStream("");
          setLiveActivity(null);
          setItems([]);
          updateLivePlan(null);
          setReady((r) => (r ? { ...r, resumed: false, priorLlmMessages: 0 } : r));
        }
      }
    },
    [
      append,
      appendAgent,
      clearEphemeral,
      finalizePlan,
      markModelEngaged,
      noteModelEngaged,
      updateLivePlan,
    ],
  );

  const openSocket = useCallback(async (): Promise<boolean> => {
    const prev = wsRef.current;

    const bridgeUp = await window.magentDesktop.ensureBridge();
    if (!bridgeUp) {
      return false;
    }

    const url = await window.magentDesktop.getBridgeUrl();
    return new Promise((resolve) => {
      const ws = new WebSocket(url);
      // Point at the new socket before closing the previous one so a late onclose
      // from the old socket cannot flip connected→false while this socket is live.
      wsRef.current = ws;
      if (prev && prev !== ws && prev.readyState !== WebSocket.CLOSED) {
        intentionalCloseRef.current = true;
        prev.close();
        intentionalCloseRef.current = false;
      }

      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      const isLiveSocket = () => wsRef.current === ws;

      const connectTimer = window.setTimeout(() => done(false), 20000);

      ws.onopen = () => {
        window.clearTimeout(connectTimer);
        if (!isLiveSocket()) return;
        setConnected(true);
        setBridgeError(null);
        // Internet switch state for the header and first-run setup (no session needed).
        ws.send(JSON.stringify({ type: "get_internet" }));
        const r = readyRef.current;
        if (r?.workspace) {
          ws.send(
            JSON.stringify({
              type: "init",
              workspace: r.workspace,
              resume: r.session_id || undefined,
              no_analyze: true,
            }),
          );
        } else if (r) {
          ws.send(JSON.stringify({ type: "sync" }));
        }
        done(true);
      };
      ws.onclose = (ev) => {
        window.clearTimeout(connectTimer);
        if (!isLiveSocket()) return;
        if (!intentionalCloseRef.current) {
          setConnected(false);
          setBusy(false);
          if (ev.code === 4401 || ev.code === 4403) {
            void window.magentDesktop.ensureBridge();
          }
        }
        done(false);
      };
      ws.onerror = () => {
        window.clearTimeout(connectTimer);
        if (!isLiveSocket()) return;
        done(false);
      };
      ws.onmessage = (ev) => {
        if (!isLiveSocket()) return;
        try {
          handleMessage(JSON.parse(ev.data));
        } catch {
          /* ignore */
        }
      };
    });
  }, [handleMessage]);

  useEffect(() => {
    let cancelled = false;
    let attempt = 0;

    const waitForSocketClose = (ws: WebSocket) =>
      new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        const onClose = () => {
          ws.removeEventListener("close", onClose);
          resolve();
        };
        ws.addEventListener("close", onClose);
      });

    (async () => {
      while (!cancelled) {
        attempt += 1;
        if (attempt > 2) {
          setBridgeError("Connecting to local bridge…");
        }
        const ok = await openSocket();
        if (cancelled) return;
        if (ok) {
          setBridgeError(null);
          const ws = wsRef.current;
          if (ws) await waitForSocketClose(ws);
          if (cancelled) return;
          setBridgeError("Reconnecting to local bridge…");
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        if (attempt >= 20 && !cancelled) {
          setBridgeError(
            "Bridge connection failed — run powershell -ExecutionPolicy Bypass -File scripts\\Repair-Desktop.ps1 in the magent-desktop folder, then restart the app.",
          );
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    })();

    return () => {
      cancelled = true;
      intentionalCloseRef.current = true;
      wsRef.current?.close();
    };
  }, [openSocket]);

  const send = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const initWorkspace = useCallback(
    (
      workspace: string,
      resume?: string,
      incognito = false,
      opts?: { model?: string; mode?: string; permission?: string },
    ) => {
      const norm = normWorkspacePath(workspace);
      initPendingRef.current = norm;
      setItems([]);
      updateLivePlan(null);
      setLiveStream("");
      setLiveActivity(null);
      streamBuf.current = "";
      setReady(null);
      setSessionState(null);
      setContextMemory(null);
      send({
        type: "init",
        workspace,
        resume,
        no_analyze: true,
        incognito,
        model: opts?.model || undefined,
        mode: opts?.mode,
        permission: opts?.permission,
      });
    },
    [send, updateLivePlan],
  );

  const chat = useCallback(
    (
      text: string,
      opts?: { interrupt?: boolean; queue?: boolean },
    ) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (!opts?.interrupt && !opts?.queue) {
        setBusy(true);
        modelEngagedRef.current = false;
        setModelEngaged(false);
      }
      const slash = trimmed.startsWith("/");
      send({
        type: slash ? "slash" : "chat",
        text: trimmed,
        interrupt: opts?.interrupt || undefined,
        queue: opts?.queue || undefined,
      });
    },
    [send],
  );

  const modelLoadBarActive =
    (!connected && Boolean(bridgeError?.startsWith("Connecting"))) ||
    (busy &&
      !modelEngaged &&
      !liveStream.trim() &&
      isModelWaitActivity(liveActivity));

  const cancel = useCallback(() => send({ type: "cancel" }), [send]);

  const respondConfirm = useCallback(
    (ok: boolean, allowAlways = false) => {
      if (!confirm) return;
      send({
        type: "confirm_response",
        id: confirm.id,
        ok,
        allow_always: allowAlways,
        escalates_to_full: confirm.escalates_to_full && allowAlways,
      });
      setConfirm(null);
    },
    [confirm, send],
  );

  const refreshSessions = useCallback(() => send({ type: "list_sessions" }), [send]);
  const loadSettings = useCallback(() => send({ type: "get_settings" }), [send]);
  const setSetting = useCallback(
    (key: string, value: boolean | number) => send({ type: "set_setting", key, value }),
    [send],
  );
  const resetSettings = useCallback(() => send({ type: "reset_settings" }), [send]);
  const mcpRequest = useCallback<McpRequest>(
    (action, payload) =>
      new Promise((resolve) => {
        const request_id = crypto.randomUUID();
        const finish = (r: McpResult) => {
          window.clearTimeout(timer);
          mcpPending.current.delete(request_id);
          resolve(r);
        };
        const timer = window.setTimeout(
          () => finish({ ok: false, error: "No answer from the mAgent bridge" }),
          30_000,
        );
        mcpPending.current.set(request_id, finish);
        send({ ...payload, type: "mcp", action, request_id });
      }),
    [send],
  );
  const runSetup = useCallback(
    (model: string) => {
      setSetup((prev) =>
        prev ? { ...prev, running: true, done: false, error: "", log: [], progress: null } : prev,
      );
      send({ type: "run_setup", model });
    },
    [send],
  );
  const dismissSetup = useCallback(() => setSetup(null), []);
  const loadProviders = useCallback(() => {
    send({ type: "list_providers" });
    send({ type: "get_usage" });
  }, [send]);
  const switchProvider = useCallback(
    (name: string, consent = false) => {
      setProviders((p) => ({ ...p, message: "", test: null }));
      send({ type: "use_provider", name, consent });
    },
    [send],
  );
  const declineProviderConsent = useCallback(() => setProviders((p) => ({ ...p, consent: null })), []);
  const testProvider = useCallback((name: string) => send({ type: "test_provider", name }), [send]);
  const loadInternet = useCallback(() => send({ type: "get_internet", log: true }), [send]);
  const setInternetMode = useCallback(
    (mode: InternetMode) => {
      setInternet((prev) => ({ ...prev, mode })); // show at once; the bridge answers with the saved state
      send({ type: "set_internet", mode });
    },
    [send],
  );
  const clearInternetLog = useCallback(() => send({ type: "clear_internet_log" }), [send]);
  const refreshModels = useCallback(() => send({ type: "list_models" }), [send]);
  const setModel = useCallback(
    (model_id: string) => send({ type: "set_model", model_id }),
    [send],
  );
  const setMode = useCallback((mode: string) => send({ type: "set_mode", mode }), [send]);
  const setPermission = useCallback(
    (permission: string) => send({ type: "set_permission", permission }),
    [send],
  );
  const newSession = useCallback(() => {
    setItems([]);
    updateLivePlan(null);
    setLiveActivity(null);
    setSessionTokens(null);
    setContextMemory(null);
    send({ type: "new_session" });
  }, [send, updateLivePlan]);
  const attachImage = useCallback(
    (path: string) => send({ type: "attach_image", path }),
    [send],
  );
  const clearAttachments = useCallback(() => send({ type: "clear_attachments" }), [send]);
  const deleteSession = useCallback((session_id: string) => send({ type: "delete_session", session_id }), [send]);
  const deleteAllSessions = useCallback(
    (workspace?: string) =>
      send({
        type: "delete_all_sessions",
        workspace: workspace?.trim() || undefined,
      }),
    [send],
  );

  return {
    connected,
    ready,
    sessionState,
    items,
    liveStream,
    liveActivity,
    liveSources,
    livePlan,
    sessionTokens,
    contextMemory,
    sessions,
    models,
    settings,
    confirm,
    busy,
    queueDepth,
    modelLoadBarActive,
    bridgeError,
    lmError,
    setup,
    runSetup,
    dismissSetup,
    providers,
    loadProviders,
    switchProvider,
    declineProviderConsent,
    testProvider,
    internet,
    loadInternet,
    setInternetMode,
    clearInternetLog,
    initWorkspace,
    chat,
    cancel,
    respondConfirm,
    refreshSessions,
    loadSettings,
    setSetting,
    resetSettings,
    mcp,
    mcpRequest,
    refreshModels,
    setModel,
    setMode,
    setPermission,
    newSession,
    attachImage,
    clearAttachments,
    deleteSession,
    deleteAllSessions,
  };
}