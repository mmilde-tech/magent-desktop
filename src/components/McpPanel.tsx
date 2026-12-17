import { useEffect, useState, type ReactNode } from "react";
import { cn } from "../lib/utils";
import {
  EMPTY_MCP_FORM,
  formToSpec,
  parsePastedServers,
  specToForm,
  type McpForm,
  type McpRequest,
  type McpServer,
  type McpSpec,
  type McpState,
  type McpStatus,
} from "../lib/mcp";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { Switch } from "./ui/switch";

type Props = {
  state: McpState | null;
  request: McpRequest;
  onSetEnabled: (on: boolean) => void;
};

type Editing = { replace?: string; form: McpForm; base: McpSpec };

const STATUS: Record<McpStatus, { text: string; dot: string }> = {
  connected: { text: "Connected", dot: "bg-emerald-500" },
  connecting: { text: "Connecting…", dot: "bg-amber-400 animate-pulse" },
  idle: { text: "Not started", dot: "bg-muted-foreground/50" },
  disabled: { text: "Off", dot: "bg-muted-foreground/50" },
  needs_approval: { text: "Needs your approval", dot: "bg-amber-400" },
  needs_auth: { text: "Sign-in required", dot: "bg-amber-400" },
  authorizing: { text: "Waiting for browser sign-in…", dot: "bg-amber-400 animate-pulse" },
  error: { text: "Error", dot: "bg-red-500" },
};

const FIELD =
  "w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function McpPanel({ state, request, onSetEnabled }: Props) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void request("refresh");
  }, [request]);

  const run = async (action: string, payload?: Record<string, unknown>) => {
    const res = await request(action, payload);
    setError(res.ok ? null : res.error || "Something went wrong");
    return res;
  };

  const edit = async (server: McpServer) => {
    const { definition: d } = await run("definition", { name: server.name });
    if (d) setEditing({ replace: server.name, form: specToForm(d.label, d.scope, d.spec), base: d.spec });
  };

  if (!state) return <p className="text-sm text-muted-foreground">Open a project to manage MCP servers.</p>;
  if (!state.supported) {
    return (
      <p className="text-sm text-muted-foreground">
        Your magent folder is too old for MCP. Run <code>git pull</code> there and restart the app.
      </p>
    );
  }
  if (editing) {
    return <ServerForm initial={editing} request={request} onClose={() => setEditing(null)} />;
  }

  const servers = state.servers ?? [];
  const overLimit = (state.tools_enabled ?? 0) > (state.tools_offered ?? 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Switch label="MCP servers" checked={Boolean(state.enabled)} onChange={onSetEnabled} />
          <p className="text-xs text-muted-foreground">Connect apps and services the agent can use as tools.</p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setError(null);
            setEditing({ form: EMPTY_MCP_FORM, base: {} });
          }}
        >
          Add server
        </Button>
      </div>
      {[error, ...(state.problems ?? [])].map((text) =>
        text ? (
          <p key={text} role="alert" className="break-words text-xs text-red-400">
            {text}
          </p>
        ) : null,
      )}
      {overLimit ? (
        <p className="text-xs text-amber-400">
          {state.tools_enabled} tools are on, but the model gets only the first {state.max_tools}. Switch off tools you
          do not need.
        </p>
      ) : null}
      <ScrollArea className="h-[min(48vh,380px)] pr-3">
        {servers.length ? (
          <ul className={cn("space-y-3", !state.enabled && "opacity-50")}>
            {servers.map((s) => (
              <ServerCard key={s.name} server={s} active={Boolean(state.enabled)} run={run} onEdit={() => void edit(s)} />
            ))}
          </ul>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No servers yet. Add one, or paste a config you already use in Cursor or Claude Code.
          </p>
        )}
      </ScrollArea>
    </div>
  );
}

