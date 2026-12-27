export type SlashCommand = {
  command: string;
  description: string;
  example?: string;
  passive?: boolean;
};

/** Curated from mAgent /help — desktop palette inserts these into the composer. */
export const SLASH_COMMANDS: SlashCommand[] = [
  { command: "/help", description: "Show full command help", passive: true },
  { command: "/status", description: "Model server, session, toolchains", passive: true },
  { command: "/sessions", description: "List saved sessions", passive: true },
  { command: "/settings", description: "List UI settings (use Settings panel in Desktop)", passive: true },
  { command: "/mcp", description: "MCP servers and status (manage in Settings → MCP)" },
  { command: "/skills", description: "Your skills and Anthropic's public skills — which ask, which are Always", passive: true },
  { command: "/skills always", description: "Use an Anthropic skill without asking", example: "/skills always pptx" },
  { command: "/skills ask", description: "Ask again before using an Anthropic skill", example: "/skills ask pptx" },
  { command: "/doctor", description: "Health check: server, workspace, Playwright" },
  { command: "/plan", description: "PLAN mode — outline only, no tools" },
  { command: "/ask", description: "ASK mode — read-only tools" },
  { command: "/act", description: "ACT mode — full tools" },
  { command: "/provider", description: "Model providers (switch in Settings → Providers)", passive: true },
  { command: "/usage", description: "Tokens and estimated cloud cost this session", passive: true },
  { command: "/internet", description: "Internet switch: off (private) / ask / on, and the activity log", passive: true },
  { command: "/model", description: "List models", passive: true },
  { command: "/model sync", description: "Match agent to loaded server model" },
  { command: "/model audit", description: "GGUF trust check" },
  { command: "/workspace", description: "Show workspace path", passive: true },
  { command: "/permissions", description: "Cycle read-only → edit → full · /permissions autonomous = no prompts" },
  { command: "/new", description: "New session id" },
  { command: "/resume", description: "Load session", example: "/resume SESSION_ID" },
  { command: "/clear", description: "Clear conversation" },
  { command: "/attach", description: "Attach image path", example: "/attach C:\\path\\img.png" },
  { command: "/attach clear", description: "Drop pending images" },
  { command: "/memory", description: "Global + project memory", passive: true },
  { command: "/project analyze", description: "Re-scan project memory" },
  { command: "/diff", description: "Diff vs backup", example: "/diff path/to/file" },
  { command: "/undo", description: "Revert last turn file changes" },
  { command: "/smoke", description: "Headless browser smoke test" },
  { command: "/verify run", description: "Run verify.yaml hooks (FULL)" },
  { command: "/verbose on", description: "More streaming detail in log" },
  { command: "/verbose off", description: "Less streaming detail" },
  { command: "/serverlog", description: "Llama server log tail", example: "/serverlog 40" },
];

export const PASSIVE_SLASH = new Set(
  SLASH_COMMANDS.filter((c) => c.passive).map((c) => c.command.split(" ")[0]),
);