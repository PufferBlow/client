import { personName } from "../../lib/personName";
import { Button, LoadingState } from "@pufferblow/spines";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { AtSign, Check, MessageCircle, Reply, ShieldAlert, UserPlus, X } from "lucide-react";
import { useChannels } from "../../features/channels/hooks";
import { conversationPath, type Conversation } from "../../features/dms/api";
import { useConversations } from "../../features/dms/hooks";
import { markDmRead, useDmUnread } from "../../features/dms/unread";
import { useAcceptFriendRequest, useFriendRequests, useRemoveFriendRequest } from "../../features/friends/hooks";
import type { Friend } from "../../features/friends/types";
import type { LinkedMessage } from "../../features/messages/linkedMessage";
import type { AppNotification } from "../../features/notifications/api";
import { PING_TYPES, useMarkNotificationRead, useNotifications } from "../../features/notifications/hooks";
import { ACCOUNT_NOTICES } from "../../features/notifications/notices";
import { useInboxOptions } from "../../features/notifications/inboxOptions";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { nameColour } from "../../features/users/nameColour";
import type { UserProfile } from "../../features/users/types";
import { showToast } from "../../lib/toast";
import { classifyAuthError } from "../../utils/authErrors";
import { ActorAvatar, IconButton, InboxEmpty, MessageText, rowActions, rowButton, SectionLabel } from "./parts";
import { formatWhen } from "./when";

const time = (iso: string | null) => (iso && Date.parse(iso)) || 0;

/** The line that says who did what, and when. */
function Headline({ name, colour, did, when, unread }: { name: string; colour?: string; did: string; when: string; unread: boolean }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="min-w-0 truncate text-sm text-text-tertiary">
        <span className="font-semibold text-text" style={{ color: colour }}>
          {name}
        </span>{" "}
        {did}
      </span>
      <span className="pb-timestamp ml-auto flex shrink-0 items-center gap-1.5">
        {when}
        {unread && <span aria-label="Unread" role="img" className="size-2 rounded-full bg-text" />}
      </span>
    </span>
  );
}

function RequestRow({ person, home }: { person: Friend; home: string | undefined }) {
  const accept = useAcceptFriendRequest();
  const decline = useRemoveFriendRequest();
  const busy = accept.isPending || decline.isPending;
  const name = personName(person, home);
  const failed = (message: string) => ({ onError: (error: Error) => showToast(classifyAuthError(error, message).message, "error") });
  return (
    <li className="flex items-center gap-3 px-2.5 py-2">
      <ActorAvatar name={name} src={person.avatarUrl} seed={person.userId} glyph={<UserPlus size={11} strokeWidth={2.5} />} />
      <div className="min-w-0 flex-1 leading-snug">
        <div className="truncate text-sm font-semibold">{name}</div>
        <div className="pb-meta truncate">{person.host && person.host !== home ? `@${person.host}` : "Wants to be friends"}</div>
      </div>
      <Button variant="ghost" size="sm" aria-label={`Decline ${name}`} disabled={busy} onClick={() => decline.mutate(person.friendshipId, failed("Couldn't decline the request."))}>
        <X size={14} aria-hidden="true" />
        Decline
      </Button>
      <Button size="sm" aria-label={`Accept ${name}`} disabled={busy} onClick={() => accept.mutate(person.friendshipId, failed("Couldn't accept the request."))}>
        <Check size={14} aria-hidden="true" />
        Accept
      </Button>
    </li>
  );
}