function ServerCard({
  server: s,
  active,
  run,
  onEdit,
}: {
  server: McpServer;
  active: boolean;
  run: McpRequest;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const status = STATUS[s.status];
  const name = s.name;
  const on = s.tools.filter((t) => t.enabled).length;
  return (
    <li className="rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", status.dot)} aria-hidden />
            <span className="text-sm font-medium">{s.label}</span>
            <Badge variant="outline" className="text-[10px]">
              {s.scope === "project" ? "This project" : "All projects"}
            </Badge>
            <span className="text-xs text-muted-foreground">{status.text}</span>
          </div>
          <p
            className={cn(
              "mt-1 font-mono text-[11px] text-muted-foreground",
              s.status === "needs_approval" ? "break-all" : "truncate",
            )}
            title={s.target}
          >
            {s.target}
          </p>
        </div>
        <Switch
          label={`Use ${s.label}`}
          checked={s.enabled}
          disabled={!active}
          onChange={(v) => void run("enable", { name, on: v })}
        />
      </div>

      {s.status === "needs_approval" ? (
        <p className="mt-2 text-xs text-amber-400">
          Defined in {s.source}. It {s.transport === "stdio" ? "runs the program above on your computer" : "connects to the address above"}
          {" "}— switch it on only if you trust this project.
        </p>
      ) : null}
      {s.error && (s.status === "error" || s.status === "needs_auth") ? (
        <p className="mt-2 break-words text-xs text-red-400">{s.error}</p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1">
        {s.tools.length ? (
          <SmallButton expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide tools" : `Tools (${on}/${s.tools.length})`}
          </SmallButton>
        ) : null}
        {active && s.status === "needs_auth" ? (
          <Button size="sm" onClick={() => void run("login", { name })}>
            Sign in
          </Button>
        ) : null}
        {s.status === "authorizing" ? (
          <>
            {s.auth_url ? (
              <SmallButton onClick={() => void window.magentDesktop.openExternal(s.auth_url)}>Open sign-in page</SmallButton>
            ) : null}
            <SmallButton onClick={() => void run("cancel_login", { name })}>Cancel</SmallButton>
          </>
        ) : null}
        {active && (s.status === "connected" || s.status === "error") ? (
          <SmallButton onClick={() => void run("reconnect", { name })}>Reconnect</SmallButton>
        ) : null}
        {s.signed_in ? <SmallButton onClick={() => void run("logout", { name })}>Sign out</SmallButton> : null}
        {s.editable ? (
          <>
            <SmallButton onClick={onEdit}>Edit</SmallButton>
            {confirmRemove ? (
              <>
                <Button size="sm" variant="destructive" onClick={() => void run("remove", { name })}>
                  Remove {s.label}
                </Button>
                <SmallButton onClick={() => setConfirmRemove(false)}>Keep</SmallButton>
              </>
            ) : (
              <SmallButton onClick={() => setConfirmRemove(true)}>Remove</SmallButton>
            )}
          </>
        ) : null}
      </div>

      {open ? (
        <ul className="mt-2 divide-y divide-border/60 border-t border-border/60">
          {s.tools.map((t) => (
            <li key={t.name} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0 flex-1">
                <span className="font-mono text-xs">{t.name}</span>
                {t.enabled && !t.offered && active ? (
                  <span className="ml-2 text-[10px] text-amber-400">over the limit</span>
                ) : null}
                <p className="line-clamp-2 text-[11px] text-muted-foreground">{t.description}</p>
              </div>
              {s.editable ? (
                <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={t.enabled}
                      onChange={(e) => void run("tool", { name, tool: t.name, flag: "enabled", on: e.target.checked })}
                    />
                    On
                  </label>
                  <label className="flex items-center gap-1" title="Run this tool without asking each time">
                    <input
                      type="checkbox"
                      checked={t.auto_approve}
                      onChange={(e) =>
                        void run("tool", { name, tool: t.name, flag: "auto_approve", on: e.target.checked })
                      }
                    />
                    Don’t ask
                  </label>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function SmallButton({
  children,
  onClick,
  expanded,
}: {
  children: ReactNode;
  onClick: () => void;
  expanded?: boolean;
}) {
  return (
    <Button size="sm" variant="ghost" className="px-2" aria-expanded={expanded} onClick={onClick}>
      {children}
    </Button>
  );
}

function ServerForm({
  initial,
  request,
  onClose,
}: {
  initial: Editing;
  request: McpRequest;
  onClose: () => void;
}) {
  const [form, setForm] = useState(initial.form);
  const [json, setJson] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<McpForm>) => setForm((f) => ({ ...f, ...patch }));
  const adding = !initial.replace;

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      const list: [string, McpSpec][] =
        json !== null ? parsePastedServers(json, form.name) : [[form.name, formToSpec(form, initial.base)]];
      for (const [name, spec] of list) {
        const res = await request("save", { name, spec, scope: form.scope, replace: initial.replace });
        if (!res.ok) throw new Error(res.error || "Could not save");
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{adding ? "Add MCP server" : `Edit ${initial.form.name}`}</h3>
        {adding ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => setJson(json === null ? "" : null)}>
            {json === null ? "Paste JSON instead" : "Use the form"}
          </Button>
        ) : null}
      </div>
      <ScrollArea className="h-[min(44vh,350px)] pr-3">
        <div className="space-y-3 p-0.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label={json === null ? "Name" : "Name (if the JSON has none)"}>
              <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="linear" autoFocus />
            </Field>
            <Field label="Available in">
              <Select
                value={form.scope}
                onChange={(v) => set({ scope: v as McpForm["scope"] })}
                options={{ user: "All projects", project: "This project only" }}
              />
            </Field>
          </div>
          {json !== null ? (
            <Field label="Configuration (Cursor / Claude Code format)">
              <textarea
                className={cn(FIELD, "h-44")}
                value={json}
                onChange={(e) => setJson(e.target.value)}
                placeholder={'{\n  "mcpServers": {\n    "name": { "url": "https://…/mcp" }\n  }\n}'}
              />
            </Field>
          ) : (
            <>
              <Field label="Type">
                <Select
                  value={form.kind}
                  onChange={(v) => set({ kind: v as McpForm["kind"] })}
                  options={{ remote: "Remote — web address", local: "Local — program on this computer" }}
                />
              </Field>
              {form.kind === "remote" ? (
                <>
                  <Field label="URL">
                    <Input
                      value={form.url}
                      onChange={(e) => set({ url: e.target.value })}
                      placeholder="https://example.com/mcp"
                    />
                  </Field>
                  <Field label="Headers (optional, one per line)" hint="Not needed for servers with browser sign-in.">
                    <textarea
                      className={cn(FIELD, "h-16")}
                      value={form.headers}
                      onChange={(e) => set({ headers: e.target.value })}
                      placeholder="Authorization: Bearer ${MY_TOKEN}"
                    />
                  </Field>
                </>
              ) : (
                <>
                  <Field label="Command">
                    <Input
                      value={form.command}
                      onChange={(e) => set({ command: e.target.value })}
                      placeholder="npx"
                    />
                  </Field>
                  <Field label="Arguments (one per line)">
                    <textarea
                      className={cn(FIELD, "h-20")}
                      value={form.args}
                      onChange={(e) => set({ args: e.target.value })}
                      placeholder={"-y\n@modelcontextprotocol/server-memory"}
                    />
                  </Field>
                  <Field
                    label="Environment (optional, one per line)"
                    hint="Use ${VAR} to read a value from your system environment."
                  >
                    <textarea
                      className={cn(FIELD, "h-16")}
                      value={form.env}
                      onChange={(e) => set({ env: e.target.value })}
                      placeholder="API_KEY=${MY_API_KEY}"
                    />
                  </Field>
                </>
              )}
            </>
          )}
        </div>
      </ScrollArea>
      {error ? (
        <p role="alert" className="break-words text-xs text-red-400">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pb-3">
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : adding ? "Add and connect" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function Select({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Record<string, string>;
}) {
  return (
    <select
      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {Object.entries(options).map(([k, label]) => (
        <option key={k} value={k}>
          {label}
        </option>
      ))}
    </select>
  );
}
