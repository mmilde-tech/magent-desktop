import { Search } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { InternetMode, InternetState, ProvidersState, SettingItem, SettingsPayload } from "../hooks/useBridge";
import type { McpRequest, McpState } from "../lib/mcp";
import { InternetPanel } from "./InternetPanel";
import { McpPanel } from "./McpPanel";
import { ProvidersPanel } from "./ProvidersPanel";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { Switch } from "./ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { DESKTOP_VERSION } from "../build-info";
import { bridgeFetch } from "../lib/bridgeClient";

type EnvHints = Record<string, string>;

type Props = {
  open: boolean;
  onClose: () => void;
  settings: SettingsPayload | null;
  onLoad: () => void;
  onSet: (key: string, value: boolean | number) => void;
  onReset: () => void;
  mcp: McpState | null;
  mcpRequest: McpRequest;
  providers: ProvidersState;
  busy: boolean;
  onLoadProviders: () => void;
  onUseProvider: (name: string, consent?: boolean) => void;
  onDeclineProviderConsent: () => void;
  onTestProvider: (name: string) => void;
  internet: InternetState;
  onLoadInternet: () => void;
  onSetInternet: (mode: InternetMode) => void;
  onClearInternetLog: () => void;
  /** Tab to show when the dialog opens (e.g. "internet" from the header menu). */
  initialTab?: string;
};

