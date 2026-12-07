import { cn } from "../lib/utils";

/** Google Material Symbols Outlined (see index.html font link). */
export function MaterialSymbol({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span className={cn("material-symbols-outlined select-none leading-none", className)} aria-hidden>
      {name}
    </span>
  );
}