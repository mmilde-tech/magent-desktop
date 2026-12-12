import { useEffect, useMemo, useState } from "react";
import { CollapsiblePanel } from "./CollapsiblePanel";
import { Markdown } from "./Markdown";

const LONG_CHAR_THRESHOLD = 380;
const LONG_LINE_THRESHOLD = 7;

function isLongPrompt(text: string): boolean {
  const t = text.trim();
  if (t.length > LONG_CHAR_THRESHOLD) return true;
  return t.split("\n").length >= LONG_LINE_THRESHOLD;
}

type Props = {
  text: string;
  /** When true, parent may use position:sticky (only while collapsed / short). */
  onStickyAllowed?: (allowed: boolean) => void;
};

export function UserMessageBlock({ text, onStickyAllowed }: Props) {
  const long = useMemo(() => isLongPrompt(text), [text]);
  const [open, setOpen] = useState(false);
  const lineCount = text.split("\n").length;
  const preview = text.trim().split("\n")[0]?.slice(0, 100) || "";

  useEffect(() => {
    if (!onStickyAllowed) return;
    if (!long) {
      onStickyAllowed(true);
      return;
    }
    onStickyAllowed(!open);
  }, [long, open, onStickyAllowed]);

  if (!long) {
    return (
      <>
        <p className="chat-message-label text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          You
        </p>
        <Markdown text={text} />
      </>
    );
  }

  return (
    <CollapsiblePanel
      defaultOpen={false}
      open={open}
      onOpenChange={setOpen}
      variant="neutral"
      scrollMaxHeight="min(42vh, 360px)"
      title={
        <span className="text-sm font-medium text-foreground">
          You
          <span className="ml-2 font-normal text-muted-foreground">
            {open ? "Full prompt" : preview ? `— ${preview}${text.length > preview.length ? "…" : ""}` : "Long prompt"}
          </span>
        </span>
      }
      meta={open ? `${lineCount} lines` : "Collapsed — expand to read"}
    >
      <Markdown text={text} />
    </CollapsiblePanel>
  );
}