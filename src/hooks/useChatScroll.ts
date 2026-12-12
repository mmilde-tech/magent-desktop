import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Within this distance of the bottom we treat the user as "following" live output. */
const NEAR_BOTTOM_PX = 80;

export function useChatScroll(
  scrollRef: RefObject<HTMLDivElement | null>,
  contentRevision: unknown,
) {
  const followOutputRef = useRef(true);
  const prevScrollHeightRef = useRef(0);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);

  const isNearBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
  }, [scrollRef]);

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      const el = scrollRef.current;
      if (!el) return;
      followOutputRef.current = true;
      setShowJumpToBottom(false);
      requestAnimationFrame(() => {
        el.scrollTo({ top: el.scrollHeight, behavior });
      });
    },
    [scrollRef],
  );

  const pinToBottomForNewTurn = useCallback(() => {
    followOutputRef.current = true;
    setShowJumpToBottom(false);
    scrollToBottom("auto");
  }, [scrollToBottom]);

  const handleScroll = useCallback(() => {
    const near = isNearBottom();
    followOutputRef.current = near;
    if (near) setShowJumpToBottom(false);
  }, [isNearBottom]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const grew = el.scrollHeight > prevScrollHeightRef.current;
    prevScrollHeightRef.current = el.scrollHeight;

    if (followOutputRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowJumpToBottom(false);
    } else if (grew) {
      setShowJumpToBottom(true);
    }
  }, [contentRevision, scrollRef]);

  return {
    handleScroll,
    scrollToBottom,
    pinToBottomForNewTurn,
    showJumpToBottom,
  };
}