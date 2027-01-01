import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellOff, Timer, Users } from "lucide-react";
import { useNavigate } from "react-router";
import { usePinMessage, usePins } from "../../features/channels/pins";
import { describeWait, countdown, useSlowMode } from "../../features/channels/slowMode";
import { useChannelCommands, usePrivateAnswers } from "../../features/bots/hooks";
import { useConnectionStatus } from "../../features/realtime/connection";
import { useMessageCommands } from "../../features/realtime/commandsContext";
import { ChannelIcon } from "../channels/ChannelIcon";
import { useChannels, useMarkChannelRead, useUnreadCounts } from "../../features/channels/hooks";
import { useChannelPings, useMuteChannel, useMutedChannels } from "../../features/notifications/hooks";
import { hasText, type Channel } from "../../features/channels/types";
import type { Message } from "../../features/messages/types";
import { useFindMessage, useLinkedMessage } from "../../features/messages/linkedMessage";
import { useFirstUnread } from "../../features/messages/firstUnread";
import { toReplyPreview } from "../../features/messages/replies";
import { useDeleteMessage, useEditMessage, useMessages, useReportMessage, useSendMessage, useToggleReaction } from "../../features/messages/hooks";
import { useServerInfo } from "../../features/server/hooks";
import { useTypingUsers } from "../../features/typing/store";
import { useTypingNotifier } from "../../features/typing/useTypingNotifier";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { Button } from "@pufferblow/spines";
import { chatLook } from "../../features/users/nameColour";
import { canMentionEveryone, isServerOwner, shownBadge } from "../../features/users/roles";
import { taggable } from "../../lib/channelTags";
import { EVERYONE, MentionDirectoryContext, type Mentionable, type MentionDirectory } from "../../lib/mentions";
import { isKeptName, ownHandles, personHandle, personName } from "../../lib/personName";
import { showToast } from "../../lib/toast";
import { HealthBanner } from "../instance/HealthBanner";
import { classifyAuthError } from "../../utils/authErrors";
import { ChannelSearch } from "./ChannelSearch";
import { searchPerson } from "./searchPerson";
import { PinnedMessages } from "./PinnedMessages";
import { Composer, type SlashCommands } from "./Composer";
import { ReportMessageDialog } from "./MessageDialogs";
import { MessageLog, type MessageLogHandle } from "./MessageLog";
import { SidebarToggle } from "../../features/navigation/sidebarDrawer";

interface ChatPanelProps {
  channel: Channel;
  /** Whether the member list is showing on the right. */
  membersOpen?: boolean;
  onToggleMembers?: () => void;
}

/** The same message when every name on it is already right, so rows that did not change are not drawn again. */
function withShownNames(message: Message, names: ReadonlyMap<string, string>): Message {
  // Only names kept for people from elsewhere differ; a bot writes under its owner's id with a name of its own.
  const shown = (id: string, name: string) => (isKeptName(name) ? (names.get(id) ?? name) : name);
  const author = shown(message.authorId, message.authorName);
  const replied = message.replyTo && shown(message.replyTo.authorId, message.replyTo.authorName);
  if (author === message.authorName && replied === message.replyTo?.authorName) return message;
  return { ...message, authorName: author, ...(message.replyTo && replied !== undefined ? { replyTo: { ...message.replyTo, authorName: replied } } : {}) };
}

