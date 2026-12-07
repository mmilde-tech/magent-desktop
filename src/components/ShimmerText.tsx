import type { ReactNode } from "react";
import { cn } from "../lib/utils";

type Props = {
  children: ReactNode;
  className?: string;
  active?: boolean;
  as?: "p" | "span";
};

/**
 * Highlight swept along glyph shapes (stacked duplicate text + background-clip).
 * Grid lives on an inner span so outer `display:block` does not break clipping.
 */
export function ShimmerText({ children, className, active = true, as: Tag = "span" }: Props) {
  if (!active) {
    return <Tag className={className}>{children}</Tag>;
  }

  const clip = (
    <span className="shimmer-clip max-w-full">
      <span className="shimmer-clip-base">{children}</span>
      <span className="shimmer-clip-glow" aria-hidden>
        {children}
      </span>
    </span>
  );

  if (Tag === "span") {
    return <span className={cn(className, "max-w-full")}>{clip}</span>;
  }

  return <p className={className}>{clip}</p>;
}