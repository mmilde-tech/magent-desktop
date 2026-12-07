import { cn } from "../lib/utils";

type Props = {
  active?: boolean;
  className?: string;
  /** When set (0–100), show determinate fill; otherwise indeterminate sweep. */
  percent?: number | null;
};

export function GentleProgressBar({ active = true, className, percent = null }: Props) {
  if (!active) return null;

  const determinate =
    percent != null && Number.isFinite(percent) && percent >= 0 && percent <= 100;

  return (
    <div
      className={cn("magent-progress-bar", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={determinate ? Math.round(percent) : undefined}
      aria-label={determinate ? `Model loading ${Math.round(percent)}%` : "Model working"}
    >
      {determinate ? (
        <div className="magent-progress-fill" style={{ width: `${percent}%` }} />
      ) : (
        <div className="magent-progress-indeterminate" />
      )}
    </div>
  );
}