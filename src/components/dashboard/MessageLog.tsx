import { forwardRef, Fragment, useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { callLogOf } from "../../features/calls/log";
import type { PrivateAnswer } from "../../features/bots/slash";
import { withAnswers } from "../../features/bots/timeline";
import type { Message } from "../../features/messages/types";
import { groupMessages } from "../../features/messages/grouping";
import { useChatScroll } from "../../features/messages/useChatScroll";
import type { UserProfile } from "../../features/users/types";
import { copyToClipboard } from "../../lib/clipboard";
import { recordReaction } from "../../lib/reactionUsage";
import { ContextMenu } from "../ui/ContextMenu";
import { reactionOf } from "../../features/catalog/puffs";
import { EmojiPickerPopover } from "../ui/EmojiPickerPopover";
import { ErrorState, LoadingState, Button } from "@pufferblow/spines";
import { decodeTags, useChannelTags } from "../../lib/channelTags";
import { classifyAuthError } from "../../utils/authErrors";
import { JumpToPresent } from "./JumpToPresent";
import { ForwardDialog } from "./ForwardDialog";
import { DeleteMessageDialog } from "./MessageDialogs";
import { CallLogRow } from "./CallLogRow";
import { LogDivider } from "./LogDivider";
import { MessageItem, type MenuPoint } from "./MessageItem";
import { PrivateAnswerRow } from "./PrivateAnswerRow";
import { CHANNEL_PERMISSIONS, messageMenuEntries, type MessagePermissions } from "./messageMenu";

export interface MessageLogHandle {
  /** Bring a message into view and flash it (it has to be loaded): scrolling to it, or at once with `instant`. */
  jumpTo: (id: string, options?: { instant?: boolean }) => void;
  /** Go to the newest message and follow what comes next. */
  toNewest: () => void;
}

interface MessageLogProps {
  /** The channel or DM conversation; scroll position starts over when it changes. */
  conversationId: string;
  /** Oldest first. */
  messages: Message[];
  /** What bots answered to this person alone, shown between the messages. */
  privateAnswers?: readonly PrivateAnswer[];
  isPending: boolean;
  error: unknown;
  onRetryLoad: () => void;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  me: UserProfile | undefined;
  /** Shown above the first message once all history is loaded. */
  intro: ReactNode;
  /** Shown instead of the log when there are no messages at all. */
  empty: ReactNode;
  /** The first message that had not been read when the conversation was opened: a "New" line goes above it. */
  firstUnreadId?: string;
  onEdit: (id: string, text: string) => Promise<unknown>;
  onReact: (id: string, emoji: string, present: boolean) => Promise<unknown> | void;
  /** The delete mutation: the log asks for confirmation, then runs it. */
  deletion: { mutate: (id: string, options: { onSuccess: () => void }) => void; isPending: boolean; error: unknown; reset: () => void };
  onRetrySend?: (id: string) => void;
  onDiscard?: (id: string) => void;
  onReply: (id: string) => void;
  /** The message a reply is being written to: it stays marked in the log meanwhile. */
  replyingToId?: string;
  /** Goes and finds a message that is further back than what is loaded. */
  onFindOlder?: (id: string) => void;
  permissions?: MessagePermissions;
  /** Offered in the menu when the permissions allow it. */
  onReport?: (id: string) => void;
  /** Pin and unpin from the menu: the ids pinned now, and what to do. Omit where the viewer cannot pin. */
  pins?: { ids: ReadonlySet<string>; toggle: (id: string, pin: boolean) => void };
  showToast: (text: string, tone?: "info" | "error") => void;
}

const NO_ANSWERS: readonly PrivateAnswer[] = [];

/**
 * A chat log, shared by channels and DMs: the grouped messages with their hover toolbar,
 * right-click menu, reaction picker and delete confirmation, plus scrolling (follows new
 * messages, loads older ones as the top nears, jump-to-present). The header and the composer
 * belong to the caller.
 */
export const MessageLog = forwardRef<MessageLogHandle, MessageLogProps>(function MessageLog(
  {
    conversationId,
    messages,
    privateAnswers = NO_ANSWERS,
    isPending,
    error,
    onRetryLoad,
    hasOlder,
    loadingOlder,
    loadOlder,
    me,
    intro,
    empty,
    firstUnreadId,
    onEdit,
    onReact,
    deletion,
    onRetrySend,
    onDiscard,
    onReply,
    replyingToId,
    onFindOlder,
    permissions = CHANNEL_PERMISSIONS,
    onReport,
    pins,
    showToast,
  },
  ref,
) {
  const { read: readTag } = useChannelTags();
  // Everything the menu can target is held as an id and looked up in the live list, so a message
  // edited, deleted or updated in real time can never leave a stale copy behind.
  const [menu, setMenu] = useState<({ id: string } & MenuPoint) | null>(null);
  const [picker, setPicker] = useState<({ id: string } & MenuPoint) | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [forwardId, setForwardId] = useState<string | null>(null);

  const rows = useMemo(() => withAnswers(groupMessages(messages), privateAnswers, hasOlder), [messages, privateAnswers, hasOlder]);

  const byId = (id: string | null) => (id === null ? undefined : messages.find((m) => m.id === id));
  const menuMessage = byId(menu?.id ?? null);
  const pickerMessage = byId(picker?.id ?? null);
  const deleteTarget = byId(deleteId);
  const forwardTarget = byId(forwardId);

  // A message that disappears (deleted elsewhere, history refetched) takes its menu and dialog with it.
  if (menu && !menuMessage) setMenu(null);
  if (picker && !pickerMessage) setPicker(null);

  /** Toggles the reaction on the message the picker was opened for, then closes it. */
  const react = (key: string) => {
    if (!pickerMessage) return;
    const present = pickerMessage.reactions.some((r) => r.emoji === key && me !== undefined && r.userIds.includes(me.user_id));
    handleReaction(pickerMessage.id, key, !present);
    setPicker(null);
  };
  if (deleteId && !deleteTarget) setDeleteId(null);
  if (forwardId && !forwardTarget) setForwardId(null);

  // Stable callbacks let memoised rows skip re-rendering when something else changes.
  const handleReaction = useCallback(
    (id: string, emoji: string, present: boolean) => {
      if (present) recordReaction(emoji);
      const result = onReact(id, emoji, present);
      if (result) result.catch((err: unknown) => showToast(classifyAuthError(err, "Couldn't update the reaction.").message, "error"));
    },
    [onReact, showToast],
  );
  const handleOpenMenu = useCallback((id: string, point: MenuPoint) => setMenu({ id, ...point }), []);
  const handleOpenPicker = useCallback((id: string, point: MenuPoint) => setPicker({ id, ...point }), []);
  const handleEditingChange = useCallback((id: string, editing: boolean) => setEditingId(editing ? id : null), []);
  const { reset: resetDelete } = deletion;
  const requestDelete = useCallback(
    (id: string) => {
      resetDelete();
      setDeleteId(id);
    },
    [resetDelete],
  );

  const copy = async (text: string, done: string) => {
    const ok = await copyToClipboard(text);
    showToast(ok ? done : "Couldn't copy to the clipboard.", ok ? "info" : "error");
  };

  const scroll = useChatScroll({ conversationId, messages, myUserId: me?.user_id, hasOlder, loadingOlder, loadOlder });
  const { scrollerRef, release, jumpToBottom } = scroll;

  const jumpTo = useCallback(
    (id: string, { instant = false }: { instant?: boolean } = {}) => {
      const row = Array.from(scrollerRef.current?.querySelectorAll<HTMLElement>("[data-message-id]") ?? []).find((el) => el.dataset.messageId === id);
      if (!row && !instant && onFindOlder) {
        onFindOlder(id);
        return;
      }
      if (!row) {
        showToast("That message is further back than what's loaded. Load older messages to reach it.", "info");
        return;
      }
      release();
      row.scrollIntoView({ block: "center", behavior: instant ? "auto" : "smooth" });
      row.focus({ preventScroll: true });
      row.classList.add("bg-primary/15");
      setTimeout(() => row.classList.remove("bg-primary/15"), 1800);
    },
    [showToast, scrollerRef, release, onFindOlder],
  );
  useImperativeHandle(ref, () => ({ jumpTo, toNewest: jumpToBottom }), [jumpTo, jumpToBottom]);

  /** The menu of one message; `at` is where its emoji picker opens. */
  const entriesFor = (message: Message, at: MenuPoint) =>
    messageMenuEntries(
      message,
      me,
      {
        react: (emoji, present) => handleReaction(message.id, emoji, present),
        openPicker: () => setPicker({ id: message.id, ...at }),
        reply: () => onReply(message.id),
        forward: () => setForwardId(message.id),
        copyText: () => void copy(decodeTags(message.text, readTag).text, "Message text copied."),
        copyId: () => void copy(message.id, "Message ID copied."),
        edit: () => setEditingId(message.id),
        requestDelete: () => requestDelete(message.id),
        report: () => onReport?.(message.id),
        pin: pins && message.status === undefined ? { pinned: pins.ids.has(message.id), toggle: () => pins.toggle(message.id, !pins.ids.has(message.id)) } : undefined,
      },
      onReport ? permissions : { ...permissions, canReport: () => false },
    );

  // The keys written in the menu also work on a focused message, for exactly the actions its menu would offer.
  const runShortcut = useRef<(id: string, key: string) => boolean>(() => false);
  useLayoutEffect(() => {
    runShortcut.current = (id, key) => {
      const message = byId(id);
      const entry = message && entriesFor(message, { x: 0, y: 0 }).find((e) => e.kind === "item" && e.shortcut?.key === key);
      if (entry?.kind !== "item") return false;
      entry.onSelect();
      return true;
    };
  });
  const handleShortcut = useCallback((id: string, key: string) => runShortcut.current(id, key), []);

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scrollerRef} onScroll={scroll.onScroll} data-message-list className="flex min-h-0 flex-1 flex-col overflow-y-auto py-2.5">
          {isPending ? (
            <LoadingState message="Loading messages…" shape="messages" />
          ) : error && messages.length === 0 ? (
            <ErrorState title="Couldn't load messages" message={classifyAuthError(error, "Try again.").message} onRetry={onRetryLoad} />
          ) : rows.length === 0 ? (
            empty
          ) : (
            <div ref={scroll.contentRef} className="mt-auto">
              {/* Older history loads as this comes within reach; the button is the fallback. */}
              <div ref={scroll.topSentinelRef} aria-hidden="true" className="h-px" />
              {hasOlder ? (
                <Button variant="plain"
                  type="button"
                  onClick={scroll.requestOlder}
                  disabled={loadingOlder}
                  className="mx-auto mb-3 mt-1 flex items-center gap-2 rounded-full bg-surface-secondary px-4 py-1.5 text-sm text-text-tertiary hover:text-text disabled:opacity-60"
                >
                  {loadingOlder && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                  {loadingOlder ? "Loading older messages…" : "Load older messages"}
                </Button>
              ) : (
                intro
              )}
              {rows.map((row) => {
                if (row.kind === "answer")
                  return (
                    <Fragment key={row.answer.id}>
                      {row.startsDay && <LogDivider date={row.answer.createdAt} unread={false} />}
                      <PrivateAnswerRow answer={row.answer} />
                    </Fragment>
                  );
                const { message, startsGroup, startsDay } = row;
                const isFirstUnread = message.id === firstUnreadId;
                const divider = (startsDay || isFirstUnread) && <LogDivider date={startsDay ? message.sentAt : undefined} unread={isFirstUnread} />;
                // A call's line is drawn as what happened, not as something a person said.
                const call = callLogOf(message.attachments);
                if (call)
                  return (
                    <Fragment key={message.id}>
                      {divider}
                      <CallLogRow message={message} log={call} myUserId={me?.user_id} />
                    </Fragment>
                  );
                return (
                  <Fragment key={message.id}>
                    {divider}
                    <MessageItem
                      message={message}
                      isGroupStart={startsGroup || isFirstUnread}
                      myUserId={me?.user_id}
                      onEdit={onEdit}
                      onToggleReaction={handleReaction}
                      onOpenMenu={handleOpenMenu}
                      onOpenPicker={handleOpenPicker}
                      editing={editingId === message.id}
                      onEditingChange={handleEditingChange}
                      onRetry={onRetrySend}
                      onDiscard={onDiscard}
                      onReply={onReply}
                      onForward={setForwardId}
                      onShortcut={handleShortcut}
                      marked={replyingToId === message.id || menu?.id === message.id}
                      onJumpTo={jumpTo}
                    />
                  </Fragment>
                );
              })}
            </div>
          )}
        </div>
        {scroll.showJumpButton && <JumpToPresent unseen={scroll.unseen} onClick={scroll.jumpToBottom} />}
      </div>

      {menu && menuMessage && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label="Message actions"
          onClose={() => setMenu(null)}
          entries={entriesFor(menuMessage, { x: menu.x, y: menu.y })}
        />
      )}

      {picker && pickerMessage && (
        <EmojiPickerPopover
          x={picker.x}
          y={picker.y}
          onClose={() => setPicker(null)}
          onSelect={(emoji) => react(emoji)}
          onCustom={(item) => react(reactionOf(item))}
          onSticker={(item) => react(reactionOf(item))}
        />
      )}

      {forwardTarget && <ForwardDialog message={forwardTarget} onClose={() => setForwardId(null)} />}

      {deleteTarget && (
        <DeleteMessageDialog
          message={deleteTarget}
          busy={deletion.isPending}
          error={deletion.error ? classifyAuthError(deletion.error, "Couldn't delete the message.").message : undefined}
          onClose={() => setDeleteId(null)}
          onConfirm={() =>
            deletion.mutate(deleteTarget.id, {
              onSuccess: () => {
                setDeleteId(null);
                showToast("Message deleted.");
              },
            })
          }
        />
      )}
    </>
  );
});
