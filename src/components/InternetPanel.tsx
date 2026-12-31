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
    <ScrollArea className="-mr-3 min-h-0 flex-1 pr-3">
      <div className="ui-group" role="radiogroup" aria-label="Internet">
        {INTERNET_OPTIONS.map((o) => (
          <button
            key={o.mode}
            type="button"
            role="radio"
            aria-checked={state.mode === o.mode}
            onClick={() => onSet(o.mode)}
            className={cn(
              "flex w-full items-start gap-3 px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:bg-white/[0.04]",
              state.mode === o.mode ? "bg-[#3b82f6]/[0.08]" : "hover:bg-white/[0.03]",
            )}
          >
            <InternetIcon mode={o.mode} className={cn("mt-0.5 h-4 w-4 shrink-0", state.mode === o.mode ? "text-[#60a5fa]" : "text-muted-foreground")} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">{o.label}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{o.hint}</span>
            </span>
            <span
              aria-hidden
              className={cn(
                "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                state.mode === o.mode ? "border-[#3b82f6] bg-[#3b82f6]" : "border-white/25",
              )}
            >
              {state.mode === o.mode ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-3 px-0.5 text-xs leading-relaxed text-muted-foreground">
        Always: pushes show the commits first and ask; after reading a web page, every network action of that
        answer asks again. Saved as the default ({state.source}). Terminal: <code>/internet</code>.
      </p>

      <div className="mt-6 flex items-center justify-between px-0.5">
        <h3 className="ui-section-label">Activity this session</h3>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" className="h-7 px-2.5" onClick={onLoad}>
            Refresh
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2.5" onClick={onClearLog} disabled={!state.log.length}>
            Clear
          </Button>
        </div>
      </div>
      {state.log.length ? (
        <ul className="ui-surface mt-2 space-y-1 px-3.5 py-2.5 font-mono text-xs">
          {[...state.log].reverse().map((r, i) => (
            <li key={`${r.time}-${i}`} className="flex gap-2">
              <span className="shrink-0 text-muted-foreground tabular-nums">{r.time}</span>
              <span className={cn("w-16 shrink-0", OUTCOME_TONE[r.outcome] ?? "")}>{r.outcome}</span>
              <span className="break-all">{r.detail}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ui-surface mt-2 px-3.5 py-4 text-center text-xs text-muted-foreground">No online activity yet.</p>
      )}
    </ScrollArea>
  );
}
