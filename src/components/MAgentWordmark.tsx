import { cn } from "../lib/utils";

const brandM = "text-[hsl(217,91%,60%)]";

type Props = {
  className?: string;
  /** Badge-sized label in transcript */
  size?: "badge" | "sm" | "md" | "lg";
};

const sizeClass: Record<NonNullable<Props["size"]>, string> = {
  badge: "text-[11px] font-semibold",
  sm: "text-sm font-semibold",
  md: "text-base font-semibold",
  lg: "text-xl font-semibold tracking-tight",
};

/** mAgent — blue “m”, neutral “Agent”. */
export function MAgentWordmark({ className, size = "sm" }: Props) {
  return (
    <span className={cn("inline-flex items-baseline whitespace-nowrap normal-case", sizeClass[size], className)}>
      <span className={brandM}>m</span>
      <span>Agent</span>
    </span>
  );
}