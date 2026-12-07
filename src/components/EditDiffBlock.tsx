import type { ReactNode } from "react";
import { CollapsiblePanel } from "./CollapsiblePanel";

function colorizeDiff(text: string): ReactNode[] {
  return text.split("\n").map((line, i) => {
    let cls = "block";
    if (line.startsWith("+++") || line.startsWith("---")) cls += " text-muted-foreground";
    else if (line.startsWith("@@")) cls += " text-sky-300";
    else if (line.startsWith("+")) cls += " bg-emerald-500/10 text-emerald-300";
    else if (line.startsWith("-")) cls += " bg-red-500/10 text-red-300";
    return (
      <span key={i} className={cls}>
        {line || " "}
        {"\n"}
      </span>
    );
  });
}

export function EditDiffBlock({
  path,
  linesAdded,
  linesRemoved,
  diff,
  truncated,
}: {
  path: string;
  linesAdded: number;
  linesRemoved: number;
  diff: string;
  truncated?: boolean;
}) {
  return (
    <CollapsiblePanel
      variant="edit"
      scrollMaxHeight="360px"
      meta={
        <>
          <span className="text-emerald-400">+{linesAdded}</span>
          <span className="text-red-400">−{linesRemoved}</span>
          {truncated ? <span>(truncated)</span> : null}
        </>
      }
      title={
        <>
          <span className="text-[0.65rem] font-medium uppercase tracking-wider text-teal-400">Edited</span>
          <code className="font-mono text-sm">{path}</code>
        </>
      }
    >
      <pre className="m-0 whitespace-pre font-mono text-xs leading-relaxed">{colorizeDiff(diff)}</pre>
    </CollapsiblePanel>
  );
}