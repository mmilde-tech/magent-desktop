import { useCallback, useEffect, useState } from "react";
import type { InternetMode, InternetState, ProvidersState, SettingItem, SettingsPayload } from "../hooks/useBridge";
import type { McpRequest, McpState } from "../lib/mcp";
import { InternetPanel } from "./InternetPanel";
import { McpPanel } from "./McpPanel";
import { ProvidersPanel } from "./ProvidersPanel";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { Separator } from "./ui/separator";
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

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[min(90vh,720px)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="space-y-2 px-6 pt-6 pb-2">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="space-y-1">
            <span className="block">
              Same options as <code className="text-xs">/settings</code> in terminal mAgent — stored in{" "}
              <code className="text-xs">.local-agent/ui_settings.json</code>.
            </span>
            <span className="block text-[11px] text-muted-foreground/90">
              mAgent Desktop <span className="tabular-nums">{DESKTOP_VERSION}</span>
            </span>
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col px-6">
          <TabsList className="w-full justify-start">
            <TabsTrigger value="essential">Essential</TabsTrigger>
            <TabsTrigger value="advanced">Advanced</TabsTrigger>
            <TabsTrigger value="providers">Providers</TabsTrigger>
            <TabsTrigger value="internet">Internet</TabsTrigger>
            <TabsTrigger value="mcp">MCP</TabsTrigger>
            <TabsTrigger value="paths">Paths & server</TabsTrigger>
          </TabsList>

          <TabsContent value="essential" className="mt-3 flex min-h-0 flex-1 flex-col gap-2 data-[state=inactive]:hidden">
            <Input
              placeholder="Search settings…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <ScrollArea className="h-[min(50vh,400px)] pr-3">
              {!settings ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : (
                <SettingList items={settings.essential.filter(match)} onSet={onSet} />
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="advanced" className="mt-3 flex min-h-0 flex-1 flex-col gap-2 data-[state=inactive]:hidden">
            <Input
              placeholder="Search settings…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <ScrollArea className="h-[min(50vh,400px)] pr-3">
              {!settings ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : (
                settings.categories.map((cat) => {
                  const items = cat.items.filter(match);
                  if (!items.length) return null;
                  return (
                    <section key={cat.id} className="mb-6">
                      <h3 className="text-sm font-semibold capitalize">{cat.id}</h3>
                      {cat.intro ? <p className="mb-2 text-xs text-muted-foreground">{cat.intro}</p> : null}
                      <SettingList items={items} onSet={onSet} />
                    </section>
                  );
                })
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="providers" className="mt-3 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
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

          <TabsContent value="internet" className="mt-3 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <InternetPanel
              active={open && tab === "internet"}
              state={internet}
              onLoad={onLoadInternet}
              onSet={onSetInternet}
              onClearLog={onClearInternetLog}
            />
          </TabsContent>

          <TabsContent value="mcp" className="mt-3 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <McpPanel state={mcp} request={mcpRequest} onSetEnabled={(on) => onSet("mcp_enabled", on)} />
          </TabsContent>

          <TabsContent value="paths" className="mt-3 data-[state=inactive]:hidden">
            <ScrollArea className="h-[min(50vh,400px)] pr-3">
              <h3 className="text-sm font-semibold">Environment (read-only)</h3>
              <p className="mb-3 text-xs text-muted-foreground">
                Model and server paths are set via MAGENT Kit, setx, or your shell profile. Restart the app after
                changing them.
              </p>
              {envHints ? (
                <dl className="space-y-3 font-mono text-xs">
                  {Object.entries(envHints).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="break-all text-foreground/90">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Could not read bridge — is mAgent Desktop running?</p>
              )}
            </ScrollArea>
          </TabsContent>
        </Tabs>

        <Separator />
        <DialogFooter className="px-6 py-4 sm:justify-between">
          <Button variant="destructive" size="sm" onClick={onReset}>
            Reset all to defaults
          </Button>
          <Button size="sm" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SettingList({
  items,
  onSet,
}: {
  items: SettingItem[];
  onSet: (key: string, value: boolean | number) => void;
}) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.key}
          className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3"
        >
          <div className="min-w-[12rem] flex-1">
            <div className="text-sm font-medium">{item.label}</div>
            {item.hint ? <p className="mt-0.5 text-xs text-muted-foreground">{item.hint}</p> : null}
          </div>
          <div className="shrink-0">
            {item.kind === "bool" ? (
              <Switch label={item.label} checked={Boolean(item.value)} onChange={(v) => onSet(item.key, v)} />
            ) : (
              <select
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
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