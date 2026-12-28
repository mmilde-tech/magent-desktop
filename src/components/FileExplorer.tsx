import { useCallback, useEffect, useState } from "react";
import { ChevronRight, File, Folder, FolderOpen, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";
import { cn } from "../lib/utils";
import { bridgeFetch } from "../lib/bridgeClient";

export type TreeNode = {
  path: string;
  name: string;
  kind: "file" | "dir";
  depth: number;
};

type Props = {
  ready: boolean;
  workspace: string;
  onOpenFile: (path: string) => void;
  /** Header-only view: the tree is hidden (sidebar files section collapsed). */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

export function FileExplorer({ ready, workspace, onOpenFile, collapsed = false, onToggleCollapsed }: Props) {
  const [nodes, setNodes] = useState<TreeNode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["."]));

  const loadTree = useCallback(async () => {
    if (collapsed) return;
    if (!ready || !workspace.trim()) {
      setNodes([]);
      setError(null);
      return;
    }
    try {
      const base = await window.magentDesktop.getBridgeHttp();
      const res = await bridgeFetch(`${base}/api/workspace/tree`);
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      setNodes(data.nodes || []);
      setError(null);
    } catch {
      setError("Could not load files");
    }
  }, [ready, workspace, collapsed]);

  useEffect(() => {
    setExpanded(new Set(["."]));
  }, [workspace]);

  useEffect(() => {
    loadTree();
    const t = setInterval(loadTree, 15000);
    return () => clearInterval(t);
  }, [loadTree]);

  const dirs = nodes.filter((n) => n.kind === "dir");
  const topFiles = nodes.filter((n) => n.kind === "file" && !n.path.includes("/"));
  const topDirs = dirs.filter((d) => !d.path.includes("/"));

  const toggleDir = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const childDirs = (parent: string) =>
    dirs.filter((d) => {
      if (parent === ".") return d.path.includes("/") === false && d.path !== ".";
      const rest = d.path.slice(parent.length + 1);
      return d.path.startsWith(parent + "/") && rest && !rest.includes("/");
    });

  const childFiles = (parent: string) =>
    nodes.filter((n) => {
      if (n.kind !== "file") return false;
      if (parent === ".") return !n.path.includes("/");
      const rest = n.path.slice(parent.length + 1);
      return n.path.startsWith(parent + "/") && rest && !rest.includes("/");
    });

  const renderDir = (dir: TreeNode, depth: number) => {
    const open = expanded.has(dir.path);
    return (
      <div key={dir.path}>
        <Button
          type="button"
          variant="ghost"
          className="h-7 w-full justify-start gap-1 px-2 font-normal"
          style={{ paddingLeft: 8 + depth * 12 }}
          onClick={() => toggleDir(dir.path)}
        >
          <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-90")} />
          <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{dir.name}</span>
        </Button>
        {open && (
          <div>
            {childDirs(dir.path).map((d) => renderDir(d, depth + 1))}
            {childFiles(dir.path).map((f) => (
              <Button
                key={f.path}
                type="button"
                variant="ghost"
                className="h-7 w-full justify-start gap-1.5 px-2 font-normal"
                style={{ paddingLeft: 20 + depth * 12 }}
                onClick={() => onOpenFile(f.path)}
              >
                <File className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{f.name}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const openInExplorer = async () => {
    if (!workspace.trim()) return;
    const err = await window.magentDesktop.openFolder(workspace);
    if (err) setError(`Could not open folder: ${err}`);
  };

  return (
    <div className={cn("flex min-h-0 flex-col gap-1", !collapsed && "flex-1")}>
      <div className="flex items-center gap-0.5 px-1">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1 rounded-sm py-1 text-left text-muted-foreground hover:text-foreground"
          onClick={onToggleCollapsed}
          title={collapsed ? "Show files" : "Hide files"}
          aria-expanded={!collapsed}
        >
          <ChevronRight className={cn("h-3 w-3 shrink-0 transition-transform", !collapsed && "rotate-90")} />
          <span className="text-[10px] font-medium uppercase tracking-wider">Files</span>
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          onClick={openInExplorer}
          title="Open folder in Explorer"
          aria-label="Open folder in Explorer"
          disabled={!workspace.trim()}
        >
          <FolderOpen className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          onClick={loadTree}
          title="Refresh"
          aria-label="Refresh files"
          disabled={!ready || collapsed}
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
      </div>
      {error && <p className="px-1 text-xs text-destructive">{error}</p>}
      {collapsed ? null : (
        <>
          {!ready && <p className="px-1 text-xs text-muted-foreground">Connect a workspace</p>}
          <ScrollArea className="scrollbar-shadcn min-h-0 flex-1 pr-2">
            <div className="pb-2">
              {topFiles.map((f) => (
                <Button
                  key={f.path}
                  type="button"
                  variant="ghost"
                  className="h-7 w-full justify-start gap-1.5 px-2 font-normal"
                  onClick={() => onOpenFile(f.path)}
                >
                  <File className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{f.name}</span>
                </Button>
              ))}
              {topDirs.map((d) => renderDir(d, 0))}
            </div>
          </ScrollArea>
        </>
      )}
    </div>
  );
}