function PingRow({ ping, actor, home, channelName, previews, onOpen }: { ping: AppNotification; actor: UserProfile | undefined; home: string | undefined; channelName: string | undefined; previews: boolean; onOpen: () => void }) {
  const markRead = useMarkNotificationRead();
  const name = actor ? personName({ username: actor.username, host: actor.origin_server }, home) : "Someone";
  const colour = actor && nameColour(actor);
  const reply = ping.type === "reply";
  const Glyph = reply ? Reply : AtSign;
  return (
    <li className="group/row relative">
      <Button variant="plain" type="button" onClick={onOpen} className={rowButton}>
        <ActorAvatar name={name} src={actor?.avatar_url} seed={ping.actorUserId ?? name} bristle={!ping.read} colour={colour} glyph={<Glyph size={11} strokeWidth={2.5} />} />
        <span className="min-w-0 flex-1">
          <Headline
            name={name}
            colour={colour}
            did={`${reply ? "replied to you" : "mentioned you"}${channelName ? ` in #${channelName}` : ""}`}
            when={formatWhen(ping.createdAt)}
            unread={!ping.read}
          />
          {previews && ping.preview && <MessageText text={ping.preview.text} hasAttachments={ping.preview.hasAttachments} deleted={ping.preview.deleted} read={ping.read} />}
        </span>
      </Button>
      {!ping.read && (
        <span className={rowActions}>
          <IconButton label={`Mark ${reply ? "the reply" : "the mention"} from ${name} as read`} title="Mark as read" onClick={() => markRead.mutate(ping.id)}>
            <Check size={15} aria-hidden="true" />
          </IconButton>
        </span>
      )}
    </li>
  );
}

/** Something that happened to your own account. It opens the security settings, where the codes are. */
function NoticeRow({ notice, actorName, onOpen }: { notice: AppNotification; actorName: string; onOpen: () => void }) {
  const words = ACCOUNT_NOTICES[notice.type]!;
  return (
    <li>
      <Button variant="plain" type="button" onClick={onOpen} className={rowButton}>
        <span aria-hidden="true" className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-warning/15 text-warning">
          <ShieldAlert size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-text">{words.says(actorName)}</span>
            <span className="pb-timestamp ml-auto flex shrink-0 items-center gap-1.5">
              {formatWhen(notice.createdAt)}
              {!notice.read && <span aria-label="Unread" role="img" className="size-2 rounded-full bg-text" />}
            </span>
          </span>
          <span className="block text-sm leading-snug text-text-tertiary">{words.more}</span>
        </span>
      </Button>
    </li>
  );
}

function DmRow({ conversation, home, count, person, previews, onOpen, onRead }: { conversation: Conversation; home: string | undefined; count: number; person: UserProfile | undefined; previews: boolean; onOpen: () => void; onRead: () => void }) {
  const name = personName({ username: conversation.peerUsername, host: conversation.peerHost }, home);
  return (
    <li className="group/row relative">
      <Button variant="plain" type="button" onClick={onOpen} className={rowButton}>
        <ActorAvatar name={name} src={conversation.peerAvatarUrl} seed={conversation.peerUserId} glyph={<MessageCircle size={11} strokeWidth={2.5} />} />
        <span className="min-w-0 flex-1">
          <Headline name={name} colour={person && nameColour(person)} did={count === 1 ? "sent you a message" : `sent you ${count} messages`} when={formatWhen(conversation.lastMessageAt ?? "")} unread />
          {previews && <MessageText text={conversation.lastMessagePreview} />}
        </span>
      </Button>
      <span className={rowActions}>
        <IconButton label={`Mark the conversation with ${name} as read`} title="Mark as read" onClick={onRead}>
          <Check size={15} aria-hidden="true" />
        </IconButton>
      </span>
    </li>
  );
}

/** Everything addressed to you: friend requests, then direct messages, mentions and replies, new ones first. */
export function ForYou({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate();
  const options = useInboxOptions();
  const { data: notifications, isPending, error } = useNotifications();
  const { data: requests } = useFriendRequests();
  const { data: conversations = [] } = useConversations();
  const { countFor } = useDmUnread(conversations);
  const { data: users } = useUsers();
  const { data: channels } = useChannels();
  const { data: me } = useMyProfile();
  const markRead = useMarkNotificationRead();
  const people = useMemo(() => new Map((users ?? []).map((u) => [u.user_id, u] as const)), [users]);

  const incoming = requests?.incoming ?? [];
  const pings = (notifications ?? []).filter((n) => PING_TYPES.has(n.type) || n.type in ACCOUNT_NOTICES);
  const earlier = options.earlier ? pings.filter((n) => n.read) : [];

  const pingRow = (ping: AppNotification) => (ping.type in ACCOUNT_NOTICES ? noticeRow(ping) : mentionRow(ping));
  const noticeRow = (notice: AppNotification) => (
    <NoticeRow
      key={notice.id}
      notice={notice}
      actorName={(notice.actorUserId && people.get(notice.actorUserId)?.username) || "The server's owner"}
      onOpen={() => {
        if (!notice.read) markRead.mutate(notice.id);
        navigate("/settings/security");
        onNavigate();
      }}
    />
  );
  const mentionRow = (ping: AppNotification) => (
    <PingRow
      key={ping.id}
      ping={ping}
      actor={ping.actorUserId ? people.get(ping.actorUserId) : undefined}
      home={me?.origin_server}
      channelName={channels?.find((c) => c.channel_id === ping.channelId)?.channel_name}
      previews={options.previews}
      onOpen={() => {
        if (!ping.read) markRead.mutate(ping.id);
        if (ping.channelId) {
          const state: LinkedMessage | undefined = ping.messageId && !ping.preview?.deleted ? { messageId: ping.messageId } : undefined;
          navigate(`/dashboard/channels/${encodeURIComponent(ping.channelId)}`, { state });
        }
        onNavigate();
      }}
    />
  );

  const fresh = [
    ...pings.filter((n) => !n.read).map((ping) => ({ at: time(ping.createdAt), row: pingRow(ping) })),
    ...conversations
      .map((conversation) => ({ conversation, count: countFor(conversation) }))
      .filter(({ count }) => count > 0)
      .map(({ conversation, count }) => ({
        at: time(conversation.lastMessageAt),
        row: (
          <DmRow
            key={conversation.id}
            conversation={conversation}
            home={me?.origin_server}
            count={count}
            person={people.get(conversation.peerUserId)}
            previews={options.previews}
            onOpen={() => {
              navigate(conversationPath(conversation, me?.origin_server));
              onNavigate();
            }}
            onRead={() => me && markDmRead(me.user_id, conversation.id)}
          />
        ),
      })),
  ].sort((a, b) => b.at - a.at);

  const nothing = incoming.length === 0 && fresh.length === 0 && earlier.length === 0;
  if (isPending && nothing) return <LoadingState message="Loading…" className="px-1 py-2" />;
  if (error && !notifications && nothing)
    return (
      <InboxEmpty face="grumpy" title="Couldn't load your inbox">
        {classifyAuthError(error, "Close it and open it again to retry.").message}
      </InboxEmpty>
    );
  if (nothing)
    return (
      <InboxEmpty face="sleepy" title="All quiet">
        Mentions, replies, direct messages and friend requests turn up here.
      </InboxEmpty>
    );

  return (
    <div className="px-1.5 pb-2">
      {incoming.length > 0 && (
        <section aria-label="Friend requests">
          <SectionLabel>Friend requests</SectionLabel>
          <ul className="m-0 flex list-none flex-col p-0">
            {incoming.map((person) => (
              <RequestRow key={person.friendshipId} person={person} home={me?.origin_server} />
            ))}
          </ul>
        </section>
      )}
      {fresh.length > 0 && (
        <section aria-label="New">
          <SectionLabel>New</SectionLabel>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{fresh.map(({ row }) => row)}</ul>
        </section>
      )}
      {earlier.length > 0 && (
        <section aria-label="Earlier">
          <SectionLabel>Earlier</SectionLabel>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{earlier.map(pingRow)}</ul>
        </section>
      )}
    </div>
  );
}
