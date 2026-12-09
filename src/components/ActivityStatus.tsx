import { cn } from "../lib/utils";

export function ActivityStatus({ text }: { text: string }) {
  const t = text.toLowerCase();
  const tone =
    /fail|error|blocked|denied/.test(t)
      ? "warn"
      : /passed|ok\b|succeeded|complete/.test(t)
        ? "success"
        : "muted";

  return (
    <p
      className={cn(
        "text-sm leading-relaxed",
        tone === "warn" && "text-amber-200/90",
        tone === "success" && "text-foreground/85",
        tone === "muted" && "text-muted-foreground",
      )}
      role="status"
    >
      {text}
    </p>
  );
}