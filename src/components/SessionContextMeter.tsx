import { cn } from "../lib/utils";

export type ContextMemory = {
  percent: number;
  band: "low" | "mid" | "high" | "full";
  head: string;
  note: string;
  modelCtxTokens: number | null;
};

const bandRing: Record<ContextMemory["band"], string> = {
  low: "stroke-blue-500",
  mid: "stroke-zinc-500",
  high: "stroke-amber-500",
  full: "stroke-red-400",
};

export function parseContextMemory(msg: Record<string, unknown>): ContextMemory | null {
  if (msg.context_percent === undefined && msg.context_band === undefined) return null;
  const band = String(msg.context_band || "low");
  const safeBand: ContextMemory["band"] =
    band === "mid" || band === "high" || band === "full" ? band : "low";
  const nctx = msg.context_model_ctx_tokens;
  return {
    percent: Math.max(0, Math.min(100, Number(msg.context_percent) || 0)),
    band: safeBand,
    head: String(msg.context_head || ""),
    note: String(msg.context_note || ""),
    modelCtxTokens: nctx === null || nctx === undefined ? null : Number(nctx) || null,
  };
}

function ContextMemoryRing({ percent, band }: { percent: number; band: ContextMemory["band"] }) {
  const r = 8;
  const stroke = 2.5;
  const c = 2 * Math.PI * r;
  const dash = (percent / 100) * c;

  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      className="shrink-0 -rotate-90"
      aria-hidden
    >
      <circle
        cx="11"
        cy="11"
        r={r}
        fill="none"
        className="stroke-border/50"
        strokeWidth={stroke}
      />
      <circle
        cx="11"
        cy="11"
        r={r}
        fill="none"
        className={cn(bandRing[band], "transition-[stroke-dasharray] duration-300")}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${dash} ${c}`}
      />
    </svg>
  );
}

export function SessionStatsCluster({
  tokensLabel,
  context,
  layout = "header",
}: {
  tokensLabel: string;
  context: ContextMemory | null;
  layout?: "header" | "sidebar";
}) {
  const tooltip = context
    ? [
        "In/Out = total tokens sent/received this session (all model calls).",
        "Ring = last model request size vs context window (updates each call).",
        context.head,
        context.note,
        context.modelCtxTokens ? `n_ctx ${context.modelCtxTokens}` : null,
      ]
        .filter(Boolean)
        .join("\n")
    : "Context window fill (last model request)";

  const sidebar = layout === "sidebar";

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2",
        sidebar ? "w-full px-1 pb-2" : "shrink-0 border-l border-border/40 pl-3",
      )}
      title={tooltip}
    >
      {context ? (
        <ContextMemoryRing percent={context.percent} band={context.band} />
      ) : (
        <div className="h-[22px] w-[22px] shrink-0 rounded-full border border-border/40" />
      )}
      <div className="flex min-w-0 flex-1 flex-col leading-snug">
        <span
          className={cn(
            "block truncate text-xs tabular-nums text-muted-foreground",
            !sidebar && "text-sm",
          )}
        >
          {tokensLabel}
        </span>
        {context?.note ? (
          <span
            className={cn(
              "block truncate text-xs text-muted-foreground/90",
              context.band === "high" && "text-amber-500/90",
              context.band === "full" && "text-red-400/90",
            )}
          >
            {context.head} · {context.note}
          </span>
        ) : context?.head ? (
          <span className="block truncate text-xs text-muted-foreground/90">{context.head}</span>
        ) : null}
      </div>
    </div>
  );
}