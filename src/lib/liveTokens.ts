/** Mirror core/llm_stream_stats.py display helpers for bridge `progress` payloads. */

/** Human-readable token counts (42, 2.4k, 1.03M — not 1029.9k). */
export function formatTokenCount(n: number): string {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v < 1000) return String(v);
  if (v < 1_000_000) return `${(v / 1000).toFixed(1)}k`;
  if (v < 1_000_000_000) {
    const m = v / 1_000_000;
    if (m >= 100) return `${Math.round(m)}M`;
    if (m >= 10) return `${m.toFixed(1)}M`;
    let text = `${m.toFixed(2)}M`;
    if (text.endsWith("0M")) text = `${m.toFixed(1)}M`;
    return text;
  }
  let b = `${(v / 1_000_000_000).toFixed(2)}B`;
  b = b.replace(/\.?0+B$/, "B");
  return b;
}

export type LiveProgress = {
  prompt_total?: number | null;
  prompt_processed?: number | null;
  prompt_tokens?: number | null;
  prompt_est?: number;
  completion_tokens?: number | null;
  completion_est?: number;
  elapsed_sec?: number;
  tokens_per_sec?: number | null;
  status_suffix?: string;
  prompt_hint?: string | null;
};

/** Core's reasoning counter ("Thinking… ~926 tok · 295s") — not reply text starting with "Thinking". */
function isThinkingHint(hint: string): boolean {
  return /^Thinking… ~\S+ tok\b/.test(hint);
}

export function isLiveStatusHint(hint: string): boolean {
  return (
    hint.startsWith("Reading prompt") ||
    isThinkingHint(hint) ||
    hint.startsWith("Preparing tool") ||
    hint.startsWith("Structured tools") ||
    hint.startsWith("Large write_file") ||
    hint === "Complete" ||
    hint.startsWith("Waiting")
  );
}

export function livePreviewTargetsStream(hint: string): boolean {
  if (!hint.trim()) return false;
  return !isLiveStatusHint(hint);
}

/** Primary line under the mAgent badge (CLI-style). */
export function formatWaitTickLine(step: number, elapsedSec: number, contextTokensEst = 0): string {
  const ctxNote =
    contextTokensEst > 0
      ? ` · ctx ~${formatTokenCount(contextTokensEst)} tok`
      : "";
  return `Step ${step}: waiting for model · ${elapsedSec}s${ctxNote}`;
}

/** True while the LM has not started output yet (prompt / queue wait only). */
export function isModelWaitActivity(activity: string | null | undefined): boolean {
  const a = activity?.trim() || "";
  if (!a) return true;
  if (/^Step \d+: waiting for model/i.test(a)) return true;
  if (/^Reading prompt/i.test(a)) return true;
  return false;
}

/** Parse "Reading prompt 45% …" for a thin determinate bar. */
export function promptReadPercent(hint: string | null | undefined): number | null {
  if (!hint) return null;
  const m = hint.match(/Reading prompt\s+(\d+)%/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
}

export function formatLiveActivityLine(hint: string, progress?: LiveProgress | null): string {
  const suffix = progress?.status_suffix?.trim();
  // These already carry their own counts and time.
  if (hint.startsWith("Reading prompt") || isThinkingHint(hint)) {
    return hint;
  }
  if (suffix && !hint.includes(suffix)) {
    return `${hint} · ${suffix}`;
  }
  return hint;
}

export type SessionTokenTotals = {
  prompt_in: number;
  completion_out: number;
  llm_calls: number;
  uses_estimates: boolean;
  label: string;
};

export function formatSessionTokens(row: {
  prompt_in: number;
  completion_out: number;
  llm_calls: number;
  uses_estimates: boolean;
}): SessionTokenTotals {
  const tilde = row.uses_estimates ? "~" : "";
  const label =
    row.llm_calls === 0
      ? "In 0 · Out 0"
      : `In ${tilde}${formatTokenCount(row.prompt_in)} · Out ${tilde}${formatTokenCount(row.completion_out)} · ${row.llm_calls} call${row.llm_calls === 1 ? "" : "s"}`;
  return { ...row, label };
}