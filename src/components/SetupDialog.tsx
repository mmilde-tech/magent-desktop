import { useEffect, useRef, useState } from "react";
import type { InternetMode, SetupState } from "../hooks/useBridge";
import { INTERNET_OPTIONS } from "./InternetMenu";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

type Props = {
  setup: SetupState | null;
  onRun: (model: string) => void;
  onClose: () => void;
  /** Current internet switch; null when the core is too old to have one. */
  internetMode: InternetMode | null;
  onSetInternet: (mode: InternetMode) => void;
};

/** First run: no local model configured. Runs core `magent setup` through the bridge. */
export function SetupDialog({ setup, onRun, onClose, internetMode, onSetInternet }: Props) {
  const recommended = setup?.models.find((m) => m.recommended)?.key || "auto";
  const [model, setModel] = useState(recommended);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => setModel(recommended), [recommended]);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [setup?.log.length]);

  if (!setup) return null;
  const started = setup.running || setup.done || setup.log.length > 0;

  return (
    <Dialog open onOpenChange={(v) => !v && !setup.running && onClose()}>
      <DialogContent className="max-w-xl border-border/50">
        <DialogHeader>
          <DialogTitle>{setup.done ? "mAgent is ready" : "Set up a local AI model"}</DialogTitle>
          <DialogDescription>
            {setup.done
              ? "The model is installed. Open a project folder to start."
              : "mAgent runs the AI on this computer. Setup downloads the official llama.cpp runtime and a coding model that fits your memory. Every file is checked against its published SHA-256."}
          </DialogDescription>
        </DialogHeader>

        {!started && (
          <div className="space-y-3 text-sm">
            {setup.hardware && <p className="text-muted-foreground">This computer: {setup.hardware}</p>}
            <div className="space-y-1">
              {setup.models.map((m) => (
                <label key={m.key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="setup-model"
                    checked={model === m.key}
                    onChange={() => setModel(m.key)}
                  />
                  <span>
                    {m.label} — {m.size_gb} GB download
                    {m.recommended && <span className="text-primary"> (recommended)</span>}
                  </span>
                </label>
              ))}
            </div>
            {internetMode && (
              <div className="space-y-1">
                <p className="font-medium">May mAgent use the internet (web search, git push/pull, downloads)?</p>
                {INTERNET_OPTIONS.map((o) => (
                  <label key={o.mode} className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="setup-internet"
                      className="mt-1"
                      checked={internetMode === o.mode}
                      onChange={() => onSetInternet(o.mode)}
                    />
                    <span>
                      {o.label}
                      {o.mode === "ask" && <span className="text-primary"> (recommended)</span>}
                      <span className="block text-xs text-muted-foreground">{o.hint}</span>
                    </span>
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">You can change this at any time with the internet button.</p>
              </div>
            )}
          </div>
        )}

        {started && (
          <div className="space-y-2">
            {setup.progress && (
              <div>
                <div className="h-2 w-full overflow-hidden rounded bg-muted">
                  <div className="h-2 bg-primary transition-all" style={{ width: `${setup.progress.pct}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {setup.progress.pct}% — {setup.progress.doneMb.toLocaleString()} /{" "}
                  {setup.progress.totalMb.toLocaleString()} MB
                </p>
              </div>
            )}
            <pre
              ref={logRef}
              className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border border-border/40 bg-muted/30 p-3 font-mono text-xs"
            >
              {setup.log.join("\n")}
            </pre>
          </div>
        )}

        {setup.error && <p className="text-sm text-destructive">{setup.error}</p>}

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
          {!setup.running && (
            <Button type="button" variant="outline" onClick={onClose}>
              {setup.done ? "Close" : "Later"}
            </Button>
          )}
          {!setup.running && !setup.done && (
            <Button type="button" onClick={() => onRun(model)}>
              {setup.error ? "Try again" : "Set up automatically"}
            </Button>
          )}
          {setup.running && <p className="text-sm text-muted-foreground">Working… downloads resume if interrupted.</p>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
