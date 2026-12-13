import { ChevronDown } from "lucide-react";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { cn } from "../lib/utils";

export type ChipOption = { id: string; label: string; hint?: string };

type Props = {
  value: string;
  options: ChipOption[];
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  className?: string;
  /** Wider menu with full multi-line labels (model picker). */
  variant?: "default" | "model";
  onChange: (id: string) => void;
  onOpen?: () => void;
};

export function ChipMenu({
  value,
  options,
  disabled,
  placeholder = "Choose…",
  title,
  className = "",
  variant = "default",
  onChange,
  onOpen,
}: Props) {
  const isModel = variant === "model";
  const current = options.find((o) => o.id === value);
  const label = current?.label || (value ? value : placeholder);
  const triggerTitle = title || (isModel ? label : undefined);

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) onOpen?.();
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          title={triggerTitle}
          className={cn(
            "h-8 justify-between font-normal",
            isModel ? "max-w-[min(100%,22rem)] text-xs" : "max-w-[200px]",
            disabled && "opacity-50",
            className,
          )}
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={cn(
          isModel
            ? "min-w-[min(34rem,92vw)] max-w-[36rem]"
            : "w-[--radix-dropdown-menu-trigger-width] min-w-[12rem]",
        )}
      >
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.id}
            checked={o.id === value}
            onCheckedChange={() => onChange(o.id)}
            className={cn(
              isModel && "flex-col items-start gap-0.5 py-2 pl-8 pr-3 text-xs leading-snug",
            )}
          >
            <span className={cn(isModel && "whitespace-normal break-all")}>{o.label}</span>
            {o.hint ? (
              <span className={cn("text-muted-foreground", isModel ? "text-[0.65rem]" : "text-xs")}>
                {o.hint}
              </span>
            ) : null}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}