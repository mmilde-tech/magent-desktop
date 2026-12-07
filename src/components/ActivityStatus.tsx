import { cn } from "../lib/utils";

type Tone = "success" | "skip" | "warn" | "neutral";

function toneForStatus(text: string): Tone {
  const t = text.toLowerCase();
  if (/fail|error|blocked|denied/.test(t)) return "warn";
  if (/passed|ok\b|succeeded|complete/.test(t)) return "success";
  if (/skipped|deferred|not run|n\/a/.test(t)) return "skip";
  return "neutral";
}

export function ActivityStatus({ text }: { text: string }) {
  const tone = toneForStatus(text);
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2.5 text-sm leading-relaxed",
        tone === "success" && "border-emerald-500/25 bg-emerald-500/[0.07] text-foreground",
        tone === "skip" && "border-border/40 bg-muted/20 text-muted-foreground",
        tone === "warn" && "border-amber-500/35 bg-amber-500/[0.08] text-foreground",
        tone === "neutral" && "border-border/35 bg-muted/15 text-muted-foreground",
      )}
      role="status"
    >
      {text}
    </div>
  );
}