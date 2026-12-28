import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ImperativePanelHandle } from "react-resizable-panels";
import { ChatTranscript } from "./components/ChatTranscript";
import { GentleProgressBar } from "./components/GentleProgressBar";
import { EditorPane } from "./components/EditorPane";
import { FileExplorer } from "./components/FileExplorer";
import { MAgentWordmark } from "./components/MAgentWordmark";
import { SessionStatsCluster } from "./components/SessionContextMeter";
import { SessionsSidebar } from "./components/SessionsSidebar";
import { InternetMenu } from "./components/InternetMenu";
import { SettingsPanel } from "./components/SettingsPanel";
import { SetupBanner } from "./components/SetupBanner";
import { ChipMenu } from "./components/ChipMenu";
import { BusyPromptDialog } from "./components/BusyPromptDialog";
import { SetupDialog } from "./components/SetupDialog";
import { SlashPalette, useSlashPaletteHotkey } from "./components/SlashPalette";
import { useBridge } from "./hooks/useBridge";
import { useChatScroll } from "./hooks/useChatScroll";
import { errorBannerHint } from "./lib/errors";
import { promptReadPercent } from "./lib/liveTokens";
import { cn } from "./lib/utils";
import { Alert, AlertDescription, AlertTitle } from "./components/ui/alert";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "./components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { ChatPromptInput } from "./components/ChatPromptInput";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./components/ui/resizable";
import { Separator } from "./components/ui/separator";
import { ChevronDown, Command, Paperclip, Send, Settings, Square } from "lucide-react";

const QUICK_ACTIONS = [
  {
    title: "Summarize this folder",
    subtitle: "What is in here and what stands out",
    prompt: "Summarize this workspace: structure, tech stack, and anything notable.",
  },
  {
    title: "Write code",
    subtitle: "Build, fix, or explain a script",
    prompt: "Help me implement a small change in this project.",
  },
  {
    title: "Make a video",
    subtitle: "Plan media or assets",
    prompt: "Help me plan a short demo video for this project.",
  },
  {
    title: "Plan a task",
    subtitle: "Outline before editing",
    prompt: "/plan What should we tackle first in this repo?",
  },
];

const MODES = [
  { id: "act", label: "Agent" },
  { id: "ask", label: "Ask" },
  { id: "plan", label: "Plan" },
];

const PERMS = [
  { id: "read_only", label: "Read only" },
  { id: "edit", label: "Edit" },
  { id: "full", label: "Full" },
  { id: "autonomous", label: "Autonomous", badge: "no prompts", tone: "warn" as const },
];

const AUTONOMOUS_WARNING =
  "Autonomous mode — mAgent will not ask for permission anymore.\n\n" +
  "Inside this workspace it edits and deletes files, runs shell commands, installs project-local " +
  "packages and runs tests without asking.\n\n" +
  "Refused automatically: .env / .git / MCP config, anything outside the workspace, git push, " +
  "sudo, global installs and commands that could leak secrets.\n\n" +
  "Use it for unattended runs on a project you have backed up or committed. Switch on?";

function confirmPermissionChange(id: string): boolean {
  return id !== "autonomous" || window.confirm(AUTONOMOUS_WARNING);
}

function modelDisplayName(id: string) {
  return id.split("/").pop() || id;
}

const FILES_COLLAPSED_KEY = "magent-desktop-files-collapsed";

