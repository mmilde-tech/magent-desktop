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
      <DialogContent className="max-w-xl gap-3 p-0 overflow-hidden">
        <DialogHeader className="space-y-1 px-4 pt-4">
          <DialogTitle>Commands</DialogTitle>
          <DialogDescription>Ctrl+K — slash commands from terminal mAgent</DialogDescription>
        </DialogHeader>
        <Input
          className="mx-4 border-0 border-b border-border rounded-none shadow-none focus-visible:ring-0"
          autoFocus
          placeholder="Search commands… (/model, /plan, /doctor)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <ul className="scrollbar-shadcn max-h-[min(50vh,360px)] overflow-y-auto px-2 pb-2">
          {filtered.map((c, i) => (
            <li key={c.command}>
              <button
                type="button"
                className={cn(
                  "flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                  i === idx && "bg-accent",
                )}
                onClick={() => {
                  onPick(c.example || c.command);
                  onClose();
                }}
              >
                <span className="font-mono text-sky-300">{c.command}</span>
                <span className="text-muted-foreground">{c.description}</span>
                {c.passive ? (
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">read-only</span>
                ) : null}
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">No matches</li>
          )}
        </ul>
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
          ↑↓ navigate · Enter insert · Esc close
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