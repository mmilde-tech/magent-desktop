import Editor, { DiffEditor, loader, type DiffOnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { useCallback, useEffect, useState } from "react";
import { bridgeFetch } from "../lib/bridgeClient";

loader.config({ monaco });
import { Button } from "./ui/button";
import { X } from "lucide-react";
import { cn } from "../lib/utils";

type Props = {
  open: boolean;
  filePath: string | null;
  workspace: string;
  /** Changes when the agent edits this file; triggers a reload. */
  revision?: number;
  onClose: () => void;
};

type DiffStats = { added: number; removed: number };

export function EditorPane({ open, filePath, workspace, revision = 0, onClose }: Props) {
  const [content, setContent] = useState("");
  /** File content before the agent's first edit this session (null = unchanged). */
  const [original, setOriginal] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [showChanges, setShowChanges] = useState(true);
  const [stats, setStats] = useState<DiffStats | null>(null);
  const [language, setLanguage] = useState("plaintext");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !filePath) {
      setContent("");
      setOriginal(null);
      setError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const base = await window.magentDesktop.getBridgeHttp();
        const q = encodeURIComponent(filePath);
        const [res, changesRes] = await Promise.all([
          bridgeFetch(`${base}/api/workspace/file?path=${q}`),
          bridgeFetch(`${base}/api/workspace/file-changes?path=${q}`).catch(() => null),
        ]);
        const data = await res.json();
        const changes = changesRes ? await changesRes.json().catch(() => null) : null;
        if (cancelled) return;
        if (data.error) {
          setError(data.error);
          setContent("");
          setOriginal(null);
          return;
        }
        const text = data.content || "";
        setContent(text);
        setLanguage(data.language || "plaintext");
        const orig =
          changes && !changes.error && typeof changes.original === "string" ? changes.original : null;
        setOriginal(orig !== null && orig !== text ? orig : null);
        setCreated(Boolean(changes?.created));
      } catch {
        if (!cancelled) setError("Failed to load file");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, filePath, workspace, revision]);

  useEffect(() => {
    setShowChanges(true);
    setStats(null);
  }, [filePath]);

  const onDiffMount = useCallback<DiffOnMount>((editor) => {
    const update = () => {
      const changes = editor.getLineChanges() || [];
      let added = 0;
      let removed = 0;
      for (const c of changes) {
        if (c.modifiedEndLineNumber > 0) added += c.modifiedEndLineNumber - c.modifiedStartLineNumber + 1;
        if (c.originalEndLineNumber > 0) removed += c.originalEndLineNumber - c.originalStartLineNumber + 1;
      }
      setStats({ added, removed });
    };
    editor.onDidUpdateDiff(update);
    update();
  }, []);

  const hasChanges = original !== null;
  const diffMode = hasChanges && showChanges;

  if (!open) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card/30">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-mono text-xs" title={filePath || ""}>
          {filePath || "No file"}
        </span>
        {hasChanges ? (
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[11px] text-muted-foreground" title="Changed by the agent in this session">
              {created ? "New file" : "Changed"}
              {stats ? (
                <>
                  {" "}
                  <span className="text-emerald-400">+{stats.added}</span>{" "}
                  <span className="text-red-400">−{stats.removed}</span>
                </>
              ) : null}
            </span>
            <div className="flex overflow-hidden rounded-md border border-border text-[11px]">
              {(["Changes", "File"] as const).map((label) => {
                const active = (label === "Changes") === showChanges;
                return (
                  <button
                    key={label}
                    type="button"
                    className={cn(
                      "px-2 py-0.5",
                      active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setShowChanges(label === "Changes")}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <X className="mr-1 h-3.5 w-3.5" />
          Close
        </Button>
      </header>
      {loading && !content && <p className="px-3 py-2 text-xs text-muted-foreground">Loading…</p>}
      {error && <p className="px-3 py-2 text-xs text-destructive">{error}</p>}
      <div className="min-h-0 flex-1">
        {diffMode ? (
          <DiffEditor
            height="100%"
            language={language}
            original={original ?? ""}
            modified={content}
            theme="vs-dark"
            onMount={onDiffMount}
            options={{
              readOnly: true,
              originalEditable: false,
              renderSideBySide: false,
              renderOverviewRuler: true,
              minimap: { enabled: false },
              fontSize: 13,
              scrollBeyondLastLine: false,
              wordWrap: "on",
            }}
          />
        ) : (
          <Editor
            height="100%"
            language={language}
            value={content}
            theme="vs-dark"
            options={{
              readOnly: true,
              minimap: { enabled: false },
              fontSize: 13,
              scrollBeyondLastLine: false,
              wordWrap: "on",
            }}
          />
        )}
      </div>
      <p className="shrink-0 border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground">
        Read-only peek — agent edits via tools; use your IDE for manual edits.
      </p>
    </div>
  );
}