export function SettingsPanel({
  open,
  onClose,
  settings,
  onLoad,
  onSet,
  onReset,
  mcp,
  mcpRequest,
  providers,
  busy,
  onLoadProviders,
  onUseProvider,
  onDeclineProviderConsent,
  onTestProvider,
  internet,
  onLoadInternet,
  onSetInternet,
  onClearInternetLog,
  initialTab,
}: Props) {
  const [filter, setFilter] = useState("");
  const [tab, setTab] = useState("essential");

  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);
  const [envHints, setEnvHints] = useState<EnvHints | null>(null);

  useEffect(() => {
    if (open) {
      onLoad();
      window.magentDesktop.getBridgeHttp().then(async (base) => {
        try {
          const res = await bridgeFetch(`${base}/api/env-hints`);
          setEnvHints(await res.json());
        } catch {
          setEnvHints(null);
        }
      });
    }
  }, [open, onLoad]);

  const q = filter.trim().toLowerCase();

  const match = useCallback(
    (item: SettingItem) =>
      !q ||
      item.label.toLowerCase().includes(q) ||
      item.key.toLowerCase().includes(q) ||
      item.hint.toLowerCase().includes(q),
    [q],
  );

  const searchBox = (
    <div className="relative shrink-0">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/70" />
      <Input
        placeholder="Search settings"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="pl-8"
      />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className="flex h-[min(86vh,640px)] max-w-[680px] flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="px-5 pb-4 pt-5">
          <div className="flex items-center gap-2">
            <DialogTitle>Settings</DialogTitle>
            <span className="rounded-md border border-white/[0.08] px-1.5 py-px text-[10.5px] font-medium tabular-nums text-muted-foreground">
              v{DESKTOP_VERSION}
            </span>
          </div>
          <DialogDescription>
            Same options as <code className="text-[12px]">/settings</code> in terminal mAgent, saved to{" "}
            <code className="text-[12px]">.local-agent/ui_settings.json</code>
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <div className="px-5">
            <TabsList className="w-full justify-start">
              <TabsTrigger value="essential">Essential</TabsTrigger>
              <TabsTrigger value="advanced">Advanced</TabsTrigger>
              <TabsTrigger value="providers">Providers</TabsTrigger>
              <TabsTrigger value="internet">Internet</TabsTrigger>
              <TabsTrigger value="mcp">MCP</TabsTrigger>
              <TabsTrigger value="paths">Paths & server</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="essential" className={PANE}>
            {searchBox}
            <ScrollArea className="-mr-3 min-h-0 flex-1 pr-3">
              {!settings ? (
                <PaneNote>Loading…</PaneNote>
              ) : (
                <SettingList items={settings.essential.filter(match)} onSet={onSet} />
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="advanced" className={PANE}>
            {searchBox}
            <ScrollArea className="-mr-3 min-h-0 flex-1 pr-3">
              {!settings ? (
                <PaneNote>Loading…</PaneNote>
              ) : (
                <div className="space-y-5 pb-1">
                  {settings.categories.map((cat) => {
                    const items = cat.items.filter(match);
                    if (!items.length) return null;
                    return (
                      <section key={cat.id}>
                        <h3 className="ui-section-label mb-1 px-0.5">{cat.id}</h3>
                        {cat.intro ? <p className="mb-2 px-0.5 text-xs text-muted-foreground">{cat.intro}</p> : null}
                        <SettingList items={items} onSet={onSet} />
                      </section>
                    );
                  })}
                  {settings.categories.every((cat) => !cat.items.some(match)) ? (
                    <PaneNote>No settings match “{filter.trim()}”.</PaneNote>
                  ) : null}
                </div>
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="providers" className={PANE}>
            <ProvidersPanel
              active={open && tab === "providers"}
              state={providers}
              busy={busy}
              onLoad={onLoadProviders}
              onUse={onUseProvider}
              onDeclineConsent={onDeclineProviderConsent}
              onTest={onTestProvider}
            />
          </TabsContent>

          <TabsContent value="internet" className={PANE}>
            <InternetPanel
              active={open && tab === "internet"}
              state={internet}
              onLoad={onLoadInternet}
              onSet={onSetInternet}
              onClearLog={onClearInternetLog}
            />
          </TabsContent>

          <TabsContent value="mcp" className={PANE}>
            <McpPanel state={mcp} request={mcpRequest} onSetEnabled={(on) => onSet("mcp_enabled", on)} />
          </TabsContent>

          <TabsContent value="paths" className={PANE}>
            <ScrollArea className="-mr-3 min-h-0 flex-1 pr-3">
              <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
                Read-only. Model and server paths are set via MAGENT Kit, setx, or your shell profile. Restart the app
                after changing them.
              </p>
              {envHints ? (
                <dl className="ui-group">
                  {Object.entries(envHints).map(([k, v]) => (
                    <div key={k} className="px-3.5 py-2.5">
                      <dt className="text-[11px] font-medium text-muted-foreground">{k}</dt>
                      <dd className="mt-0.5 break-all font-mono text-xs text-foreground/90">{v || "—"}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <PaneNote>Could not read the bridge. Is mAgent Desktop running?</PaneNote>
              )}
            </ScrollArea>
          </TabsContent>
        </Tabs>

        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.06] px-5 py-3">
          <Button variant="destructive-ghost" size="sm" className="-ml-2.5" onClick={onReset}>
            Reset all to defaults
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Every tab body fills the space between the tab bar and the footer, so the dialog never changes size. */
const PANE = "mt-4 flex min-h-0 flex-1 flex-col gap-3 px-5 pb-4 data-[state=inactive]:hidden";

function PaneNote({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-[13px] text-muted-foreground">{children}</p>;
}

function SettingList({
  items,
  onSet,
}: {
  items: SettingItem[];
  onSet: (key: string, value: boolean | number) => void;
}) {
  if (!items.length) return <PaneNote>No settings match.</PaneNote>;
  return (
    <ul className="ui-group">
      {items.map((item) => (
        <li key={item.key} className="flex items-center justify-between gap-4 px-3.5 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium leading-snug text-foreground">{item.label}</div>
            {item.hint ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{item.hint}</p> : null}
          </div>
          <div className="shrink-0">
            {item.kind === "bool" ? (
              <Switch label={item.label} checked={Boolean(item.value)} onChange={(v) => onSet(item.key, v)} />
            ) : (
              <select
                aria-label={item.label}
                className="ui-field h-7 w-auto min-w-[4.5rem] px-2"
                value={Number(item.value)}
                onChange={(e) => onSet(item.key, Number(e.target.value))}
              >
                {item.choices.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
