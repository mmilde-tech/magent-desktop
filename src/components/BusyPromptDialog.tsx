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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Agent is busy</DialogTitle>
          <DialogDescription>
            Run this prompt now (stops the current task) or add it to the queue.
          </DialogDescription>
        </DialogHeader>
        <p className="ui-surface max-h-32 overflow-y-auto whitespace-pre-wrap px-3.5 py-2.5 text-[13px] leading-relaxed text-foreground/90">
          {preview}
        </p>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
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