export function ChatPanel({ channel, membersOpen = false, onToggleMembers }: ChatPanelProps) {
  const channelId = channel.channel_id;
  const { messages: loaded, isPending, error, refetch, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage } = useMessages(channelId);
  const { data: me } = useMyProfile();
  const { data: users } = useUsers();
  const { data: allChannels } = useChannels();
  const navigate = useNavigate();
  // Who `from:` and `mentions:` can name, and which channels `in:` can.
  const home = me?.origin_server;
  const searchPeople = useMemo(() => (users ?? []).map((u) => searchPerson(u, home)), [users, home]);
  const searchChannels = useMemo(() => (allChannels ?? []).filter(hasText).map((c) => ({ id: c.channel_id, name: c.channel_name })), [allChannels]);

  const tags = useMemo(() => (allChannels ?? []).filter(hasText).map((c) => taggable(c)), [allChannels]);

  // Who can be mentioned here, and who the log should recognise as a mention.
  const mentionables = useMemo<Mentionable[]>(() => {
    const people = (users ?? []).map(({ user_id: id, username, origin_server: host, avatar_url: avatarUrl }) => {
      const handle = personHandle({ username, host }, home);
      return { id, name: personName({ username, host }, home), ...(handle !== username && { handle }), avatarUrl };
    });
    return canMentionEveryone(me) ? [{ id: EVERYONE, name: EVERYONE, avatarUrl: null, everyone: true }, ...people] : people;
  }, [users, me, home]);
  const directory = useMemo<MentionDirectory>(
    () => ({
      me: me && ownHandles(me),
      // Messages name people from other servers by address, or (older ones) by the name kept for them here.
      known: new Map(
        (users ?? []).flatMap((u) => {
          const person = { username: u.username, host: u.origin_server };
          return [u.username, personHandle(person, home)].map((handle) => [handle.toLowerCase(), { id: u.user_id, name: personName(person, home) }] as const);
        }),
      ),
      taggable: tags,
      hosts: new Map((users ?? []).flatMap((u) => (u.origin_server ? [[u.user_id, u.origin_server] as const] : []))),
      home,
      roles: new Map((users ?? []).flatMap((u) => {
        const role = shownBadge(u);
        return role ? [[u.user_id, { name: role.name, badge: role.badge }] as const] : [];
      })),
      avatars: new Map((users ?? []).map((u) => [u.user_id, u.avatar_url ?? null] as const)),
      looks: new Map((users ?? []).map((u) => [u.user_id, chatLook(u)] as const)),
    }),
    [users, me, home, tags],
  );
  // People from another server write under the name kept for them here; show the one they go by.
  const names = useMemo(
    () => new Map((users ?? []).map((u) => [u.user_id, personName({ username: u.username, host: u.origin_server }, home)] as const)),
    [users, home],
  );
  const messages = useMemo(() => loaded.map((m) => withShownNames(m, names)), [loaded, names]);
  const { data: server } = useServerInfo();

  const typingIds = useTypingUsers(channelId);
  const typingNames = useMemo(
    () => typingIds.map((id) => names.get(id) ?? "Someone"),
    [typingIds, names],
  );
  const typing = useTypingNotifier({ channelId });

  const { send, sendSticker, retry, discard } = useSendMessage(channelId);
  const edit = useEditMessage(channelId);
  const remove = useDeleteMessage(channelId);
  const react = useToggleReaction(channelId);
  const report = useReportMessage();
  const markRead = useMarkChannelRead();
  const log = useRef<MessageLogHandle>(null);

  const [reportId, setReportId] = useState<string | null>(null);
  // Held with its channel so switching channels can't carry a reply over.
  const [reply, setReply] = useState<{ channelId: string; id: string } | null>(null);

  const byId = (id: string | null) => (id === null ? undefined : messages.find((m) => m.id === id));
  const reportTarget = byId(reportId);
  const replyTarget = reply?.channelId === channelId ? byId(reply.id) : undefined;
  if (reportId && !reportTarget) setReportId(null);
  if (reply && !replyTarget) setReply(null);

  // Stable callbacks let memoised rows skip re-rendering when something else changes.
  const { mutateAsync: editMessage } = edit;
  const { mutateAsync: toggleReaction } = react;
  const handleEdit = useCallback((id: string, text: string) => editMessage({ id, text }), [editMessage]);
  const handleReact = useCallback((id: string, emoji: string, present: boolean) => toggleReaction({ id, emoji, present }), [toggleReaction]);
  const handleReply = useCallback((id: string) => setReply({ channelId, id }), [channelId]);
  const cancelReply = useCallback(() => setReply(null), []);
  const handleReport = useCallback(
    (id: string) => {
      report.reset();
      setReportId(id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `report` is a new object each render
    [],
  );
  const loadOlder = useCallback(() => void fetchNextPage(), [fetchNextPage]);

  // Moderators don't wait, and an instance without slow mode sends no number.
  const canPin = isServerOwner(me) || (me?.resolved_privileges ?? []).includes("moderate_content");
  const slowSeconds = canPin ? 0 : (channel.slow_mode_seconds ?? 0);
  const slowMode = useSlowMode(channelId, slowSeconds);

  /** Sends, as a reply when one is being written; the composer only clears once this resolves. */
  const handleSend = async (input: { text: string; files: File[] }) => {
    typing.reset();
    slowMode.sent();
    await send({ ...input, replyTo: replyTarget ? toReplyPreview(replyTarget) : undefined });
    setReply(null);
  };

  // Bots' commands and the answers they give one person both go over the live connection.
  const live = useMessageCommands();
  const { data: privateAnswers } = usePrivateAnswers(channelId, useConnectionStatus() === "connected");
  const { data: botCommands, refetch: askForCommands } = useChannelCommands(channelId);
  const openSlash = useCallback(() => void askForCommands(), [askForCommands]);
  const slash = useMemo<SlashCommands | undefined>(
    () =>
      live
        ? {
            commands: botCommands ?? [],
            onOpen: openSlash,
            onRun: async (command, values) => {
              await live.invokeCommand(channelId, command, values);
              log.current?.toNewest();
              showToast(`Sent /${command.name} to ${command.botName}.`);
            },
            channels: searchChannels,
          }
        : undefined,
    [live, botCommands, openSlash, channelId, searchChannels],
  );

  // Where the reader left off. That needs the server's count and messages, not the copies kept from last time, and
  // has to be known before the channel is marked read, which clears the count.
  const unread = useUnreadCounts();
  const settled = !isFetching && !unread.isFetching;
  const { known: placeKnown, id: firstUnreadId } = useFirstUnread(messages, settled ? (unread.data?.[channelId] ?? 0) : undefined, me?.user_id);

  // Keep the channel read while it is open: once on entry, and again as new messages arrive.
  const newestId = messages.at(-1)?.id;
  useEffect(() => {
    if (newestId !== undefined && placeKnown) markRead.mutate(channelId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `markRead` is a new object each render
  }, [channelId, newestId, placeKnown]);

  // A reply or ping that lands while you are reading this channel is seen the moment it arrives.
  const pingsHere = useChannelPings()[channelId] ?? 0;
  useEffect(() => {
    if (pingsHere > 0) markRead.mutate(channelId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `markRead` is a new object each render
  }, [channelId, pingsHere]);

  // Opened from the inbox for one message: go to it.
  useLinkedMessage({
    has: (id) => byId(id) !== undefined,
    settled: !isFetching,
    hasOlder: hasNextPage,
    loadOlder,
    jump: (id) => log.current?.jumpTo(id, { instant: true }),
  });

  // The original of a reply can be further back than what is loaded: the same search a link to it does.
  const findOlder = useFindMessage();

  const muted = useMutedChannels().has(channelId);
  const { mutate: setMuted } = useMuteChannel();
  // Moderators pin; everyone sees what is pinned. The list is read once it is first opened, and the
  // menu's "Pin" needs to know what is pinned already, so the channel's pins are read for moderators.
  const { data: pinned } = usePins(channelId, canPin);
  const { pin, unpin } = usePinMessage(channelId);
  const pinnedIds = useMemo(() => new Set((pinned?.pins ?? []).map((p) => p.message.id)), [pinned]);
  const togglePin = useCallback(
    (id: string, pinIt: boolean) =>
      (pinIt ? pin : unpin).mutate(id, {
        onSuccess: () => showToast(pinIt ? "Message pinned." : "Message unpinned."),
        onError: (err) => showToast(classifyAuthError(err, pinIt ? "Couldn't pin the message." : "Couldn't unpin the message.").message, "error"),
      }),
    [pin, unpin],
  );

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg bg-surface" aria-label={`#${channel.channel_name}`}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border-secondary px-[18px]">
        <SidebarToggle />
        <ChannelIcon type={channel.channel_type} isPrivate={channel.is_private} size={18} className="text-text-tertiary" />
        <h1 className="m-0 text-xl font-semibold">{channel.channel_name}</h1>
        {channel.topic && <p className="m-0 min-w-0 flex-1 truncate text-sm text-text-tertiary">{channel.topic}</p>}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="plain"
            type="button"
            aria-label={muted ? "Unmute channel" : "Mute channel"}
            aria-pressed={muted}
            title={muted ? "Muted. Unmute to get notifications again" : "Mute this channel"}
            onClick={() => setMuted({ channelId, muted: !muted })}
            className={`grid h-8 w-8 place-items-center rounded-md transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus ${muted ? "text-text" : "text-text-tertiary"}`}
          >
            {muted ? <BellOff size={17} aria-hidden="true" /> : <Bell size={17} aria-hidden="true" />}
          </Button>
          <PinnedMessages channelId={channelId} canUnpin={canPin} onUnpin={(id) => togglePin(id, false)} onJump={(message) => log.current?.jumpTo(message.id)} />
          <ChannelSearch
            channelId={channelId}
            label={`#${channel.channel_name}`}
            people={searchPeople}
            channels={searchChannels}
            onPick={(message: Message) => (message.channelId === channelId ? log.current?.jumpTo(message.id) : navigate(`/dashboard/channels/${encodeURIComponent(message.channelId)}`))}
          />
          {onToggleMembers && (
            <Button variant="plain"
              type="button"
              aria-label={membersOpen ? "Hide member list" : "Show member list"}
              aria-pressed={membersOpen}
              title={membersOpen ? "Hide member list" : "Show member list"}
              onClick={onToggleMembers}
              className={`grid h-8 w-8 place-items-center rounded-md transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus ${
                membersOpen ? "bg-surface-secondary text-primary" : "text-text-tertiary"
              }`}
            >
              <Users size={17} aria-hidden="true" />
            </Button>
          )}
        </div>
      </header>

      <MentionDirectoryContext.Provider value={directory}>
      <MessageLog
        ref={log}
        conversationId={channelId}
        messages={messages}
        privateAnswers={privateAnswers}
        isPending={isPending}
        error={error}
        onRetryLoad={() => void refetch()}
        hasOlder={hasNextPage}
        loadingOlder={isFetchingNextPage}
        loadOlder={loadOlder}
        me={me}
        intro={
          <div className="mb-4 mt-2 px-[18px]">
            <div className="mb-3 grid size-14 place-items-center rounded-full bg-surface-secondary">
              <ChannelIcon type={channel.channel_type} isPrivate={channel.is_private} size={26} className="text-text-tertiary" />
            </div>
            <h2 className="m-0 font-display text-2xl font-normal text-text">Welcome to #{channel.channel_name}</h2>
            <p className="m-0 mt-1 text-sm text-text-muted">This is the start of the #{channel.channel_name} channel.</p>
          </div>
        }
        empty={<p className="m-auto text-sm text-text-muted">No messages in #{channel.channel_name} yet. Say hello.</p>}
        firstUnreadId={firstUnreadId}
        onEdit={handleEdit}
        onReact={handleReact}
        deletion={remove}
        onRetrySend={retry}
        onDiscard={discard}
        onReply={handleReply}
        replyingToId={replyTarget?.id}
        onFindOlder={findOlder}
        onReport={handleReport}
        pins={canPin ? { ids: pinnedIds, toggle: togglePin } : undefined}
        showToast={showToast}
      />
      </MentionDirectoryContext.Provider>

      <HealthBanner />
      {slowSeconds > 0 && (
        <p className="m-0 flex items-center gap-1.5 px-[18px] pb-1.5 text-sm text-text-tertiary">
          <Timer size={14} aria-hidden="true" />
          {slowMode.left > 0 ? <span className="tabular-nums">Slow mode: you can send again in {countdown(slowMode.left)}</span> : `Slow mode: one message every ${describeWait(slowSeconds)}`}
        </p>
      )}
      <Composer
        slash={slash}
        waiting={slowMode.left > 0}
        channelName={channel.channel_name}
        mentionables={mentionables}
        taggable={tags}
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
        stickerPlace={{ channelId }}
        onSendSticker={async (item, from) => {
          if (slowMode.left > 0) return showToast(`Slow mode is on. You can send again in ${countdown(slowMode.left)}.`, "error");
          slowMode.sent();
          await sendSticker(item.sticker_id, replyTarget ? toReplyPreview(replyTarget) : undefined, from);
          setReply(null);
        }}
        onTyping={typing.notify}
        typingNames={typingNames}
      />

      {reportTarget && (
        <ReportMessageDialog
          message={reportTarget}
          busy={report.isPending}
          error={report.error ? classifyAuthError(report.error, "Couldn't send the report.").message : undefined}
          onClose={() => setReportId(null)}
          onSubmit={(category, description) =>
            report.mutate(
              { id: reportTarget.id, category, description },
              {
                onSuccess: () => {
                  setReportId(null);
                  showToast("Report sent. Thank you.");
                },
              },
            )
          }
        />
      )}

    </section>
  );
}
