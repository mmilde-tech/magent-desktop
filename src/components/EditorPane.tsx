import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { useEffect, useState } from "react";
import { bridgeFetch } from "../lib/bridgeClient";

loader.config({ monaco });
import { Button } from "./ui/button";
import { X } from "lucide-react";

type Props = {
  open: boolean;
  filePath: string | null;
  workspace: string;
  onClose: () => void;
};

export function EditorPane({ open, filePath, workspace, onClose }: Props) {
  const [content, setContent] = useState("");
  const [language, setLanguage] = useState("plaintext");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !filePath) {
      setContent("");
      setError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const base = await window.magentDesktop.getBridgeHttp();
        const res = await bridgeFetch(
          `${base}/api/workspace/file?path=${encodeURIComponent(filePath)}`,
        );
        const data = await res.json();
        if (cancelled) return;
        if (data.error) {
          setError(data.error);
          setContent("");
          return;
        }
        setContent(data.content || "");
        setLanguage(data.language || "plaintext");
      } catch {
        if (!cancelled) setError("Failed to load file");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, filePath, workspace]);

  if (!open) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card/30">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-mono text-xs" title={filePath || ""}>
          {filePath || "No file"}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <X className="mr-1 h-3.5 w-3.5" />
          Close
        </Button>
      </header>
      {loading && <p className="px-3 py-2 text-xs text-muted-foreground">Loading…</p>}
      {error && <p className="px-3 py-2 text-xs text-destructive">{error}</p>}
      <div className="min-h-0 flex-1">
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
      </div>
      <p className="shrink-0 border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground">
        Read-only peek — agent edits via tools; use your IDE for manual edits.
      </p>
    </div>
  );
}