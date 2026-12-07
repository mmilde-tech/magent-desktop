import { ChevronDown, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { ReadyState, SessionRow } from "../hooks/useBridge";
import { sameWorkspace } from "../lib/workspacePath";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

type Props = {
  sessions: SessionRow[];
  ready: ReadyState | null;
  workspaceFilter: string;
  onOpenSession: (workspace: string, sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onDeleteAllSessions: () => void;
};

export function SessionsSidebar({
  sessions,
  ready,
  workspaceFilter,
  onOpenSession,
  onDeleteSession,
  onDeleteAllSessions,
}: Props) {
  const [open, setOpen] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<SessionRow | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const projectSessions = useMemo(() => {
    if (!workspaceFilter.trim()) return [];
    const rows = sessions.filter((s) => sameWorkspace(s.workspace, workspaceFilter));
    const sid = ready?.session_id?.trim();
    if (!sid || sid.startsWith("priv-")) return rows;
    if (!sameWorkspace(ready?.workspace || "", workspaceFilter)) return rows;
    if (rows.some((s) => s.id === sid)) return rows;
    return [
      {
        id: sid,
        title: "Current chat",
        workspace: ready?.workspace || workspaceFilter,
        updated_at: new Date().toISOString(),
      },
      ...rows,
    ];
  }, [sessions, workspaceFilter, ready?.session_id, ready?.workspace]);

  return (
    <>
      <Collapsible open={open} onOpenChange={setOpen} className="flex min-h-0 flex-1 flex-col">
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="h-8 w-full justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            <span className="flex items-center gap-1.5">
              Sessions
              <Badge
                variant="outline"
                className="h-5 min-w-5 shrink-0 justify-center border-border/40 px-1.5 py-0 text-[10px] font-medium leading-none tabular-nums normal-case tracking-normal"
              >
                {projectSessions.length}
              </Badge>
            </span>
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex min-h-0 flex-1 flex-col data-[state=closed]:hidden">
          {projectSessions.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="mt-1 h-7 w-full justify-start px-1 text-xs font-normal text-muted-foreground hover:text-destructive"
              onClick={() => setConfirmDeleteAll(true)}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Delete all sessions
            </Button>
          )}
          <ul className="scrollbar-shadcn mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
            {!workspaceFilter.trim() && (
              <li className="px-2 py-3 text-xs text-muted-foreground">Open a project to see its sessions.</li>
            )}
            {workspaceFilter.trim() && projectSessions.length === 0 && (
              <li className="px-2 py-3 text-xs text-muted-foreground">No saved sessions for this project yet.</li>
            )}
            {projectSessions.map((s) => {
              const active = ready?.session_id === s.id;
              return (
                <li key={s.id} className="group flex items-stretch gap-0.5">
                  <Button
                    variant="ghost"
                    className={cn(
                      "h-auto min-w-0 flex-1 flex-col items-start gap-0.5 px-2 py-2 font-normal",
                      active && "bg-accent/60",
                    )}
                    onClick={() => onOpenSession(s.workspace, s.id)}
                  >
                    <span className="w-full truncate text-left text-sm">{s.title || s.id}</span>
                    <span className="text-xs text-muted-foreground">{s.updated_at?.slice(0, 10) || ""}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-auto w-8 shrink-0 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"
                    aria-label={`Delete session ${s.title || s.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDelete(s);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </CollapsibleContent>
      </Collapsible>

      <Dialog open={confirmDeleteAll} onOpenChange={setConfirmDeleteAll}>
        <DialogContent className="max-w-sm border-border/50">
          <DialogHeader>
            <DialogTitle>Delete all sessions?</DialogTitle>
            <DialogDescription>
              Removes all {projectSessions.length} saved session{projectSessions.length === 1 ? "" : "s"} for this
              project from disk. This cannot be undone. Your current chat will start fresh.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConfirmDeleteAll(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                onDeleteAllSessions();
                setConfirmDeleteAll(false);
              }}
            >
              Delete all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pendingDelete} onOpenChange={(v) => !v && setPendingDelete(null)}>
        <DialogContent className="max-w-sm border-border/50">
          <DialogHeader>
            <DialogTitle>Delete session?</DialogTitle>
            <DialogDescription>
              Removes <span className="font-medium text-foreground">{pendingDelete?.title || pendingDelete?.id}</span> from
              disk. This cannot be undone.
              {pendingDelete && ready?.session_id === pendingDelete.id ? (
                <span className="mt-2 block text-amber-200/90">This is your current chat — a new empty session will start.</span>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (pendingDelete) onDeleteSession(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}