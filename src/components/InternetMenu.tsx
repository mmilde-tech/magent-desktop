import { Globe, Lock, ShieldQuestion } from "lucide-react";
import type { InternetMode, InternetState } from "../hooks/useBridge";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

export const INTERNET_OPTIONS: { mode: InternetMode; label: string; hint: string }[] = [
  { mode: "off", label: "Off — private", hint: "Nothing goes online. No web search, no git push/pull, no cloud models." },
  { mode: "ask", label: "Ask first", hint: "Shows each search, page, push or download and waits for you." },
  { mode: "on", label: "On", hint: "Searches and git fetch/pull run freely. Push and installs still ask." },
];

export function InternetIcon({ mode, className }: { mode: InternetMode; className?: string }) {
  if (mode === "off") return <Lock className={className} />;
  if (mode === "on") return <Globe className={className} />;
  return <ShieldQuestion className={className} />;
}

const TONE: Record<InternetMode, string> = {
  off: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300 hover:bg-emerald-400/15",
  ask: "text-muted-foreground",
  on: "border-amber-400/50 bg-amber-400/10 text-amber-300 hover:bg-amber-400/15",
};

/** Header button: shows the internet switch at all times; the menu changes it (applies at once, saved). */
export function InternetMenu({
  internet,
  disabled,
  onSet,
  onShowLog,
}: {
  internet: InternetState;
  disabled?: boolean;
  onSet: (mode: InternetMode) => void;
  onShowLog: () => void;
}) {
  if (!internet.available) return null;
  const current = INTERNET_OPTIONS.find((o) => o.mode === internet.mode) ?? INTERNET_OPTIONS[1];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          title={`Internet: ${current.label}. ${current.hint}`}
          aria-label={`Internet: ${current.label}`}
          className={cn("h-8 gap-1.5 font-normal", TONE[internet.mode])}
        >
          <InternetIcon mode={internet.mode} className="h-3.5 w-3.5" />
          <span className="text-xs">{internet.mode === "off" ? "Private" : internet.mode === "on" ? "Online" : "Ask"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Internet</DropdownMenuLabel>
        {INTERNET_OPTIONS.map((o) => (
          <DropdownMenuItem key={o.mode} onSelect={() => onSet(o.mode)}>
            <span className="flex items-center gap-2 font-medium">
              <InternetIcon mode={o.mode} className="h-3.5 w-3.5" />
              {o.label}
              {o.mode === internet.mode ? <span className="text-xs text-muted-foreground">· current</span> : null}
            </span>
            <span className="text-xs text-muted-foreground">{o.hint}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onShowLog}>
          <span className="text-xs">Activity log…</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
