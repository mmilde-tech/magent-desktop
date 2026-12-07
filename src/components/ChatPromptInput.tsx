import { useCallback, useEffect, useRef } from "react";
import { cn } from "../lib/utils";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
};

export function ChatPromptInput({
  value,
  onChange,
  onSubmit,
  disabled,
  placeholder,
  className,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
  }, []);

  useEffect(() => {
    resize();
  }, [value, resize]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled) onSubmit();
    }
  };

  return (
    <textarea
      ref={ref}
      rows={1}
      spellCheck
      lang={typeof navigator !== "undefined" ? navigator.language : "en"}
      autoCorrect="on"
      autoCapitalize="sentences"
      data-gramm="false"
      data-enable-grammarly="false"
      className={cn(
        "min-h-9 max-h-48 w-full resize-none border-0 bg-transparent py-2 text-sm leading-relaxed shadow-none",
        "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-0",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      onInput={resize}
      aria-label="Message mAgent"
      title="Right-click a misspelled word for spelling suggestions"
    />
  );
}