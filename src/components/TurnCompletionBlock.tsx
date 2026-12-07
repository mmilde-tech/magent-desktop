import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";

type Gate = { label: string; status: string };

function gateTone(status: string): "ok" | "bad" | "skip" | "neutral" {
  const s = status.toLowerCase();
  if (s === "passed") return "ok";
  if (s === "failed") return "bad";
  if (s === "skipped") return "skip";
  return "neutral";
}

export function TurnCompletionBlock({
  modifiedPaths,
  gates,
  exploreReadTurn,
  note,
}: {
  modifiedPaths: string[];
  gates: Gate[];
  exploreReadTurn?: boolean;
  note?: string | null;
}) {
  const filesEmpty = modifiedPaths.length === 0;
  const filesHint = exploreReadTurn
    ? "none — read/explore turn"
    : "none — read-only or no successful edits";

  return (
    <div className="mt-2 rounded-lg border border-border/35 bg-muted/10 px-3 py-2.5 text-sm">
      <Badge variant="outline" className="text-[10px] uppercase tracking-wide text-muted-foreground">
        Turn complete
      </Badge>
      <div className="mt-2 space-y-2 text-muted-foreground">
        <div>
          <span className="text-foreground/80">Files updated: </span>
          {filesEmpty ? (
            <span className="italic">{filesHint}</span>
          ) : (
            <span className="font-mono text-xs text-foreground/90">{modifiedPaths.join(", ")}</span>
          )}
        </div>
        <div>
          <div className="text-foreground/80">Trust gates</div>
          <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">
            {gates.map((g) => (
              <li key={g.label} className="flex items-baseline gap-1.5 font-mono text-xs">
                <span
                  className={cn(
                    "shrink-0",
                    gateTone(g.status) === "ok" && "text-emerald-400/90",
                    gateTone(g.status) === "bad" && "text-amber-400/95",
                    gateTone(g.status) === "skip" && "text-muted-foreground/80",
                    gateTone(g.status) === "neutral" && "text-muted-foreground",
                  )}
                >
                  {g.status === "passed" ? "✓" : g.status === "failed" ? "✗" : "—"}
                </span>
                <span className="text-foreground/75">{g.label}</span>
                <span className="text-muted-foreground">{g.status}</span>
              </li>
            ))}
          </ul>
        </div>
        {note?.trim() ? (
          <p className="border-t border-border/30 pt-2 text-xs leading-relaxed text-amber-200/90">{note}</p>
        ) : null}
      </div>
    </div>
  );
}

export function appendModeFooterToAgentText(agentText: string, modeFooter: string): string {
  const footer = modeFooter.trim();
  if (!footer) return agentText;
  if (agentText.includes(footer)) return agentText;
  const base = agentText.trimEnd();
  if (!base) return `---\n\n${footer}`;
  return `${base}\n\n---\n\n${footer}`;
}