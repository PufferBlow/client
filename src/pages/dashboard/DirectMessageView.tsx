import { useCallback, useEffect, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { DirectMessagePanel } from "../../components/dashboard/DirectMessagePanel";
import { HomeSidebar } from "../../components/dashboard/HomeSidebar";
import { useConversations } from "../../features/dms/hooks";
import { useShelf } from "../../features/dms/shelf";
import { useMarkDmRead } from "../../features/dms/unread";
import { useMediaQuery } from "../../hooks/useMediaQuery";

const PROFILE_KEY = "pb_dm_profile_open";

/** Beside the conversation by default where there is room for both; afterwards whatever the person last chose. */
function initialProfileOpen(): boolean {
  try {
    const saved = localStorage.getItem(PROFILE_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    // Storage unavailable: fall back to the window width.
  }
  return window.innerWidth >= 1280;
}

/** `/dashboard/dms/:conversationId?peer=<handle>`: the home sidebar and one DM conversation. */
export function DirectMessageView() {
  const { conversationId = "" } = useParams();
  const [params] = useSearchParams();
  const { data: conversations } = useConversations();
  const conversation = conversations?.find((c) => c.id === conversationId);
  const peer = params.get("peer") ?? conversation?.peerUsername ?? "";
  const { reopen } = useShelf();
  useMarkDmRead(conversationId);

  // Under 1024px the profile opens over the conversation, only when asked for, and the choice is not kept.
  const wide = useMediaQuery("(min-width: 1024px)", true);
  const [wideOpen, setWideOpen] = useState(initialProfileOpen);
  const [narrowOpen, setNarrowOpen] = useState(false);
  const toggleProfile = useCallback(() => {
    if (!wide) return setNarrowOpen((open) => !open);
    setWideOpen((open) => {
      try {
        localStorage.setItem(PROFILE_KEY, open ? "0" : "1");
      } catch {
        // The choice just won't persist.
      }
      return !open;
    });
  }, [wide]);

  useEffect(() => {
    localStorage.setItem("pb_last_route", "/dashboard");
  }, []);

  useEffect(() => reopen(conversationId), [reopen, conversationId]);

  // Without a peer there is nothing to load the conversation by.
  if (!peer && conversations !== undefined) return <Navigate to="/dashboard/friends" replace />;

  return (
    <>
      <HomeSidebar activeConversationId={conversationId} />
      {peer && (
        <DirectMessagePanel key={conversationId} conversationId={conversationId} peer={peer} conversation={conversation} profileOpen={wide ? wideOpen : narrowOpen} onToggleProfile={toggleProfile} />
      )}
    </>
  );
}
