import { chatLook } from "../../features/users/nameColour";
import { MentionDirectoryContext, type MentionDirectory } from "../../lib/mentions";
import { useCallback, useMemo, useRef, useState } from "react";
import { AtSign, Phone } from "lucide-react";
import { isCallActive, useCall } from "../../features/calls/callContext";
import type { Conversation } from "../../features/dms/api";
import {
  useDeleteDirectMessage,
  useDirectMessages,
  useEditDirectMessage,
  useSendDirectMessage,
  useToggleDirectReaction,
} from "../../features/dms/hooks";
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
import { Composer } from "./Composer";
import { MessageLog, type MessageLogHandle } from "./MessageLog";
import { PinnedMessages } from "./PinnedMessages";
import type { MessagePermissions } from "./messageMenu";
import { SidebarToggle } from "../../features/navigation/sidebarDrawer";
import { Button } from "@pufferblow/spines";

/** In a private conversation you can edit and delete only your own messages; there is no one to report to. */
const DM_PERMISSIONS: MessagePermissions = {
  canEdit: (message, viewer) => viewer !== undefined && message.authorId === viewer.user_id,
  canDelete: (message, viewer) => viewer !== undefined && message.authorId === viewer.user_id,
  canReport: () => false,
};

interface DirectMessagePanelProps {
  conversationId: string;
  /** How the API addresses the other person (`name` or `name@host`). */
  peer: string;
  /** From the conversation list, when it is there yet (a brand-new conversation isn't). */
  conversation?: Conversation;
}

/** One DM conversation: the same log and composer as a channel, with the other person in the header. */
export function DirectMessagePanel({ conversationId, peer, conversation }: DirectMessagePanelProps) {
  const { messages, isPending, error, refetch, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage } = useDirectMessages(conversationId, peer);
  const { data: me } = useMyProfile();
  const { data: server } = useServerInfo();
  const { send, retry, discard } = useSendDirectMessage(conversationId, peer);
  const edit = useEditDirectMessage(conversationId);
  const remove = useDeleteDirectMessage(conversationId);
  const react = useToggleDirectReaction(conversationId);
  const call = useCall();
  const { data: users } = useUsers();
  const log = useRef<MessageLogHandle>(null);

  const name = conversation?.peerUsername ?? peer.split("@")[0] ?? peer;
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

  // A brand-new conversation is not in the list yet, but the person is on this instance's member list.
  const peerUserId = conversation?.peerUserId ?? (peer.includes("@") ? undefined : users?.find((u) => u.username === peer)?.user_id);

  // The person may live on another instance and so be missing from the member list: then the conversation says enough.
  const directory = useMemo<MentionDirectory>(() => {
    const listed = users?.find((u) => u.user_id === peerUserId);
    const them = listed ?? (peerUserId ? { user_id: peerUserId, username: name, origin_server: conversation?.peerHost ?? "", avatar_url: conversation?.peerAvatarUrl ?? null, profile_settings: null } : undefined);
    return { known: new Set(), looks: new Map([me, them].flatMap((u) => (u ? [[u.user_id, chatLook(u)] as const] : []))) };
  }, [users, peerUserId, name, me, conversation?.peerHost, conversation?.peerAvatarUrl]);

  // The two of you are who `from:` and `mentions:` can name here.
  const searchPeople = useMemo(
    () => [
      ...(me ? [{ id: me.user_id, name: me.username, avatarUrl: me.avatar_url }] : []),
      ...(peerUserId ? [{ id: peerUserId, name, avatarUrl: conversation?.peerAvatarUrl ?? null }] : []),
    ],
    [me, peerUserId, name, conversation?.peerAvatarUrl],
  );

  const avatar = <Avatar name={name} src={conversation?.peerAvatarUrl ?? null} seed={conversation?.peerUserId ?? peer} size={80} />;

  return (
    <MentionDirectoryContext.Provider value={directory}>
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg bg-surface" aria-label={`Conversation with ${name}`}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border-secondary px-[18px]">
        <SidebarToggle label="Conversations" />
        <AtSign size={18} className="text-text-tertiary" aria-hidden="true" />
        <Avatar name={name} src={conversation?.peerAvatarUrl ?? null} seed={conversation?.peerUserId ?? peer} size={26} presence={conversation?.peerStatus} />
        <h1 className="m-0 text-xl font-semibold">{name}</h1>
        {peer.includes("@") && <span className="truncate text-xs text-text-muted">@{peer}</span>}
        <div className="ml-auto flex items-center gap-1">
          <PinnedMessages dm channelId={conversationId} canUnpin onUnpin={(id) => togglePin(id, false)} onJump={(message) => log.current?.jumpTo(message.id)} />
          <ChannelSearch dm channelId={conversationId} label={`@${name}`} people={searchPeople} onPick={(message) => log.current?.jumpTo(message.id)} />
          {peerUserId && (
            <Button variant="plain"
              type="button"
              aria-label={`Call ${name}`}
              title={isCallActive(call) ? "You are already on a call" : `Start an end-to-end encrypted call with ${name}`}
              disabled={isCallActive(call)}
              onClick={() => void call.startCall({ userId: peerUserId, name })}
              className="grid h-8 w-8 place-items-center rounded-md border-0 bg-transparent text-text-tertiary transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-40"
            >
              <Phone size={17} aria-hidden="true" />
            </Button>
          )}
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
          <div className="mb-4 mt-2 px-[18px]">
            <div className="mb-3">{avatar}</div>
            <h2 className="m-0 font-display text-2xl font-normal text-text">{name}</h2>
            <p className="m-0 mt-1 text-sm text-text-muted">
              This is the beginning of your direct message history with <b className="text-text-secondary">{name}</b>.
            </p>
          </div>
        }
        empty={
          <div className="m-auto flex flex-col items-center px-6 text-center">
            {avatar}
            <p className="m-0 mt-3 text-sm text-text-muted">
              No messages with <b className="text-text-secondary">{name}</b> yet. Say hello.
            </p>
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

      <Composer
        channelName={name}
        target={`@${name}`}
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
        onTyping={typing.notify}
        typingNames={typingNames}
      />

    </section>
    </MentionDirectoryContext.Provider>
  );
}
