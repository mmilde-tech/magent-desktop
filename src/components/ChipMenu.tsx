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
  onChange,
  onOpen,
}: Props) {
  const current = options.find((o) => o.id === value);
  const label = current?.label || (value ? value : placeholder);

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
          title={title}
          className={cn("h-8 max-w-[200px] justify-between font-normal", className)}
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[--radix-dropdown-menu-trigger-width] min-w-[12rem]">
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.id}
            checked={o.id === value}
            onCheckedChange={() => onChange(o.id)}
          >
            <span>{o.label}</span>
            {o.hint ? <span className="text-xs text-muted-foreground">{o.hint}</span> : null}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}