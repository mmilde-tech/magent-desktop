import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./ui/collapsible";
import { ScrollArea } from "./ui/scroll-area";

type Props = {
  title: ReactNode;
  meta?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  variant?: "tool" | "edit" | "neutral";
  children: ReactNode;
  scrollMaxHeight?: string;
};

export function CollapsiblePanel({
  title,
  meta,
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  variant = "neutral",
  children,
  scrollMaxHeight = "280px",
}: Props) {
  const [openInternal, setOpenInternal] = useState(defaultOpen);
  const open = openProp ?? openInternal;
  const setOpen = onOpenChange ?? setOpenInternal;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn(
        "rounded-lg border border-chrome-subtle bg-card/40 text-card-foreground shadow-none",
        variant === "edit" && "border-l-[3px] border-l-teal-500/45 border-teal-500/20",
        variant === "tool" && "border-chrome-subtle",
      )}
    >
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-accent/50 rounded-t-lg transition-colors">
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden
        />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{title}</div>
        {meta ? <span className="shrink-0 text-xs text-muted-foreground">{meta}</span> : null}
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
        <ScrollArea className="w-full" style={{ maxHeight: scrollMaxHeight }}>
          <div className="px-3 pb-3 pt-0">{children}</div>
        </ScrollArea>
      </CollapsibleContent>
    </Collapsible>
  );
}