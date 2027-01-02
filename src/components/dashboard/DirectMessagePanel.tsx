import { chatLook } from "../../features/users/nameColour";
import { useSharedChannels } from "../../features/channels/sharedChannels";
import { MentionDirectoryContext, type Mentionable, type MentionDirectory } from "../../lib/mentions";
import { useCallback, useMemo, useRef, useState } from "react";
import { Phone, UserRound } from "lucide-react";
import { isCallActive, useCall } from "../../features/calls/callContext";
import type { Conversation } from "../../features/dms/api";
import {
  useDeleteDirectMessage,
  useDirectMessages,
  useEditDirectMessage,
  useSendDirectMessage,
  useToggleDirectReaction,
} from "../../features/dms/hooks";
import { useRelation, useUnblockUser } from "../../features/friends/hooks";
import { readDmUnread } from "../../features/dms/unread";
import { firstMessageAfter } from "../../features/messages/firstUnread";
import { useFindMessage, useLinkedMessage } from "../../features/messages/linkedMessage";
import { usePinMessage, usePins } from "../../features/channels/pins";
import { toReplyPreview } from "../../features/messages/replies";
import { useServerInfo } from "../../features/server/hooks";
import { useTypingUsers } from "../../features/typing/store";
import { useTypingNotifier } from "../../features/typing/useTypingNotifier";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { showToast } from "../../lib/toast";
import { classifyAuthError } from "../../utils/authErrors";
import { Avatar } from "./Avatar";
import { CallPanel } from "./CallPanel";
import { ChannelSearch } from "./ChannelSearch";
import { searchPerson } from "./searchPerson";
import { Composer } from "./Composer";
import { MessageLog, type MessageLogHandle } from "./MessageLog";
import { PinnedMessages } from "./PinnedMessages";
import type { MessagePermissions } from "./messageMenu";
import { SidebarToggle } from "../../features/navigation/sidebarDrawer";
import { Button, lookOf } from "@pufferblow/spines";
import { keepForLabel, useKeepFor } from "../../features/dms/disappearing";
import { lastSeen } from "../../features/members/lastSeen";
import { PRESENCE } from "../../features/members/presence";
import { isLocalId } from "../../features/messages/pending";
import { useVoiceRoster } from "../../features/voice/useVoiceRoster";
import { isDeletedAccount } from "../../lib/deletedAccount";
import { elsewhere, ownHandles, personAddress, personHandle, personName } from "../../lib/personName";
import { PersonName } from "../people/PersonName";
import { RelationButton } from "../people/RelationButton";
import type { CardProfile } from "../profile/profileData";
import { isHeld, useDmEncryption } from "../../features/dms/encryption";
import type { Message } from "../../features/messages/types";
import { DisappearingMessages } from "./DisappearingMessages";
import { EncryptionLock, EncryptionNotice } from "./DmEncryption";
import { PeerPanel } from "./PeerPanel";

/** In a private conversation you can edit and delete only your own messages; there is no one to report to. */
const DM_PERMISSIONS: MessagePermissions = {
  canEdit: (message, viewer) => viewer !== undefined && message.authorId === viewer.user_id && (!message.encryption || message.encryption.state === "open"),
  canDelete: (message, viewer) => viewer !== undefined && message.authorId === viewer.user_id,
  canReport: () => false,
};

/** Points out what was sent in the open after the conversation had become an encrypted one. */
function markExposed(messages: Message[]): Message[] {
  const first = messages.findIndex((m) => m.encryption);
  if (first < 0) return messages;
  return messages.map((m, i) => {
    const onlySticker = !m.text && m.attachments.length > 0 && m.attachments.every((a) => a.type === "sticker");
    return i < first || m.encryption || m.status || m.kind === "system" || onlySticker ? m : { ...m, exposed: true };
  });
}

