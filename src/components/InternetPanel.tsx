import { useEffect } from "react";
import type { InternetMode, InternetState } from "../hooks/useBridge";
import { cn } from "../lib/utils";
import { INTERNET_OPTIONS, InternetIcon } from "./InternetMenu";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";

const OUTCOME_TONE: Record<string, string> = {
  blocked: "text-emerald-300",
  declined: "text-muted-foreground",
  refused: "text-muted-foreground",
  approved: "text-sky-300",
  allowed: "text-amber-300",
};

/** Settings -> Internet: the switch with plain explanations, and this session's activity log. */
export function InternetPanel({
  active,
  state,
  onLoad,
  onSet,
  onClearLog,
}: {
  active: boolean;
  state: InternetState;
  onLoad: () => void;
  onSet: (mode: InternetMode) => void;
  onClearLog: () => void;
}) {
  useEffect(() => {
    if (active) onLoad();
  }, [active, onLoad]);

  if (!state.available) {
    return <p className="text-sm text-muted-foreground">{state.note || "Loading…"}</p>;
  }
  return (
    <ScrollArea className="h-[min(50vh,400px)] pr-3">
      <div className="space-y-2" role="radiogroup" aria-label="Internet">
        {INTERNET_OPTIONS.map((o) => (
          <button
            key={o.mode}
            type="button"
            role="radio"
            aria-checked={state.mode === o.mode}
            onClick={() => onSet(o.mode)}
            className={cn(
              "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors",
              state.mode === o.mode ? "border-sky-400/60 bg-sky-400/10" : "border-border bg-muted/30 hover:bg-muted/50",
            )}
          >
            <InternetIcon mode={o.mode} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <span className="block text-sm font-medium">{o.label}</span>
              <span className="block text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Always: pushes show the commits first and ask; after reading a web page, every network action of that
        answer asks again. Saved as the default ({state.source}). Terminal: <code>/internet</code>.
      </p>

      <div className="mt-5 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Activity this session</h3>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onLoad}>
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={onClearLog} disabled={!state.log.length}>
            Clear
          </Button>
        </div>
      </div>
      {state.log.length ? (
        <ul className="mt-2 space-y-1 font-mono text-xs">
          {[...state.log].reverse().map((r, i) => (
            <li key={`${r.time}-${i}`} className="flex gap-2">
              <span className="shrink-0 text-muted-foreground tabular-nums">{r.time}</span>
              <span className={cn("w-16 shrink-0", OUTCOME_TONE[r.outcome] ?? "")}>{r.outcome}</span>
              <span className="break-all">{r.detail}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">No online activity yet.</p>
      )}
    </ScrollArea>
  );
}
