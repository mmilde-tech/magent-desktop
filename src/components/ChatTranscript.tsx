import type { ChatItem } from "../hooks/useBridge";
import { cn } from "../lib/utils";
import { CollapsiblePanel } from "./CollapsiblePanel";
import { EditDiffBlock } from "./EditDiffBlock";
import { Markdown } from "./Markdown";
import { ToolCallBlock } from "./ToolCallBlock";
import { MAgentWordmark } from "./MAgentWordmark";
import { ActivityStatus } from "./ActivityStatus";
import { TurnCompletionBlock } from "./TurnCompletionBlock";
import { ShimmerText } from "./ShimmerText";
import { Badge } from "./ui/badge";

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
  busy,
}: {
  items: ChatItem[];
  liveStream: string;
  liveActivity: string | null;
  busy: boolean;
}) {
  const lastStatusIndex = items.reduce(
    (idx, item, i) => (item.kind === "status" ? i : idx),
    -1,
  );

  const busyLabel = liveBusyLabel(busy, items, lastStatusIndex, liveActivity, liveStream);
  const showLiveFooter = Boolean(busyLabel || liveStream || liveActivity || busy);

  return (
    <div className="chat-transcript pb-2">
      {items.map((item, i) => (
        <div
          key={i}
          className={cn(
            "chat-message",
            item.kind === "user" && "chat-message-user",
            item.kind === "agent" && "chat-message-agent",
            item.kind === "tool" && "chat-activity-gap",
            item.kind === "edit_diff" && "chat-activity-gap",
            item.kind === "status" && "chat-activity-gap",
            item.kind === "error" && "chat-activity-gap",
            item.kind === "turn_complete" && "chat-message-agent chat-activity-gap",
          )}
        >
          {item.kind === "user" && (
            <>
              <Badge variant="outline" className="chat-message-label text-[10px] uppercase tracking-wide">
                You
              </Badge>
              <Markdown text={item.text} />
            </>
          )}
          {item.kind === "agent" && (
            <>
              <Badge variant="secondary" className="chat-message-label border-border/30 px-2 py-0.5 font-normal normal-case">
                <MAgentWordmark size="badge" />
              </Badge>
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
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm leading-relaxed text-destructive">
              {item.text}
            </div>
          )}
          {item.kind === "tool" && <ToolCallBlock name={item.name} detail={item.detail} />}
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
            <>
              <Badge
                variant="secondary"
                className="chat-message-label border-border/30 px-2 py-0.5 font-normal normal-case"
              >
                <MAgentWordmark size="badge" />
              </Badge>
              <TurnCompletionBlock
                modifiedPaths={item.modifiedPaths}
                gates={item.gates}
                exploreReadTurn={item.exploreReadTurn}
                note={item.note}
              />
            </>
          )}
          {item.kind === "diff" && (
            <CollapsiblePanel
              variant="neutral"
              title={
                <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
                  Diff
                </Badge>
              }
              scrollMaxHeight="360px"
            >
              <pre className="m-0 whitespace-pre font-mono text-xs">{item.text}</pre>
            </CollapsiblePanel>
          )}
        </div>
      ))}
      {showLiveFooter && (
        <div className="chat-message chat-message-agent mt-2">
          <Badge variant="secondary" className="chat-message-label border-border/30 px-2 py-0.5 font-normal normal-case">
            <MAgentWordmark size="badge" />
          </Badge>
          {busyLabel && (
            <ShimmerText as="p" active={busy} className="mb-3 block text-sm text-muted-foreground">
              {busyLabel}
            </ShimmerText>
          )}
          {liveStream ? (
            <div className={cn(busy && "live-stream-busy border-l-2 border-border/50 pl-4")}>
              <Markdown text={liveStream} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}