import { useEffect, useRef, useState } from "react";
import type { InternetMode, SetupState } from "../hooks/useBridge";
import { cn } from "../lib/utils";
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{setup.done ? "mAgent is ready" : "Set up a local AI model"}</DialogTitle>
          <DialogDescription>
            {setup.done
              ? "The model is installed. Open a project folder to start."
              : "mAgent runs the AI on this computer. Setup downloads the official llama.cpp runtime and a coding model that fits your memory. Every file is checked against its published SHA-256."}
          </DialogDescription>
        </DialogHeader>

        {!started && (
          <div className="space-y-5">
            <section className="space-y-2">
              <div className="flex items-baseline justify-between gap-3 px-0.5">
                <h3 className="ui-section-label">Model</h3>
                {setup.hardware && <span className="truncate text-xs text-muted-foreground">{setup.hardware}</span>}
              </div>
              <div className="ui-group" role="radiogroup" aria-label="Model">
                {setup.models.map((m) => (
                  <OptionRow
                    key={m.key}
                    checked={model === m.key}
                    onSelect={() => setModel(m.key)}
                    label={m.label}
                    tag={m.recommended ? "Recommended" : undefined}
                    meta={`${m.size_gb} GB`}
                  />
                ))}
              </div>
            </section>
            {internetMode && (
              <section className="space-y-2">
                <h3 className="ui-section-label px-0.5">Internet access</h3>
                <p className="px-0.5 text-xs leading-relaxed text-muted-foreground">
                  May mAgent use the internet for web search, git push/pull and downloads? You can change this any time.
                </p>
                <div className="ui-group" role="radiogroup" aria-label="Internet access">
                  {INTERNET_OPTIONS.map((o) => (
                    <OptionRow
                      key={o.mode}
                      checked={internetMode === o.mode}
                      onSelect={() => onSetInternet(o.mode)}
                      label={o.label}
                      hint={o.hint}
                      tag={o.mode === "ask" ? "Recommended" : undefined}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {started && (
          <div className="space-y-2">
            {setup.progress && (
              <div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div className="h-full rounded-full bg-[#3b82f6] transition-all" style={{ width: `${setup.progress.pct}%` }} />
                </div>
                <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                  {setup.progress.pct}% — {setup.progress.doneMb.toLocaleString()} /{" "}
                  {setup.progress.totalMb.toLocaleString()} MB
                </p>
              </div>
            )}
            <pre
              ref={logRef}
              className="ui-surface max-h-64 overflow-y-auto whitespace-pre-wrap px-3.5 py-3 font-mono text-xs leading-relaxed text-foreground/85"
            >
              {setup.log.join("\n")}
            </pre>
          </div>
        )}

        {setup.error && <p className="text-sm text-destructive">{setup.error}</p>}

        <DialogFooter>
          {!setup.running && (
            <Button type="button" variant="ghost" onClick={onClose}>
              {setup.done ? "Close" : "Later"}
            </Button>
          )}
          {!setup.running && !setup.done && (
            <Button type="button" onClick={() => onRun(model)}>
              {setup.error ? "Try again" : "Set up automatically"}
            </Button>
          )}
          {setup.running && <p className="text-xs text-muted-foreground">Working… downloads resume if interrupted.</p>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One choice in a grouped radio list: label, optional hint/tag/meta, round indicator on the right. */
function OptionRow({
  checked,
  onSelect,
  label,
  hint,
  tag,
  meta,
}: {
  checked: boolean;
  onSelect: () => void;
  label: string;
  hint?: string;
  tag?: string;
  meta?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors focus-visible:bg-white/[0.04] focus-visible:outline-none",
        checked ? "bg-[#3b82f6]/[0.08]" : "hover:bg-white/[0.03]",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[13px] font-medium">
          {label}
          {tag && (
            <span className="rounded-md bg-[#3b82f6]/15 px-1.5 py-px text-[10.5px] font-medium text-[#93c5fd]">{tag}</span>
          )}
        </span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{hint}</span>}
      </span>
      {meta && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{meta}</span>}
      <span
        aria-hidden
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          checked ? "border-[#3b82f6] bg-[#3b82f6]" : "border-white/25",
        )}
      >
        {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
      </span>
    </button>
  );
}
