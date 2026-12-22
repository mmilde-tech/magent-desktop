import { useState, type Key } from "react";
import type { ChatItem, PlanState, WebSource } from "../hooks/useBridge";
import { cn } from "../lib/utils";
import { UserMessageBlock } from "./UserMessageBlock";
import { CollapsiblePanel } from "./CollapsiblePanel";
import { EditDiffBlock } from "./EditDiffBlock";
import { Markdown } from "./Markdown";
import { ToolCallBlock } from "./ToolCallBlock";
import { MAgentWordmark } from "./MAgentWordmark";
import { ActivityStatus } from "./ActivityStatus";
import { TurnCompletionBlock } from "./TurnCompletionBlock";
import { ShimmerText } from "./ShimmerText";
import { SourceIcons } from "./SourceIcons";
import { PlanChecklist } from "./PlanChecklist";
/** One live status line with shimmer while busy (Cursor-style). */
function liveBusyLabel(
  busy: boolean,
  items: ChatItem[],
  lastStatusIndex: number,
  liveActivity: string | null,
  liveStream: string,
): string | null {
  if (!busy) return null;
  if (liveActivity?.trim()) return liveActivity.trim();
  if (liveStream.trim()) return "Composing…";
  if (lastStatusIndex >= 0) {
    const t = items[lastStatusIndex];
    if (t.kind === "status" && t.text.trim()) return t.text.trim();
  }
  return "Working…";
}

export function ChatTranscript({
  items,
  liveStream,
  liveActivity,
  liveSources = [],
  livePlan = null,
  busy,
}: {
  items: ChatItem[];
  liveStream: string;
  liveActivity: string | null;
  liveSources?: WebSource[];
  livePlan?: PlanState | null;
  busy: boolean;
}) {
  const lastStatusIndex = items.reduce(
    (idx, item, i) => (item.kind === "status" ? i : idx),
    -1,
  );

  const busyLabel = liveBusyLabel(busy, items, lastStatusIndex, liveActivity, liveStream);
  const showLivePlan = Boolean(livePlan?.steps.length);
  const showLiveFooter = Boolean(busyLabel || liveStream || liveActivity || busy || showLivePlan);
  const [userSticky, setUserSticky] = useState<Record<Key, boolean>>({});

  return (
    <div className="chat-transcript pb-2">
      {items.map((item, i) => (
        <div
          key={i}
          className={cn(
            "chat-message",
            item.kind === "user" && "chat-message-user",
            item.kind === "user" &&
              (userSticky[i] !== false) &&
              "chat-message-user-sticky",
            item.kind === "agent" && "chat-message-agent",
            item.kind === "tool" && "chat-activity-gap",
            item.kind === "edit_diff" && "chat-activity-gap",
            item.kind === "status" && "chat-activity-gap",
            item.kind === "error" && "chat-activity-gap",
            item.kind === "turn_complete" && "chat-activity-gap",
            item.kind === "diff" && "chat-activity-gap",
            item.kind === "sources" && "chat-activity-gap",
            item.kind === "plan" && "chat-activity-gap",
          )}
        >
          {item.kind === "user" && (
            <UserMessageBlock
              text={item.text}
              onStickyAllowed={(allowed) =>
                setUserSticky((prev) =>
                  prev[i] === allowed ? prev : { ...prev, [i]: allowed },
                )
              }
            />
          )}
          {item.kind === "agent" && (
            <>
              <div className="chat-message-label text-muted-foreground">
                <MAgentWordmark size="badge" />
              </div>
              <Markdown text={item.text} />
            </>
          )}
          {item.kind === "status" &&
            !(
              busy &&
              i === lastStatusIndex &&
              busyLabel === item.text.trim() &&
              !liveActivity?.trim() &&
              !liveStream.trim()
            ) && <ActivityStatus text={item.text} />}
          {item.kind === "error" && (
            <p className="text-sm leading-relaxed text-destructive">{item.text}</p>
          )}
          {item.kind === "tool" && <ToolCallBlock name={item.name} detail={item.detail} />}
          {item.kind === "sources" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>Searched the web</span>
              <SourceIcons sources={item.sources} />
            </p>
          )}
          {item.kind === "plan" && <PlanChecklist title={item.title} steps={item.steps} />}
          {item.kind === "edit_diff" && (
            <EditDiffBlock
              path={item.path}
              linesAdded={item.linesAdded}
              linesRemoved={item.linesRemoved}
              diff={item.diff}
              truncated={item.truncated}
            />
          )}
          {item.kind === "turn_complete" && (
            <CollapsiblePanel
              variant="neutral"
              defaultOpen={false}
              title={<span className="text-sm text-muted-foreground">Turn summary</span>}
            >
              <TurnCompletionBlock
                modifiedPaths={item.modifiedPaths}
                gates={item.gates}
                exploreReadTurn={item.exploreReadTurn}
                note={item.note}
              />
            </CollapsiblePanel>
          )}
          {item.kind === "diff" && (
            <CollapsiblePanel
              variant="neutral"
              title={<span className="text-sm text-muted-foreground">Diff</span>}
              scrollMaxHeight="360px"
            >
              <pre className="m-0 whitespace-pre font-mono text-xs">{item.text}</pre>
            </CollapsiblePanel>
          )}
        </div>
      ))}
      {showLiveFooter && (
        <div className="chat-message chat-message-agent mt-3">
          {livePlan && showLivePlan && (
            <div className="mb-3">
              <PlanChecklist title={livePlan.title} steps={livePlan.steps} live={busy} />
            </div>
          )}
          {busyLabel && (
            <div className="mb-2 flex items-center gap-3">
              <ShimmerText as="p" active={busy} className="block text-sm text-muted-foreground">
                {busyLabel}
              </ShimmerText>
              {busy && liveSources.length > 0 && <SourceIcons sources={liveSources} size={18} label="" />}
            </div>
          )}
          {liveStream ? (
            <div className={cn(busy && "live-stream-busy border-l-2 border-border/55 pl-3")}>
              <Markdown text={liveStream} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}