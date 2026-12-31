import { useEffect } from "react";
import type { ProvidersState } from "../hooks/useBridge";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { ScrollArea } from "./ui/scroll-area";

type Props = {
  active: boolean;
  state: ProvidersState;
  busy: boolean;
  onLoad: () => void;
  onUse: (name: string, consent?: boolean) => void;
  onDeclineConsent: () => void;
  onTest: (name: string) => void;
};

/** Settings → Providers: where the agent's requests go, the one-time cloud notice, and session usage. */
export function ProvidersPanel({ active, state, busy, onLoad, onUse, onDeclineConsent, onTest }: Props) {
  useEffect(() => {
    if (active) onLoad();
  }, [active, onLoad]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Local providers keep everything on this computer. Cloud providers receive your messages, files the agent reads
        and command output. Add providers in <code className="text-xs">config.toml</code> (see docs/PROVIDERS.md); API
        keys stay in your environment or the OS keychain.
      </p>
      {state.note ? <p className="text-xs text-amber-500">{state.note}</p> : null}
      {state.message ? <p className="text-xs text-emerald-500">{state.message}</p> : null}
      <ScrollArea className="-mr-3 min-h-0 flex-1 pr-3">
        <ul className="ui-group">
          {state.rows.map((row) => (
            <li
              key={row.name}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="min-w-[12rem] flex-1">
                <div className="flex items-center gap-2 text-[13px] font-medium">
                  <span>{row.name}</span>
                  <span
                    className={
                      "rounded-md px-1.5 py-px text-[10.5px] font-medium " +
                      (row.local ? "bg-emerald-500/10 text-emerald-400" : "bg-sky-500/10 text-sky-400")
                    }
                  >
                    {row.local ? "Local" : "Cloud"}
                  </span>
                  {row.active ? (
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#3b82f6]" aria-hidden /> In use
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 break-all text-xs text-muted-foreground">
                  {row.kind} · {row.where}
                  {row.model ? ` · ${row.model}` : ""}
                </p>
                {row.problem ? <p className="mt-1 text-xs text-amber-500">{row.problem}</p> : null}
                {state.test && state.test.name === row.name ? (
                  <ul className="mt-1 space-y-0.5 font-mono text-[11px]">
                    {state.test.lines.map((l, i) => (
                      <li key={i} className={l.ok ? "text-emerald-500" : "text-red-400"}>
                        {l.line}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => onTest(row.name)}>
                  Check
                </Button>
                <Button
                  size="sm"
                  variant={row.active ? "secondary" : "default"}
                  disabled={row.active || busy || !state.canSwitch}
                  title={busy ? "Wait for the current turn to finish" : undefined}
                  onClick={() => onUse(row.name)}
                >
                  Use
                </Button>
              </div>
            </li>
          ))}
          {!state.rows.length ? <li className="px-3.5 py-6 text-center text-[13px] text-muted-foreground">Loading…</li> : null}
        </ul>
      </ScrollArea>
      {state.usage ? (
        <section className="ui-surface shrink-0 px-3.5 py-3">
          <h3 className="ui-section-label mb-1.5">Usage this session</h3>
          <pre className="whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
            {state.usage.lines.join("\n")}
          </pre>
        </section>
      ) : null}

      <Dialog open={Boolean(state.consent)} onOpenChange={(v) => !v && onDeclineConsent()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Use a cloud provider?</DialogTitle>
            <DialogDescription asChild>
              <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-foreground/85">{state.consent?.text}</pre>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={onDeclineConsent}>
              Keep current provider
            </Button>
            <Button onClick={() => state.consent && onUse(state.consent.name, true)}>I understand, use it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
