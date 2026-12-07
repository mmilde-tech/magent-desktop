/** Mirror core/llm_stream_stats.py display helpers for bridge `progress` payloads. */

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

export function isLiveStatusHint(hint: string): boolean {
  return (
    hint.startsWith("Reading prompt") ||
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
      ? ` · ctx ~${contextTokensEst >= 1000 ? `${(contextTokensEst / 1000).toFixed(1)}k` : contextTokensEst} tok`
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
  if (hint.startsWith("Reading prompt")) {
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
  const fmt = (n: number) => {
    if (n < 1000) return String(n);
    return `${(n / 1000).toFixed(1)}k`;
  };
  const label =
    row.llm_calls === 0
      ? "In 0 · Out 0"
      : `In ${tilde}${fmt(row.prompt_in)} · Out ${tilde}${fmt(row.completion_out)} · ${row.llm_calls} call${row.llm_calls === 1 ? "" : "s"}`;
  return { ...row, label };
}