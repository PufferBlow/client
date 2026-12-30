import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router";
import { ChannelSidebar } from "../../components/dashboard/ChannelSidebar";
import { ChatPanel } from "../../components/dashboard/ChatPanel";
import { MemberList } from "../../components/dashboard/MemberList";
import { EmptyState, ErrorState, LoadingState } from "@pufferblow/spines";
import { useChannels } from "../../features/channels/hooks";
import { hasText } from "../../features/channels/types";
import { classifyAuthError } from "../../utils/authErrors";
import { useMediaQuery } from "../../hooks/useMediaQuery";

function MainPane({ children }: { children: ReactNode }) {
  return <section className="flex min-w-0 flex-1 items-center justify-center rounded-lg bg-surface">{children}</section>;
}

const MEMBERS_KEY = "pb_members_open";

/** Open by default on wide windows, closed on narrow ones; afterwards whatever the person last chose. */
function initialMembersOpen(): boolean {
  try {
    const saved = localStorage.getItem(MEMBERS_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    /* storage unavailable: fall back to the window width */
  }
  return window.innerWidth >= 1280;
}

export function ServerView() {
  const { channelId } = useParams();
  // Wide windows keep the list beside the chat, and remember the choice. Under 1024px it opens over the chat, only
  // when asked for, and never stays open behind a window that was resized smaller.
  const wide = useMediaQuery("(min-width: 1024px)", true);
  const [wideOpen, setWideOpen] = useState(initialMembersOpen);
  const [narrowOpen, setNarrowOpen] = useState(false);
  const membersOpen = wide ? wideOpen : narrowOpen;
  const toggleMembers = useCallback(() => {
    if (!wide) return setNarrowOpen((open) => !open);
    setWideOpen((open) => {
      try {
        localStorage.setItem(MEMBERS_KEY, open ? "0" : "1");
      } catch {
        /* the choice just won't persist */
      }
      return !open;
    });
  }, [wide]);
  const { data: channels, isPending, error, refetch } = useChannels();

  useEffect(() => {
    localStorage.setItem("pb_last_route", "/dashboard");
  }, []);

  const textChannels = (channels ?? []).filter(hasText);
  const chosen = textChannels.find((c) => c.channel_id === channelId);
  // No channel selected (or a stale link): show the first one, and put it in the address too.
  const channel = chosen ?? textChannels[0];

  let main: ReactNode;
  if (isPending) {
    main = <MainPane><LoadingState message="Loading channels…" shape="messages" /></MainPane>;
  } else if (error && !channels) {
    main = (
      <MainPane>
        <ErrorState title="Couldn't load channels" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
      </MainPane>
    );
  } else if (!channel) {
    main = <MainPane><EmptyState title="No text channels yet" description="An admin can create one from the control panel." /></MainPane>;
  } else {
    main = <ChatPanel key={channel.channel_id} channel={channel} membersOpen={membersOpen} onToggleMembers={toggleMembers} />;
  }

  return (
    <>
      <ChannelSidebar />
      {main}
      {membersOpen && <MemberList />}
      {/* Beside the view rather than instead of it, so the window is never empty while the address catches up. */}
      {channel && !chosen && <Navigate to={`/dashboard/channels/${encodeURIComponent(channel.channel_id)}`} replace />}
    </>
  );
}
