import { useState } from "react";
import type { WebSource } from "../hooks/useBridge";
import { cn } from "../lib/utils";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** One entry per site, in first-seen order. */
export function uniqueSites(sources: WebSource[]): { host: string; url: string; title: string }[] {
  const seen = new Set<string>();
  const out: { host: string; url: string; title: string }[] = [];
  for (const s of sources) {
    const host = hostOf(s.url);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    out.push({ host, url: s.url, title: s.title });
  }
  return out;
}

function SiteIcon({ host, url, title, size }: { host: string; url: string; title: string; size: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title={title ? `${title} — ${host}` : host}
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-background bg-muted ring-1 ring-border/60 transition-transform hover:z-10 hover:scale-110"
      style={{ width: size, height: size }}
    >
      {failed ? (
        <span className="text-[0.6rem] font-semibold uppercase text-muted-foreground">{host[0]}</span>
      ) : (
        <img
          src={`https://icons.duckduckgo.com/ip3/${host}.ico`}
          alt=""
          width={size - 6}
          height={size - 6}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </a>
  );
}

/** Overlapping site icons (like Claude / Gemini) for the sites web search used. */
export function SourceIcons({
  sources,
  max = 5,
  size = 20,
  label,
  className,
}: {
  sources: WebSource[];
  max?: number;
  size?: number;
  /** Text after the icons; default "N sites". Pass "" for icons only. */
  label?: string;
  className?: string;
}) {
  const sites = uniqueSites(sources);
  if (!sites.length) return null;
  const shown = sites.slice(0, max);
  const extra = sites.length - shown.length;
  const text = label ?? `${sites.length} ${sites.length === 1 ? "site" : "sites"}`;
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="inline-flex items-center -space-x-1.5">
        {shown.map((s) => (
          <SiteIcon key={s.host} host={s.host} url={s.url} title={s.title} size={size} />
        ))}
        {extra > 0 && (
          <span
            className="inline-flex shrink-0 items-center justify-center rounded-full border border-background bg-muted text-[0.6rem] font-medium text-muted-foreground ring-1 ring-border/60"
            style={{ width: size, height: size }}
            title={sites.slice(max).map((s) => s.host).join(", ")}
          >
            +{extra}
          </span>
        )}
      </span>
      {text ? <span className="text-xs text-muted-foreground">{text}</span> : null}
    </span>
  );
}
