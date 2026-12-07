import { CollapsiblePanel } from "./CollapsiblePanel";

function formatArgs(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  try {
    return JSON.stringify(JSON.parse(t), null, 2);
  } catch {
    return t;
  }
}

export function ToolCallBlock({ name, detail }: { name: string; detail: string }) {
  const formatted = formatArgs(detail);
  const lineCount = formatted ? formatted.split("\n").length : 0;

  return (
    <CollapsiblePanel
      variant="tool"
      defaultOpen={false}
      scrollMaxHeight="320px"
      meta={formatted ? `${lineCount} lines` : undefined}
      title={
        <>
          <span className="text-[0.65rem] font-medium uppercase tracking-wider text-muted-foreground">Tool</span>
          <code className="font-mono text-sm text-sky-300">{name}</code>
        </>
      }
    >
      {formatted ? (
        <pre className="m-0 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground/90">
          {formatted}
        </pre>
      ) : null}
    </CollapsiblePanel>
  );
}