import { Button, Popover, PopoverContent, PopoverTrigger, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCheck, Inbox as InboxIcon, SlidersHorizontal } from "lucide-react";
import { useMarkAllChannelsRead, useUnreadCounts } from "../../features/channels/hooks";
import { useConversations } from "../../features/dms/hooks";
import { markDmRead, useDmUnread } from "../../features/dms/unread";
import { useFriendRequests } from "../../features/friends/hooks";
import { useMarkAllNotificationsRead, useMutedChannels, useUnreadNotificationCount } from "../../features/notifications/hooks";
import { useInboxOptions } from "../../features/notifications/inboxOptions";
import { useMyProfile } from "../../features/users/hooks";
import { CountBadge } from "../dashboard/Avatar";
import { ForYou } from "./ForYou";
import { InboxOptions } from "./InboxOptions";
import { IconButton } from "./parts";
import { UnreadChannels } from "./UnreadChannels";

type Tab = "you" | "channels";

/** How much is waiting, by kind. */
function useWaiting() {
  const mentions = useUnreadNotificationCount();
  const { data: conversations = [] } = useConversations();
  const { total: dms, countFor } = useDmUnread(conversations);
  const { data: requests } = useFriendRequests();
  const { data: unread } = useUnreadCounts();
  const muted = useMutedChannels();
  return {
    mentions,
    dms,
    requests: requests?.incoming.length ?? 0,
    channels: Object.entries(unread ?? {}).filter(([id, count]) => count > 0 && !muted.has(id)).length,
    unreadConversations: conversations.filter((c) => countFor(c) > 0),
  };
}

/**
 * The title-bar inbox: a button with a count, and the panel it opens. "For you" holds what is addressed to you
 * (friend requests, direct messages, mentions and replies); "Channels" holds the channels with new messages.
 */
export function InboxButton() {
  const [open, setOpen] = useState(false);
  const waiting = useWaiting();
  const { countMentions, countDms, countRequests } = useInboxOptions();
  // The red count is of what is addressed to you, less what you chose to leave out. Anything else waiting is a dot.
  const badge = (countMentions ? waiting.mentions : 0) + (countDms ? waiting.dms : 0) + (countRequests ? waiting.requests : 0);
  const something = waiting.channels + waiting.mentions + waiting.dms + waiting.requests > 0;

  return (
    <div className="flex h-full items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="plain"
            type="button"
            aria-label={badge > 0 ? `Inbox, ${badge} unread` : "Inbox"}
            title="Inbox"
            className={`relative flex h-full w-11 items-center justify-center text-text-secondary transition-colors duration-(--motion-fast) hover:bg-hover hover:text-text ${open ? "bg-hover text-text" : ""}`}
          >
            <InboxIcon className="h-4 w-4" aria-hidden="true" />
            {badge > 0 ? (
              <span aria-hidden="true" className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-error px-1 text-xs font-bold leading-none text-white">
                {badge > 9 ? "9+" : badge}
              </span>
            ) : (
              something && <span aria-hidden="true" className="absolute right-2.5 top-2.5 size-2 rounded-full bg-text" />
            )}
          </Button>
        </PopoverTrigger>
        {open && <InboxPanel onClose={() => setOpen(false)} />}
      </Popover>
    </div>
  );
}

const tabClass =
  "flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-3 py-1.5 text-sm text-text-tertiary outline-none hover:text-text focus-visible:outline-2 focus-visible:outline-focus data-[state=active]:bg-surface-tertiary data-[state=active]:font-semibold data-[state=active]:text-text";

function InboxPanel({ onClose }: { onClose: () => void }) {
  const waiting = useWaiting();
  const forYou = waiting.mentions + waiting.dms + waiting.requests;
  // Opens on what is addressed to you, unless only channels have something new.
  const [tab, setTab] = useState<Tab>(() => (forYou === 0 && waiting.channels > 0 ? "channels" : "you"));
  const [choosing, setChoosing] = useState(false);
  const { data: me } = useMyProfile();
  const markAllChannels = useMarkAllChannelsRead();
  const markAllNotifications = useMarkAllNotificationsRead();

  // Nothing announces a friend request, so look for new ones when the inbox opens.
  const { refetch } = useFriendRequests();
  useEffect(() => void refetch(), [refetch]);

  const markEverything = () => {
    markAllChannels.mutate();
    markAllNotifications.mutate();
    if (me) for (const conversation of waiting.unreadConversations) markDmRead(me.user_id, conversation.id);
  };

  return (
    <PopoverContent
      aria-label="Inbox"
      align="end"
      className="flex h-[min(620px,calc(100vh-60px))] w-[min(440px,calc(100vw-16px))] flex-col overflow-hidden border border-border bg-surface-secondary"
    >
      <header className={`flex h-14 shrink-0 items-center gap-2 pr-3 ${choosing ? "pl-2.5" : "pl-4"}`}>
        {choosing && (
          <IconButton label="Back to the inbox" title="Back" onClick={() => setChoosing(false)}>
            <ArrowLeft size={16} aria-hidden="true" />
          </IconButton>
        )}
        <h2 className="pb-title m-0">{choosing ? "Inbox options" : "Inbox"}</h2>
        {!choosing && (
          <div className="ml-auto flex gap-1">
            <IconButton label="Mark everything as read" title="Mark everything as read" disabled={waiting.mentions + waiting.dms + waiting.channels === 0} onClick={markEverything}>
              <CheckCheck size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label="Inbox options" title="Inbox options" onClick={() => setChoosing(true)}>
              <SlidersHorizontal size={16} aria-hidden="true" />
            </IconButton>
          </div>
        )}
      </header>

      {choosing ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <InboxOptions />
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(next) => setTab(next as Tab)} className="flex min-h-0 flex-1 flex-col">
          <TabsList aria-label="Inbox sections" className="mx-3 mb-2 shrink-0 self-start rounded-lg bg-background p-1">
            <TabsTrigger value="you" variant="plain" className={tabClass}>
              For you
              <CountBadge count={forYou} />
            </TabsTrigger>
            <TabsTrigger value="channels" variant="plain" className={tabClass}>
              Channels
              <CountBadge count={waiting.channels} tone="unread" />
            </TabsTrigger>
          </TabsList>
          <TabsContent value={tab} className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-border-secondary">
            {tab === "you" ? <ForYou onNavigate={onClose} /> : <UnreadChannels onNavigate={onClose} />}
          </TabsContent>
        </Tabs>
      )}
    </PopoverContent>
  );
}
