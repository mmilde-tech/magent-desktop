import { cn } from "../../lib/utils";

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <label className="relative inline-flex shrink-0 cursor-pointer items-center">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        className={cn(
          "h-5 w-9 rounded-full bg-white/[0.14] transition-colors duration-150 peer-checked:bg-[#3b82f6] peer-focus-visible:ring-2 peer-focus-visible:ring-[#3b82f6]/40 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
          "after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_2px_rgba(0,0,0,0.35)] after:transition-transform after:duration-150 peer-checked:after:translate-x-4",
        )}
      />
    </label>
  );
}
