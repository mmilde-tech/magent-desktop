import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

type Props = {
  open: boolean;
  preview: string;
  queueEnabled: boolean;
  onClose: () => void;
  onRunNow: () => void;
  onQueue: () => void;
};

export function BusyPromptDialog({
  open,
  preview,
  queueEnabled,
  onClose,
  onRunNow,
  onQueue,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md border-border/50">
        <DialogHeader>
          <DialogTitle>Agent is busy</DialogTitle>
          <DialogDescription>
            Run this prompt now (stops the current task) or add it to the queue.
          </DialogDescription>
        </DialogHeader>
        <p className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-border/40 bg-muted/30 p-3 text-sm text-foreground">
          {preview}
        </p>
        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {queueEnabled && (
            <Button type="button" variant="secondary" onClick={onQueue}>
              Add to queue
            </Button>
          )}
          <Button type="button" onClick={onRunNow}>
            Run now
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}