interface DirectMessagePanelProps {
  conversationId: string;
  /** How the API addresses the other person (`name` or `name@host`). */
  peer: string;
  /** From the conversation list, when it is there yet (a brand-new conversation isn't). */
  conversation?: Conversation;
  /** Whether the other person's profile is open beside the conversation. */
  profileOpen: boolean;
  onToggleProfile: () => void;
}

const headerButton =
  "grid h-8 w-8 place-items-center rounded-md border-0 transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-40";

/** One DM conversation: the same log and composer as a channel, with the other person in the header and beside it. */
export function DirectMessagePanel({ conversationId, peer, conversation, profileOpen, onToggleProfile }: DirectMessagePanelProps) {
  const { messages: loaded, isPending, error, refetch, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage } = useDirectMessages(conversationId, peer);
  const { data: me } = useMyProfile();
  const { data: server } = useServerInfo();
  const { send, sendSticker, retry, discard } = useSendDirectMessage(conversationId, peer);
  const edit = useEditDirectMessage(conversationId, peer);
  const remove = useDeleteDirectMessage(conversationId);
  const react = useToggleDirectReaction(conversationId);
  const call = useCall();
  const { data: users } = useUsers();
  const log = useRef<MessageLogHandle>(null);

  const home = me?.origin_server;
  const remotePeer = peer.includes("@");
  // A brand-new conversation is not in the list yet, but the person may be on this instance's member list.
  const person = users?.find((u) => (conversation ? u.user_id === conversation.peerUserId : !remotePeer && u.username === peer));
  const peerUserId = conversation?.peerUserId ?? person?.user_id;
  const username = conversation?.peerUsername ?? person?.username ?? peer.split("@")[0] ?? peer;
  const peerHost = conversation?.peerHost || person?.origin_server || (remotePeer ? peer.slice(peer.lastIndexOf("@") + 1) : (home ?? ""));
  const name = personName({ username, host: peerHost }, home);
  const host = elsewhere(peerHost, home);
  const gone = isDeletedAccount(username);
  const { blocked } = useRelation(peerUserId);
  const unblock = useUnblockUser();
  const encryption = useDmEncryption(conversationId, peer, !gone && !blocked);
  const [lockOpen, setLockOpen] = useState(false);
  const messages = useMemo(() => {
    const marked = markExposed(loaded);
    // Messages from another server are signed with the name kept here; show the one they go by, as everywhere else.
    if (!peerUserId || name === username) return marked;
    return marked.map((m) => {
      const replyTo = m.replyTo?.authorId === peerUserId ? { ...m.replyTo, authorName: name } : m.replyTo;
      return { ...m, ...(m.authorId === peerUserId && { authorName: name }), ...(replyTo && { replyTo }) };
    });
  }, [loaded, peerUserId, name, username]);
  // In a 1:1 conversation the only other person who can be typing is the peer.
  const typingNames = useTypingUsers(conversationId).length > 0 ? [name] : [];
  const typing = useTypingNotifier({ conversationId });
  const [reply, setReply] = useState<{ conversationId: string; id: string } | null>(null);
  const replyTarget = reply?.conversationId === conversationId ? messages.find((m) => m.id === reply.id) : undefined;
  if (reply && !replyTarget) setReply(null);

  // When this conversation was last read, noted before opening it counts as reading it.
  const [lastRead, setLastRead] = useState<string>();
  if (lastRead === undefined && me) {
    const state = readDmUnread(me.user_id);
    setLastRead(state.read[conversationId] ?? state.since);
  }
  const firstUnreadId = useMemo(() => (lastRead ? firstMessageAfter(messages, lastRead, me?.user_id) : undefined), [messages, lastRead, me?.user_id]);

  const { mutateAsync: editMessage } = edit;
  const { mutateAsync: toggleReaction } = react;
  const handleEdit = useCallback((id: string, text: string) => editMessage({ id, text }), [editMessage]);
  const handleReact = useCallback((id: string, emoji: string, present: boolean) => toggleReaction({ id, emoji, present }), [toggleReaction]);
  const handleReply = useCallback((id: string) => setReply({ conversationId, id }), [conversationId]);
  const cancelReply = useCallback(() => setReply(null), []);
  const loadOlder = useCallback(() => void fetchNextPage(), [fetchNextPage]);

  // The original of a reply can be further back than what is loaded: the same search a link to it does.
  const findOlder = useFindMessage();
  useLinkedMessage({
    has: (id) => messages.some((m) => m.id === id),
    settled: !isFetching,
    hasOlder: hasNextPage,
    loadOlder,
    jump: (id) => log.current?.jumpTo(id, { instant: true }),
  });

  // Either person can pin. The pins are read once there is a conversation to read them from, which also
  // tells the message menu what is pinned already.
  const { data: pinned } = usePins(conversationId, messages.length > 0, true);
  const { pin, unpin } = usePinMessage(conversationId, true);
  const pinnedIds = useMemo(() => new Set((pinned?.pins ?? []).map((p) => p.message.id)), [pinned]);
  const togglePin = useCallback(
    (id: string, pinIt: boolean) =>
      (pinIt ? pin : unpin).mutate(id, {
        onSuccess: () => showToast(pinIt ? "Message pinned." : "Message unpinned."),
        onError: (err) => showToast(classifyAuthError(err, pinIt ? "Couldn't pin the message." : "Couldn't unpin the message.").message, "error"),
      }),
    [pin, unpin],
  );

  const handleSend = async (input: { text: string; files: File[] }) => {
    typing.reset();
    const replyTo = replyTarget ? toReplyPreview(replyTarget) : undefined;
    setReply(null);
    await send({ ...input, replyTo });
  };

  // Channels both can see, asked for once a `#` is typed.
  const [tagging, setTagging] = useState(false);
  const startTagging = useCallback(() => setTagging(true), []);
  const tags = useSharedChannels(gone ? undefined : personAddress({ username, host: peerHost }, home), tagging);

  // The person may live on another instance and so be missing from the member list: then the conversation says enough.
  const directory = useMemo<MentionDirectory>(() => {
    const them = person ?? (peerUserId ? { user_id: peerUserId, username: name, origin_server: conversation?.peerHost ?? "", avatar_url: conversation?.peerAvatarUrl ?? null, profile_settings: null } : undefined);
    // The two of you can be mentioned here. Someone this server lists has a card to open; anyone else has only a name.
    const known = new Map([
      ...(me ? [...ownHandles(me), personAddress({ username: me.username, host: home }, home).toLowerCase()].map((handle) => [handle, { id: me.user_id, name: personName({ username: me.username, host: home }, home) }] as const) : []),
      ...(peerUserId ? [username, personHandle({ username, host: peerHost }, home), personAddress({ username, host: peerHost }, home)].map((handle) => [handle.toLowerCase(), { ...(person && { id: peerUserId }), name }] as const) : []),
    ]);
    return { known, taggable: tags, looks: new Map([me, them].flatMap((u) => (u ? [[u.user_id, chatLook(u)] as const] : []))) };
  }, [person, peerUserId, username, peerHost, name, me, home, tags, conversation?.peerHost, conversation?.peerAvatarUrl]);
  const mentionables = useMemo<Mentionable[]>(() => {
    const handle = personHandle({ username, host: peerHost }, home);
    return peerUserId && !gone ? [{ id: peerUserId, name, ...(handle !== name && { handle }), avatarUrl: person?.avatar_url ?? conversation?.peerAvatarUrl ?? null }] : [];
  }, [peerUserId, gone, username, peerHost, home, name, person?.avatar_url, conversation?.peerAvatarUrl]);

  // The two of you are who `from:` and `mentions:` can name here.
  const searchPeople = useMemo(
    () => [
      ...(me ? [searchPerson(me, home)] : []),
      ...(peerUserId ? [searchPerson({ user_id: peerUserId, username, origin_server: peerHost, avatar_url: conversation?.peerAvatarUrl ?? null }, home)] : []),
    ],
    [me, home, peerUserId, username, peerHost, conversation?.peerAvatarUrl],
  );

  const avatarUrl = person?.avatar_url ?? conversation?.peerAvatarUrl ?? null;
  const status = person?.status ?? conversation?.peerStatus ?? "offline";
  const voiceRoom = useVoiceRoster().get(peerUserId ?? "");
  const doing = voiceRoom ? `In voice · ${voiceRoom.channelName}` : person?.custom_status?.trim() || (person ? lastSeen(person) : PRESENCE[status].label);
  // What this server knows about them; for someone it does not list, only what the conversation says.
  const profile: CardProfile | undefined = peerUserId
    ? person
      ? { ...person, username: name }
      : { user_id: peerUserId, username: name, origin_server: peerHost, about: null, status, accent_color: null, avatar_url: avatarUrl }
    : undefined;

  // Asked once something was said: a conversation nobody has written in has no settings yet.
  const { data: keepFor } = useKeepFor(conversationId, messages.some((m) => !isLocalId(m.id)));

  const beginning = (
    <>
      <Avatar name={name} src={avatarUrl} seed={peerUserId ?? peer} size={88} frame={person && lookOf(person).ringSmall} />
      <h2 className="m-0 mt-4 max-w-full">
        <PersonName name={name} person={person} size={28} className="block text-[28px] font-semibold leading-tight text-text" />
      </h2>
      {host && <p className="m-0 mt-1 text-sm text-text-tertiary">{`${name}${host}`}</p>}
    </>
  );
  // With their profile open beside this, it is offered there.
  const relation = peerUserId && !gone && !profileOpen && <RelationButton userId={peerUserId} name={name} />;

  return (
    <MentionDirectoryContext.Provider value={directory}>
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg bg-surface" aria-label={`Conversation with ${name}`}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border-secondary px-[18px]">
        <SidebarToggle label="Conversations" />
        <Avatar name={name} src={avatarUrl} seed={peerUserId ?? peer} size={34} presence={status} activity={voiceRoom !== undefined} frame={person && lookOf(person).ringSmall} />
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="m-0 flex items-baseline gap-1.5 text-base font-semibold">
            <PersonName name={name} person={person} className="text-base text-text" />
            {host && <span className="min-w-0 shrink-[999] truncate text-xs font-normal text-text-muted">{host}</span>}
          </h1>
          {!gone && <p className={`m-0 mt-0.5 truncate text-xs ${voiceRoom ? "text-in-game" : "text-text-tertiary"}`}>{doing}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!gone && !blocked && <EncryptionLock encryption={encryption} name={name} open={lockOpen} onOpenChange={setLockOpen} />}
          {keepFor !== undefined && <DisappearingMessages conversationId={conversationId} keepFor={keepFor} name={name} remote={host !== null} />}
          {peerUserId && !gone && !blocked && (
            <Button variant="plain"
              type="button"
              aria-label={`Call ${name}`}
              title={isCallActive(call) ? "You are already on a call" : `Start an end-to-end encrypted call with ${name}`}
              disabled={isCallActive(call)}
              onClick={() => void call.startCall({ userId: peerUserId, name })}
              className={`${headerButton} bg-transparent text-text-tertiary`}
            >
              <Phone size={17} aria-hidden="true" />
            </Button>
          )}
          <PinnedMessages dm people={searchPeople} channelId={conversationId} canUnpin onUnpin={(id) => togglePin(id, false)} onJump={(message) => log.current?.jumpTo(message.id)} />
          {profile && (
            <Button variant="plain"
              type="button"
              aria-label={`${profileOpen ? "Hide" : "Show"} ${name}'s profile`}
              title={profileOpen ? "Hide profile" : "Show profile"}
              aria-pressed={profileOpen}
              onClick={onToggleProfile}
              className={`${headerButton} ${profileOpen ? "bg-surface-secondary text-text" : "bg-transparent text-text-tertiary"}`}
            >
              <UserRound size={17} aria-hidden="true" />
            </Button>
          )}
          <ChannelSearch dm channelId={conversationId} label={`@${name}`} people={searchPeople} onPick={(message) => log.current?.jumpTo(message.id)} />
        </div>
      </header>

      <CallPanel peerId={peerUserId} peerAvatarUrl={conversation?.peerAvatarUrl ?? null} />

      <MessageLog
        ref={log}
        conversationId={conversationId}
        messages={messages}
        isPending={isPending}
        error={error}
        onRetryLoad={() => void refetch()}
        hasOlder={hasNextPage}
        loadingOlder={isFetchingNextPage}
        loadOlder={loadOlder}
        me={me}
        intro={
          <div className="mb-4 mt-6 flex flex-col items-start px-[18px]">
            {beginning}
            <p className="m-0 mb-3 mt-2 text-sm text-text-tertiary">
              {keepFor ? `This is where your conversation starts. Messages disappear ${keepForLabel(keepFor)} after they are sent.` : "This is where your conversation starts."}
            </p>
            {relation}
          </div>
        }
        empty={
          <div className="m-auto flex max-w-full flex-col items-center px-6 text-center">
            {beginning}
            <p className="m-0 mb-4 mt-2 text-sm text-text-tertiary">Nothing here yet. Say hello.</p>
            {relation}
          </div>
        }
        firstUnreadId={firstUnreadId}
        onEdit={handleEdit}
        onReact={handleReact}
        deletion={remove}
        onRetrySend={retry}
        onDiscard={discard}
        onReply={handleReply}
        replyingToId={replyTarget?.id}
        onFindOlder={findOlder}
        permissions={DM_PERMISSIONS}
        pins={{ ids: pinnedIds, toggle: togglePin }}
        showToast={showToast}
      />

      {blocked && peerUserId ? (
        <div className="mx-3.5 mb-3.5 flex min-h-12 shrink-0 items-center gap-3 rounded-lg bg-surface-secondary px-4 py-2 text-sm text-text-tertiary">
          <span className="min-w-0 flex-1">You blocked {name}, so neither of you can write here.</span>
          <Button variant="secondary" size="sm" loading={unblock.isPending} onClick={() => unblock.mutate(peerUserId, { onError: (err) => showToast(classifyAuthError(err, "Couldn't unblock them.").message, "error") })}>
            Unblock
          </Button>
        </div>
      ) : (
      <>
      {!gone && <EncryptionNotice encryption={encryption} name={name} onCompare={() => setLockOpen(true)} />}
      {(gone || !isHeld(encryption)) && (
      <Composer
        channelName={name}
        target={`@${name}`}
        mentionables={mentionables}
        taggable={tags}
        onTagOpen={startTagging}
        maxLength={server?.max_message_length ?? undefined}
        maxAttachmentMB={server?.max_total_attachment_size ?? undefined}
        replyingTo={
          replyTarget
            ? { id: replyTarget.id, authorName: replyTarget.authorName, text: replyTarget.text, attachments: replyTarget.attachments, colour: directory.looks?.get(replyTarget.authorId)?.colour }
            : undefined
        }
        onShowReplied={(id) => log.current?.jumpTo(id)}
        onCancelReply={cancelReply}
        onSend={handleSend}
        stickerPlace={{ peer, theirHost: host ? peerHost : undefined }}
        onSendSticker={async (item, from) => {
          await sendSticker(item, from, replyTarget ? toReplyPreview(replyTarget) : undefined);
          setReply(null);
        }}
        onTyping={typing.notify}
        typingNames={typingNames}
      />
      )}
      </>
      )}

    </section>
    {profileOpen && profile && <PeerPanel profile={profile} listed={person !== undefined} />}
    </MentionDirectoryContext.Provider>
  );
}
