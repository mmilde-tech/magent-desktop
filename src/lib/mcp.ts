export type McpTool = {
  name: string;
  description: string;
  read_only: boolean;
  enabled: boolean;
  auto_approve: boolean;
  offered: boolean;
};

export type McpStatus =
  | "disabled"
  | "needs_approval"
  | "idle"
  | "connecting"
  | "connected"
  | "needs_auth"
  | "authorizing"
  | "error";

export type McpServer = {
  name: string;
  label: string;
  transport: string;
  target: string;
  scope: "user" | "project";
  source: string;
  editable: boolean;
  enabled: boolean;
  status: McpStatus;
  error: string;
  auth_url: string;
  signed_in: boolean;
  tools: McpTool[];
};

export type McpState = {
  supported: boolean;
  enabled?: boolean;
  workspace?: string;
  servers?: McpServer[];
  problems?: string[];
  tools_offered?: number;
  tools_enabled?: number;
  max_tools?: number;
};

export type McpSpec = Record<string, unknown>;

export type McpResult = {
  ok: boolean;
  error?: string;
  definition?: { label: string; scope: "user" | "project"; spec: McpSpec };
};

export type McpRequest = (action: string, payload?: Record<string, unknown>) => Promise<McpResult>;

export type McpForm = {
  name: string;
  scope: "user" | "project";
  kind: "remote" | "local";
  url: string;
  headers: string;
  command: string;
  args: string;
  env: string;
};

export const EMPTY_MCP_FORM: McpForm = {
  name: "",
  scope: "user",
  kind: "remote",
  url: "",
  headers: "",
  command: "",
  args: "",
  env: "",
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pairsToText(raw: unknown, sep: string): string {
  return isRecord(raw)
    ? Object.entries(raw)
        .map(([k, v]) => `${k}${sep}${String(v)}`)
        .join("\n")
    : "";
}

function textToPairs(text: string, sep: string, what: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const at = line.indexOf(sep);
    if (at < 1) throw new Error(`${what}: each line must look like KEY${sep}value`);
    out[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return out;
}

export function specToForm(name: string, scope: "user" | "project", spec: McpSpec): McpForm {
  const words = Array.isArray(spec.command) ? spec.command.map(String) : [String(spec.command ?? "")];
  const args = Array.isArray(spec.args) ? spec.args.map(String) : [];
  return {
    name,
    scope,
    kind: spec.url ? "remote" : "local",
    url: String(spec.url ?? ""),
    headers: pairsToText(spec.headers, ": "),
    command: words[0] ?? "",
    args: [...words.slice(1), ...args].join("\n"),
    env: pairsToText(spec.env ?? spec.environment, "="),
  };
}

/** Form → definition. Keys the form does not show (timeouts, tool flags, oauth) are kept from `base`. */
export function formToSpec(form: McpForm, base: McpSpec = {}): McpSpec {
  const spec: McpSpec = { ...base };
  const set = (key: string, value: unknown, keep: boolean) => {
    if (keep) spec[key] = value;
    else delete spec[key];
  };
  const remote = form.kind === "remote";
  if (remote ? !form.url.trim() : !form.command.trim()) {
    throw new Error(remote ? "Enter the server URL." : "Enter the command that starts the server.");
  }
  const headers = remote ? textToPairs(form.headers, ":", "Headers") : {};
  const env = remote ? {} : textToPairs(form.env, "=", "Environment");
  const args = form.args.split(/\r?\n/).filter((a) => a.trim());
  if (remote !== Boolean(base.url)) delete spec.type;
  delete spec.environment;
  set("url", form.url.trim(), remote);
  set("headers", headers, Object.keys(headers).length > 0);
  set("command", form.command.trim(), !remote);
  set("args", args, !remote && args.length > 0);
  set("env", env, Object.keys(env).length > 0);
  return spec;
}

/** Accepts `{"mcpServers": {…}}`, `{"name": {…}}`, or a bare definition (then `name` is used). */
export function parsePastedServers(text: string, name: string): [string, McpSpec][] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!isRecord(data)) throw new Error("Expected a JSON object.");
  if (typeof data.url === "string" || data.command) {
    if (!name.trim()) throw new Error("Enter a name for this server.");
    return [[name.trim(), data]];
  }
  const section = data.mcpServers ?? data.servers ?? data;
  const entries = isRecord(section) ? Object.entries(section) : [];
  if (!entries.length || !entries.every(([, v]) => isRecord(v))) {
    throw new Error('Expected {"mcpServers": {"name": {…}}}.');
  }
  return entries as [string, McpSpec][];
}
