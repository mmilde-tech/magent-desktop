import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../lib/utils";
import { Markdown } from "./Markdown";

const LONG_CHAR_THRESHOLD = 380;
const LONG_LINE_THRESHOLD = 7;
/** Shorter than this (and one line) there is nothing to fold away. */
const COLLAPSIBLE_CHAR_THRESHOLD = 120;

function isLongPrompt(text: string): boolean {
  const t = text.trim();
  if (t.length > LONG_CHAR_THRESHOLD) return true;
  return t.split("\n").length >= LONG_LINE_THRESHOLD;
}

function isCollapsible(text: string): boolean {
  const t = text.trim();
  return t.length > COLLAPSIBLE_CHAR_THRESHOLD || t.includes("\n");
}

type Props = {
  text: string;
  /** When true, parent may use position:sticky (only while collapsed / short). */
  onStickyAllowed?: (allowed: boolean) => void;
};

/** The user's prompt. Any prompt longer than one short line can be folded to a two-line preview;
 * long prompts start folded. */
export function UserMessageBlock({ text, onStickyAllowed }: Props) {
  const long = useMemo(() => isLongPrompt(text), [text]);
  const collapsible = useMemo(() => isCollapsible(text), [text]);
  const [open, setOpen] = useState(!long);
  const lineCount = text.split("\n").length;

  useEffect(() => {
    if (!onStickyAllowed) return;
    onStickyAllowed(!open || !long);
  }, [long, open, onStickyAllowed]);

  if (!collapsible) {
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
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={open ? "Collapse prompt" : "Expand prompt"}
        className="chat-message-label group flex items-center gap-1.5 rounded text-[10px] font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
      >
        <ChevronDown
          className={cn("h-3.5 w-3.5 transition-transform", !open && "-rotate-90")}
          aria-hidden
        />
        You
        {!open && (
          <span className="font-normal normal-case tracking-normal opacity-70">
            · {lineCount > 1 ? `${lineCount} lines` : `${text.trim().length} characters`} — click to expand
          </span>
        )}
      </button>
      {open ? (
        <Markdown text={text} />
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="line-clamp-2 w-full cursor-pointer text-left text-sm text-foreground/75 hover:text-foreground"
        >
          {text.trim()}
        </button>
      )}
    </>
  );
}
