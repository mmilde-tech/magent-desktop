import { useEffect, useMemo, useState } from "react";
import { cn } from "../lib/utils";
import { SLASH_COMMANDS, type SlashCommand } from "../data/slashCommands";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

type Props = {
  open: boolean;
  onClose: () => void;
  onPick: (command: string) => void;
};

export function SlashPalette({ open, onClose, onPick }: Props) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/^\//, "");
    if (!needle) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (c) =>
        c.command.toLowerCase().includes(needle) ||
        c.description.toLowerCase().includes(needle),
    );
  }, [q]);

  useEffect(() => {
    if (open) {
      setQ("");
      setIdx(0);
    }
  }, [open]);

  useEffect(() => {
    setIdx(0);
  }, [q]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setIdx((i) => Math.min(i + 1, filtered.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIdx((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && filtered[idx]) {
        e.preventDefault();
        onPick(filtered[idx].example || filtered[idx].command);
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, idx, onClose, onPick]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="px-5 pb-1 pt-5">
          <DialogTitle>Commands</DialogTitle>
          <DialogDescription>
            Slash commands from terminal mAgent
          </DialogDescription>
        </DialogHeader>
        {/* Pad the wrapper: side margins on the full-width input would make the dialog scroll sideways. */}
        <div className="px-5 pb-3 pt-2">
          <Input
            autoFocus
            placeholder="Search commands (/model, /plan, /doctor)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <ul className="scrollbar-shadcn max-h-[min(50vh,360px)] space-y-0.5 overflow-y-auto px-2 pb-3">
          {filtered.map((c, i) => (
            <li key={c.command}>
              <button
                type="button"
                className={cn(
                  "flex w-full flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-white/[0.04]",
                  i === idx && "bg-white/[0.07] hover:bg-white/[0.07]",
                )}
                onClick={() => {
                  onPick(c.example || c.command);
                  onClose();
                }}
              >
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[13px] text-sky-300">{c.command}</span>
                  {c.passive ? (
                    <span className="rounded border border-white/[0.08] px-1 text-[10px] text-muted-foreground">read-only</span>
                  ) : null}
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">{c.description}</span>
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-3 py-8 text-center text-[13px] text-muted-foreground">No matches</li>
          )}
        </ul>
        <p className="flex gap-4 border-t border-white/[0.06] px-5 py-2.5 text-[11px] text-muted-foreground">
          <span><Kbd>↑↓</Kbd> navigate</span>
          <span><Kbd>Enter</Kbd> insert</span>
          <span><Kbd>Esc</Kbd> close</span>
          <span className="ml-auto"><Kbd>Ctrl</Kbd> <Kbd>K</Kbd></span>
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function useSlashPaletteHotkey(onOpen: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen]);
}
function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded border border-white/[0.1] bg-white/[0.04] px-1 py-px font-sans text-[10.5px] text-foreground/80">
      {children}
    </kbd>
  );
}
