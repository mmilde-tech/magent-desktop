export function isLmConnectionError(text: string): boolean {
  return /urlopen|winerror 10061|actively refused|connection refused|econnrefused|cannot reach|lm studio|llama-server|127\.0\.0\.1:8080/i.test(
    text,
  );
}

export function errorBannerHint(text: string, bridgeConnected: boolean): string {
  if (isLmConnectionError(text)) {
    return bridgeConnected
      ? "The Python bridge (port 18742) is fine. Start llama-server or LM Studio with a model on http://127.0.0.1:8080 — same as terminal magent — then pick a project folder (e.g. C:\\projects\\my-site) and try again."
      : "Start llama-server or LM Studio on port 8080, and ensure the mAgent bridge is running.";
  }
  if (text.startsWith("Connecting") || text.startsWith("Cannot reach")) {
    return "Waiting for the local bridge on port 18742…";
  }
  return "Bridge = Python on port 18742. Fix: in the magent-desktop folder run powershell -ExecutionPolicy Bypass -File scripts\\setup.ps1, then restart mAgent Desktop.";
}