export default function App() {
  const bridge = useBridge();
  const {
    connected,
    ready,
    sessionState,
    items,
    liveStream,
    liveActivity,
    liveSources,
    livePlan,
    sessionTokens,
    contextMemory,
    sessions,
    models,
    settings,
    confirm,
    busy,
    queueDepth,
    modelLoadBarActive,
    bridgeError,
    lmError,
    setup,
    runSetup,
    dismissSetup,
    initWorkspace,
    chat,
    cancel,
    respondConfirm,
    refreshSessions,
    loadSettings,
    setSetting,
    resetSettings,
    mcp,
    mcpRequest,
    providers,
    loadProviders,
    switchProvider,
    declineProviderConsent,
    testProvider,
    internet,
    loadInternet,
    setInternetMode,
    clearInternetLog,
    refreshModels,
    setModel,
    setMode,
    setPermission,
    newSession,
    attachImage,
    clearAttachments,
    deleteSession,
    deleteAllSessions,
  } = bridge;

  const [workspace, setWorkspace] = useState("");
  const [draft, setDraft] = useState("");
  const [busyPromptText, setBusyPromptText] = useState<string | null>(null);
  const [showHome, setShowHome] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<string | undefined>(undefined);
  const bridgeConnecting = !connected && Boolean(bridgeError?.startsWith("Connecting"));
  const bridgeStatusTitle = connected
    ? "Bridge connected (local Python on port 18742)"
    : bridgeConnecting
      ? "Connecting to local bridge…"
      : bridgeError || "Bridge offline — Python bridge not connected. Restart the app or run: powershell -ExecutionPolicy Bypass -File scripts\\Repair-Desktop.ps1";
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [filesCollapsed, setFilesCollapsed] = useState(
    () => localStorage.getItem(FILES_COLLAPSED_KEY) === "1",
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorFile, setEditorFile] = useState<string | null>(null);
  const [incognitoNext, setIncognitoNext] = useState(false);
  const lastSessionRequestRef = useRef("");
  const [pendingMode, setPendingMode] = useState("act");
  const [pendingPermission, setPendingPermission] = useState("edit");
  const [pendingModel, setPendingModel] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  const chatScrollRevision = useMemo(
    () => `${items.length}:${liveStream.length}:${busy}:${liveActivity ?? ""}`,
    [items.length, liveStream.length, busy, liveActivity],
  );
  const { handleScroll, scrollToBottom, pinToBottomForNewTurn, showJumpToBottom } = useChatScroll(
    logRef,
    chatScrollRevision,
  );
  const editorPanelRef = useRef<ImperativePanelHandle>(null);

  useSlashPaletteHotkey(() => setPaletteOpen(true));

  const editorVisible = editorOpen && Boolean(editorFile);

  useEffect(() => {
    const panel = editorPanelRef.current;
    if (!panel) return;
    if (editorVisible) {
      try {
        panel.expand(40);
      } catch {
        /* panel mount race */
      }
    } else {
      try {
        panel.collapse();
      } catch {
        /* ignore */
      }
    }
  }, [editorVisible, editorFile]);

  const toggleFilesCollapsed = useCallback(() => {
    setFilesCollapsed((v) => {
      const next = !v;
      localStorage.setItem(FILES_COLLAPSED_KEY, next ? "1" : "0");
      return next;
    });
  }, []);

  /** Bumps each time the agent reports an edit to the open file, so the peek reloads. */
  const editorFileRevision = useMemo(() => {
    if (!editorFile) return 0;
    const want = editorFile.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
    return items.filter(
      (it) =>
        it.kind === "edit_diff" &&
        it.path.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase() === want,
    ).length;
  }, [items, editorFile]);

  const mode = sessionState?.mode || pendingMode;
  const permission =
    mode === "ask"
      ? sessionState?.permission_after_ask || pendingPermission
      : sessionState?.permission || ready?.permission || pendingPermission;

  const modelOptions = (models.length
    ? models
    : ready
      ? [{ id: ready.model_id, loaded: true, current: true }]
      : []
  ).map((m) => ({
    id: m.id,
    label: modelDisplayName(m.id),
    hint: m.loaded ? "loaded" : undefined,
  }));

  const activeModelId = ready?.model_id || pendingModel || modelOptions[0]?.id || "";


  const modelProgressPercent = useMemo(
    () => (modelLoadBarActive ? promptReadPercent(liveActivity) : null),
    [modelLoadBarActive, liveActivity],
  );

  useEffect(() => {
    window.magentDesktop.defaultWorkspace().then((p) => setWorkspace(p));
  }, []);

  useEffect(() => {
    if (connected && ready) refreshModels();
  }, [connected, ready?.session_id, refreshModels]);

  useEffect(() => {
    if (connected && ready && !settings) loadSettings();
  }, [connected, ready?.session_id, settings, loadSettings]);

  useEffect(() => {
    if (bridgeError && !ready) {
      lastSessionRequestRef.current = "";
    }
  }, [bridgeError, ready]);

  const clearEditor = useCallback(() => {
    setEditorOpen(false);
    setEditorFile(null);
  }, []);

  const normWorkspace = useCallback(
    (p: string) => p.replace(/\\/g, "/").toLowerCase(),
    [],
  );

  const startSession = useCallback(
    (ws: string, resume?: string, incognito = incognitoNext) => {
      if (!ws) return;
      lastSessionRequestRef.current = normWorkspace(ws);
      initWorkspace(ws, resume, incognito, {
        model: pendingModel || undefined,
        mode: pendingMode,
        permission: pendingPermission,
      });
      setShowHome(false);
      if (!incognito) refreshSessions();
    },
    [initWorkspace, refreshSessions, incognitoNext, pendingModel, pendingMode, pendingPermission, normWorkspace],
  );

  const pickFolder = useCallback(async () => {
    const path = await window.magentDesktop.pickWorkspace();
    if (!path) return;
    setWorkspace(path);
    if (!connected) return;
    const live = ready?.workspace ? normWorkspace(ready.workspace) : "";
    if (live && normWorkspace(path) === live) return;
    clearEditor();
    startSession(path);
    setShowHome(true);
    setDraft("");
  }, [connected, ready?.workspace, normWorkspace, clearEditor, startSession]);

  useEffect(() => {
    if (ready?.workspace) {
      lastSessionRequestRef.current = normWorkspace(ready.workspace);
      refreshSessions();
    }
  }, [ready?.workspace, refreshSessions, normWorkspace]);

  useEffect(() => {
    if (!connected || !workspace.trim() || ready) return;
    const want = normWorkspace(workspace);
    if (lastSessionRequestRef.current === want) return;
    startSession(workspace);
  }, [connected, workspace, ready, normWorkspace, startSession]);

  const openFile = (path: string) => {
    setEditorFile(path);
    setEditorOpen(true);
  };

  const submitDraft = useCallback(() => {
    const text = draft.trim();
    if (!text && ready) return;
    if (!ready) {
      startSession(workspace);
      if (text) {
        setTimeout(() => chat(draft), 400);
        setDraft("");
      }
      return;
    }
    if (busy) {
      setBusyPromptText(text);
      setDraft("");
      return;
    }
    setShowHome(false);
    chat(draft);
    setDraft("");
    pinToBottomForNewTurn();
  }, [busy, draft, ready, workspace, startSession, chat, pinToBottomForNewTurn]);

  const MAX_QUEUED_PROMPTS = 3;

  const closeBusyPrompt = useCallback(() => setBusyPromptText(null), []);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitDraft();
  };

  const runQuickAction = (prompt: string) => {
    setDraft(prompt);
    if (!ready) {
      startSession(workspace);
      setTimeout(() => chat(prompt), 500);
    } else {
      chat(prompt);
    }
    setShowHome(false);
    setDraft("");
    pinToBottomForNewTurn();
  };

  const onPickImage = async () => {
    const path = await window.magentDesktop.pickImage();
    if (path) {
      if (!ready) startSession(workspace);
      setTimeout(() => attachImage(path), ready ? 0 : 400);
    }
  };

  return (
    <ResizablePanelGroup
      direction="horizontal"
      autoSaveId="magent-desktop-columns"
      className="h-screen w-full overflow-hidden bg-background text-foreground"
    >
      <ResizablePanel
        defaultSize={17}
        minSize={12}
        maxSize={32}
        className="flex min-h-0 min-w-0 flex-col border-r border-chrome bg-card/40 px-3 pb-3 pt-0"
      >
        <div className="flex shrink-0 flex-col">
          <div className="flex h-11 items-center gap-2 px-1">
            <MAgentWordmark size="md" />
            <div className="ml-auto flex shrink-0 items-center">
              <span
                className={cn(
                  "h-2 w-2 rounded-full ring-2 ring-card/80",
                  connected && "bg-emerald-500",
                  bridgeConnecting && "animate-pulse bg-amber-500",
                  !connected && !bridgeConnecting && "bg-red-500",
                )}
                title={bridgeStatusTitle}
                aria-label={connected ? "Bridge connected" : bridgeConnecting ? "Bridge connecting" : "Bridge offline"}
              />
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mb-3 mt-4 h-8 w-full border-chrome bg-transparent px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-muted/35 hover:text-foreground"
            onClick={() => {
              if (ready) newSession();
              setShowHome(true);
              setDraft("");
            }}
          >
            New chat
          </Button>
          <Separator className="bg-chrome-handle" />
        </div>

        <ResizablePanelGroup
          direction="vertical"
          autoSaveId="magent-desktop-sidebar-files"
          className="mt-2 min-h-0 flex-1"
        >
          <ResizablePanel id="sessions" order={1} defaultSize={58} minSize={22} className="flex min-h-0 flex-col">
            <SessionsSidebar
              sessions={sessions}
              ready={ready}
              workspaceFilter={ready?.workspace || ""}
              onOpenSession={(ws, id) => {
                setWorkspace(ws);
                clearEditor();
                startSession(ws, id);
                setShowHome(false);
              }}
              onDeleteSession={(id) => {
                deleteSession(id);
                if (ready?.session_id === id) {
                  setShowHome(true);
                  setDraft("");
                }
              }}
              onDeleteAllSessions={() => {
                if (ready?.workspace) deleteAllSessions(ready.workspace);
                setShowHome(true);
                setDraft("");
              }}
            />
          </ResizablePanel>
          {filesCollapsed ? null : (
            <>
              <ResizableHandle withHandle axis="horizontal" />
              <ResizablePanel
                id="files"
                order={2}
                defaultSize={42}
                minSize={18}
                maxSize={78}
                className="flex min-h-0 flex-col pt-1"
              >
                <FileExplorer
                  ready={!!ready?.workspace}
                  workspace={ready?.workspace || ""}
                  onOpenFile={openFile}
                  onToggleCollapsed={toggleFilesCollapsed}
                />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>

        {filesCollapsed ? (
          <div className="shrink-0 pt-2">
            <FileExplorer
              ready={!!ready?.workspace}
              workspace={ready?.workspace || ""}
              onOpenFile={openFile}
              collapsed
              onToggleCollapsed={toggleFilesCollapsed}
            />
          </div>
        ) : null}

        <div className="mt-2 shrink-0 border-t border-chrome pt-2">
          {ready ? (
            <SessionStatsCluster
              layout="sidebar"
              tokensLabel={sessionTokens?.label ?? "In 0 · Out 0"}
              context={contextMemory}
            />
          ) : null}
          <div className="space-y-0.5">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
              onClick={() => setPaletteOpen(true)}
            >
              <Command className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-left">Commands</span>
              <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/70">Ctrl+K</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="h-4 w-4 shrink-0 text-muted-foreground" />
              Settings
            </Button>
          </div>
        </div>
      </ResizablePanel>

      <ResizableHandle withHandle />

      <ResizablePanel defaultSize={83} minSize={45} className="flex min-h-0 min-w-0 flex-col">
        <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-chrome px-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Button
              variant="link"
              className="h-11 min-h-0 min-w-0 max-w-[min(38vw,20rem)] justify-start px-0 text-sm leading-none text-muted-foreground"
              onClick={pickFolder}
            >
              Working in{" "}
              <span className="ml-1 truncate font-medium text-foreground">
                {ready?.workspace || workspace || "— pick folder —"}
              </span>
            </Button>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant={incognitoNext || sessionState?.incognito ? "secondary" : "outline"}
              size="sm"
              title="Next session won't be saved to disk"
              onClick={() => setIncognitoNext((v) => !v)}
            >
              Incognito {sessionState?.incognito ? "on" : incognitoNext ? "next" : ""}
            </Button>
          </div>
        </header>

        <GentleProgressBar active={modelLoadBarActive} percent={modelProgressPercent} />

        <SetupBanner />

        {!ready && (lmError || bridgeError) && (
          <Alert
            variant={
              bridgeError &&
              !lmError &&
              (bridgeError.startsWith("Connecting") || bridgeError.startsWith("Cannot reach"))
                ? "warning"
                : "destructive"
            }
            className="mx-6 mt-4"
          >
            <AlertTitle>
              {lmError && connected ? "Model server not reachable" : "Connection issue"}
            </AlertTitle>
            <AlertDescription>
              <p className="font-mono text-xs">{lmError || bridgeError}</p>
              <p className="mt-2 text-sm">{errorBannerHint(lmError || bridgeError || "", connected)}</p>
            </AlertDescription>
          </Alert>
        )}

        <ResizablePanelGroup
          direction="horizontal"
          autoSaveId="magent-desktop-editor-chat"
          className="min-h-0 flex-1 overflow-hidden"
        >
          <ResizablePanel
            ref={editorPanelRef}
            defaultSize={0}
            minSize={22}
            maxSize={72}
            collapsible
            collapsedSize={0}
            className="flex min-h-0 min-w-0 flex-col"
          >
            {editorFile ? (
              <EditorPane
                open={editorOpen}
                filePath={editorFile}
                workspace={ready?.workspace || ""}
                revision={editorFileRevision}
                onClose={clearEditor}
              />
            ) : null}
          </ResizablePanel>

          {editorVisible ? <ResizableHandle withHandle /> : null}

          <ResizablePanel defaultSize={100} minSize={28} className="flex min-h-0 min-w-0 flex-col overflow-hidden">
            {showHome && items.length === 0 && (
              <div className="mx-auto w-full max-w-2xl shrink-0 px-6 py-10 text-center">
                <h1 className="text-2xl font-semibold tracking-tight">What should we work on?</h1>
                <p className="mt-2 text-muted-foreground">
                  Local coding agent — same core as terminal <code className="text-sm">magent</code>.
                </p>
                {!ready && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Choose a{" "}
                    <Button variant="link" className="h-auto p-0" onClick={pickFolder}>
                      project folder
                    </Button>{" "}
                    above, then send a message.
                  </p>
                )}
                <div className="mt-8 grid gap-3 sm:grid-cols-2">
                  {QUICK_ACTIONS.map((card) => (
                    <Card
                      key={card.title}
                      className="cursor-pointer border-chrome text-left shadow-none transition-colors hover:bg-accent/40"
                      onClick={() => runQuickAction(card.prompt)}
                    >
                      <CardHeader className="p-4">
                        <CardTitle className="text-base">{card.title}</CardTitle>
                        <CardDescription>{card.subtitle}</CardDescription>
                      </CardHeader>
                    </Card>
                  ))}
                </div>
              </div>
            )}
            <div className="relative min-h-0 flex flex-1 flex-col">
              <div
                className="scrollbar-shadcn min-h-0 w-full flex-1 overflow-y-auto px-6 pb-24 pt-4"
                ref={logRef}
                onScroll={handleScroll}
              >
              {ready && (ready.resumed || ready.priorLlmMessages > 0) && (
                <Alert className="mb-4 border-border/45 bg-muted/25">
                  <AlertTitle>Continuing a saved session</AlertTitle>
                  <AlertDescription className="text-sm text-muted-foreground">
                    {items.length === 0 ? (
                      <>
                        Model context has {ready.priorLlmMessages} saved message(s), but this log only replays
                        user/assistant text and tool labels — not full tool output. Send a short follow-up
                        (e.g. “continue where we left off”) or pick another session in the sidebar.
                      </>
                    ) : (
                      <>
                        The agent still has earlier messages in context (not only what you type next). For a
                        clean task, click{" "}
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto p-0 text-foreground"
                          onClick={() => {
                            newSession();
                            setShowHome(true);
                          }}
                        >
                          New chat
                        </Button>{" "}
                        before your prompt.
                      </>
                    )}
                  </AlertDescription>
                </Alert>
              )}
              <ChatTranscript
                items={items}
                liveStream={liveStream}
                liveActivity={liveActivity}
                liveSources={liveSources}
                livePlan={livePlan}
                busy={busy}
              />
              </div>
              {showJumpToBottom ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="absolute bottom-5 right-5 z-20 h-9 w-9 rounded-full border border-chrome bg-card/95 shadow-md backdrop-blur-sm hover:bg-accent/60"
                  title="Scroll to latest output"
                  aria-label="Scroll to latest output"
                  onClick={() => scrollToBottom("smooth")}
                >
                  <ChevronDown className="h-5 w-5" />
                </Button>
              ) : null}
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>

        <Dialog open={!!confirm}>
          <DialogContent
            className="flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden"
            showClose={false}
            onInteractOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => e.preventDefault()}
          >
            <DialogHeader className="min-h-0 min-w-0 flex-1">
              <DialogTitle className="break-words leading-snug">{confirm?.title}</DialogTitle>
              <DialogDescription asChild>
                <pre className="mt-2 max-h-[50vh] min-h-0 min-w-0 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-3 font-mono text-xs text-foreground [overflow-wrap:anywhere]">
                  {confirm?.body}
                </pre>
              </DialogDescription>
            </DialogHeader>
            <p className="shrink-0 text-xs text-muted-foreground">
              mAgent is waiting for your choice. Use Deny or Allow — clicking outside will not dismiss this prompt.
            </p>
            <DialogFooter className="shrink-0 flex-wrap gap-2 sm:space-x-0">
              <Button variant="outline" onClick={() => respondConfirm(false)}>
                Deny
              </Button>
              {confirm?.allow_always && (
                <Button variant="secondary" onClick={() => respondConfirm(true, true)}>
                  {confirm.allow_always_label || "Allow always"}
                </Button>
              )}
              <Button onClick={() => respondConfirm(true)}>Allow</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <footer className="shrink-0 border-t border-chrome bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
          <div className="flex w-full flex-wrap items-center gap-2 pb-2">
            <ChipMenu
              value={mode}
              options={MODES}
              disabled={!connected}
              title="PLAN = outline only, ASK = read-only tools, Agent = full tools"
              onChange={(id) => (ready ? setMode(id) : setPendingMode(id))}
            />
            <ChipMenu
              value={permission}
              options={PERMS}
              disabled={!connected}
              title={
                permission === "autonomous"
                  ? "AUTONOMOUS — no permission prompts; workspace actions run unattended, risky ones are refused"
                  : mode === "ask"
                    ? "Access level when you switch back to Agent mode"
                    : "Disk access: read only, edit files, full shell, or autonomous (no prompts)"
              }
              onChange={(id) => {
                if (!confirmPermissionChange(id)) return;
                if (ready) setPermission(id);
                else setPendingPermission(id);
              }}
            />
            {ready?.provider && (
              <span
                className={
                  "shrink-0 rounded-full border px-2 py-0.5 text-[11px] " +
                  (ready.provider.local
                    ? "border-border/50 text-muted-foreground"
                    : "border-amber-500/60 text-amber-600 dark:text-amber-400")
                }
                title={
                  ready.provider.local
                    ? "The model runs on this computer or your network"
                    : `Requests go to the cloud provider "${ready.provider.name}"`
                }
              >
                {ready.provider.local ? "local" : `\u2601 ${ready.provider.name}`}
              </span>
            )}
            <ChipMenu
              variant="model"
              className="model-select min-w-0 flex-1"
              value={activeModelId}
              options={modelOptions}
              placeholder={connected ? "No models — start llama-server" : "Bridge offline"}
              disabled={!connected || busy || modelOptions.length === 0}
              title={
                busy
                  ? "Wait for the current turn to finish before switching models"
                  : "Chat model on llama-server / LM Studio"
              }
              onOpen={() => refreshModels()}
              onChange={(id) => (ready ? setModel(id) : setPendingModel(id))}
            />
            <InternetMenu
              internet={internet}
              disabled={!connected}
              onSet={setInternetMode}
              onShowLog={() => {
                setSettingsTab("internet");
                setSettingsOpen(true);
              }}
            />
            {sessionState && sessionState.pending_images.length > 0 && (
              <Badge variant="secondary" className="gap-2">
                {sessionState.pending_images.length} image(s)
                <button type="button" className="text-muted-foreground hover:text-foreground" onClick={clearAttachments}>
                  ×
                </button>
              </Badge>
            )}
          </div>
          <form
            className="flex w-full items-end gap-2 rounded-xl border border-chrome bg-card/70 px-2 py-1.5 shadow-[inset_0_1px_0_0_hsl(var(--chrome)/0.06)]"
            onSubmit={onSubmit}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mb-0.5 shrink-0"
              title="Attach image"
              disabled={!connected}
              onClick={onPickImage}
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            <ChatPromptInput
              className="flex-1"
              placeholder={ready ? "Ask mAgent… (Shift+Enter for new line)" : "Pick a folder, then ask mAgent…"}
              value={draft}
              disabled={!connected}
              onChange={setDraft}
              onSubmit={submitDraft}
            />
            {busy ? (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="mb-0.5 shrink-0 border border-destructive/30 bg-destructive/15 text-destructive hover:bg-destructive/25"
                onClick={cancel}
                aria-label="Stop"
                title="Stop turn"
              >
                <Square className="h-4 w-4 fill-current" />
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="secondary"
              size="icon"
              className="mb-0.5 shrink-0 bg-primary text-primary-foreground hover:bg-[hsl(40,10%,90%)]"
              disabled={!connected || (!draft.trim() && !!ready)}
              aria-label={busy ? "Send while busy" : "Send"}
              title={busy ? "Queue or interrupt (Enter)" : "Send (Enter)"}
            >
              <Send className="h-4 w-4" />
            </Button>
            {queueDepth > 0 ? (
              <Badge variant="outline" className="mb-0.5 shrink-0 text-[10px] tabular-nums">
                {queueDepth} queued
              </Badge>
            ) : null}
          </form>
        </footer>
      </ResizablePanel>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          setSettingsTab(undefined);
        }}
        settings={settings}
        onLoad={loadSettings}
        onSet={setSetting}
        onReset={resetSettings}
        mcp={mcp}
        mcpRequest={mcpRequest}
        providers={providers}
        busy={busy}
        onLoadProviders={loadProviders}
        onUseProvider={switchProvider}
        onDeclineProviderConsent={declineProviderConsent}
        onTestProvider={testProvider}
        internet={internet}
        onLoadInternet={loadInternet}
        onSetInternet={setInternetMode}
        onClearInternetLog={clearInternetLog}
        initialTab={settingsTab}
      />

      <SlashPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onPick={(cmd) => {
          setDraft(cmd);
          if (ready && !busy) chat(cmd);
        }}
      />

      <SetupDialog
        setup={setup}
        onRun={runSetup}
        onClose={dismissSetup}
        internetMode={internet.available ? internet.mode : null}
        onSetInternet={setInternetMode}
      />

      <BusyPromptDialog
        open={Boolean(busyPromptText)}
        preview={busyPromptText || ""}
        queueEnabled={queueDepth < MAX_QUEUED_PROMPTS}
        onClose={() => {
          if (busyPromptText) setDraft(busyPromptText);
          closeBusyPrompt();
        }}
        onRunNow={() => {
          const t = busyPromptText;
          closeBusyPrompt();
          if (t) {
            setShowHome(false);
            chat(t, { interrupt: true });
          }
        }}
        onQueue={() => {
          const t = busyPromptText;
          closeBusyPrompt();
          if (t) {
            setShowHome(false);
            chat(t, { queue: true });
          }
        }}
      />
    </ResizablePanelGroup>
  );
}