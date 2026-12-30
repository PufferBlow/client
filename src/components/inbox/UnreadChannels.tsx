import { Button, LoadingState } from "@pufferblow/spines";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Bell, BellOff, Check, ChevronRight, Hash, Lock } from "lucide-react";
import { useCategories } from "../../features/channels/categories";
import { useChannels, useMarkChannelRead, useUnreadCounts } from "../../features/channels/hooks";
import type { Channel } from "../../features/channels/types";
import { useRecentMessages } from "../../features/messages/hooks";
import type { LinkedMessage } from "../../features/messages/linkedMessage";
import { useMuteChannel, useMutedChannels } from "../../features/notifications/hooks";
import { useInboxOptions } from "../../features/notifications/inboxOptions";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { nameColour } from "../../features/users/nameColour";
import { shownName } from "../../lib/deletedAccount";
import { Avatar } from "../dashboard/Avatar";
import { IconButton, InboxEmpty, MessageText, rowActions, rowButton } from "./parts";
import { formatWhen } from "./when";

/** How many of a channel's unread messages are shown; the rest are counted. */
const MAX_PREVIEWS = 5;

/** The newest unread messages of a channel, read when it is unfolded. Someone's messages in a row share one name. */
function UnreadMessages({ channelId, count, onOpen }: { channelId: string; count: number; onOpen: (messageId?: string) => void }) {
  const { data: messages, isPending, error } = useRecentMessages(channelId, true);
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const people = useMemo(() => new Map((users ?? []).map((u) => [u.user_id, u] as const)), [users]);
  if (isPending) return <p className="pb-meta m-0 px-2.5 py-2">Loading…</p>;
  if (error) return <p className="pb-meta m-0 px-2.5 py-2">Couldn&apos;t load the messages.</p>;
  // Your own messages are never unread, so they are not among the last `count`.
  const shown = (messages ?? []).filter((m) => m.authorId !== me?.user_id).slice(-Math.min(count, MAX_PREVIEWS));
  const older = count - shown.length;
  return (
    <>
      {older > 0 && shown.length > 0 && (
        <Button variant="plain" type="button" onClick={() => onOpen()} className="pb-meta block w-full cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-1.5 text-left outline-none hover:text-text focus-visible:outline-2 focus-visible:outline-focus">
          {older} earlier
        </Button>
      )}
      <ul aria-label="Unread messages" className="m-0 flex list-none flex-col p-0">
        {shown.map((m, i) => {
          const follows = shown[i - 1]?.authorId === m.authorId;
          const person = people.get(m.authorId);
          return (
            <li key={m.id}>
              <Button variant="plain" type="button" onClick={() => onOpen(m.id)} className={`${rowButton} ${follows ? "py-1!" : ""}`}>
                {follows ? <span className="w-7 shrink-0" /> : <Avatar name={m.authorName} src={m.authorAvatarUrl} seed={m.authorId} size={28} className="mt-0.5" />}
                <span className="min-w-0 flex-1">
                  {!follows && (
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-semibold" style={{ color: person && nameColour(person) }}>
                        {shownName(m.authorName)}
                      </span>
                      <span className="pb-timestamp ml-auto shrink-0">{formatWhen(m.sentAt)}</span>
                    </span>
                  )}
                  <MessageText text={m.text} hasAttachments={m.attachments.length > 0} />
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ChannelGroup({ channel, category, count, muted, open, foldable, onToggle, onOpen }: { channel: Channel; category: string | undefined; count: number; muted: boolean; open: boolean; foldable: boolean; onToggle: () => void; onOpen: (messageId?: string) => void }) {
  const markRead = useMarkChannelRead();
  const mute = useMuteChannel();
  const name = channel.channel_name;
  const Icon = channel.is_private ? Lock : Hash;
  return (
    <li>
      <div className="group/row relative flex items-center">
        {foldable && (
          <Button
            variant="plain"
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} the unread messages in ${name}`}
            onClick={onToggle}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-text-muted outline-none hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
          >
            <ChevronRight size={15} aria-hidden="true" className={`transition-transform duration-(--motion-fast) ${open ? "rotate-90" : ""}`} />
          </Button>
        )}
        <Button variant="plain" type="button" onClick={() => onOpen()} className={`${rowButton} h-12 items-center! gap-2! ${foldable ? "pl-1!" : ""} ${muted ? "opacity-60" : ""}`}>
          <Icon size={16} aria-hidden="true" className="shrink-0 text-text-tertiary" />
          <span className="min-w-0 truncate text-base font-semibold">{name}</span>
          {category && <span className="pb-meta min-w-0 truncate">{category}</span>}
          <span className="pb-meta ml-auto shrink-0">{count} new</span>
        </Button>
        <span className={rowActions}>
          <IconButton label={`${muted ? "Unmute" : "Mute"} ${name}`} title={muted ? "Unmute channel" : "Mute channel"} onClick={() => mute.mutate({ channelId: channel.channel_id, muted: !muted })}>
            {muted ? <Bell size={15} aria-hidden="true" /> : <BellOff size={15} aria-hidden="true" />}
          </IconButton>
          <IconButton label={`Mark ${name} as read`} title="Mark as read" onClick={() => markRead.mutate(channel.channel_id)}>
            <Check size={15} aria-hidden="true" />
          </IconButton>
        </span>
      </div>
      {open && (
        <div className="mb-2 ml-3.5 border-l border-border pl-1.5">
          <UnreadMessages channelId={channel.channel_id} count={count} onOpen={onOpen} />
        </div>
      )}
    </li>
  );
}

/** The channels with new messages, and what was said in them. */
export function UnreadChannels({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate();
  const { previews, mutedChannels } = useInboxOptions();
  const { data: unread, isPending } = useUnreadCounts();
  const { data: channels } = useChannels();
  const { data: categories = [] } = useCategories();
  const muted = useMutedChannels();
  // The first channel starts unfolded, so there is something to read without a click; after that, what was chosen.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});

  if (isPending) return <LoadingState message="Loading…" className="px-1 py-2" />;

  const rows = (channels ?? [])
    .map((channel) => ({ channel, count: unread?.[channel.channel_id] ?? 0, muted: muted.has(channel.channel_id) }))
    .filter((row) => row.count > 0 && (mutedChannels || !row.muted))
    .sort((a, b) => Number(a.muted) - Number(b.muted));

  if (rows.length === 0)
    return (
      <InboxEmpty face="happy" title="You're all caught up">
        Channels with new messages turn up here.
      </InboxEmpty>
    );

  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 px-1.5 py-2">
      {rows.map((row, index) => {
        const id = row.channel.channel_id;
        const open = previews && (chosen[id] ?? index === 0);
        return (
          <ChannelGroup
            key={id}
            {...row}
            category={categories.find((c) => c.category_id === row.channel.category_id)?.name}
            open={open}
            foldable={previews}
            onToggle={() => setChosen((now) => ({ ...now, [id]: !open }))}
            onOpen={(messageId) => {
              const state: LinkedMessage | undefined = messageId ? { messageId } : undefined;
              navigate(`/dashboard/channels/${encodeURIComponent(id)}`, { state });
              onNavigate();
            }}
          />
        );
      })}
    </ul>
  );
}
