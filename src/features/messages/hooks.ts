import { useCallback } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { uploadProgress } from "../transfers/store";
import { hasServerFilters, type ServerFilters } from "../../lib/searchFilters";
import { searchDirectMessages } from "../dms/read";
import { loadMessages, reportMessage, searchMessages, sendMessage } from "./api";
import { describeFailure } from "./failure";
import { passFor, type StickerOrigin } from "../catalog/outside";
import { getServerInfo } from "../server/api";
import { serverKeys } from "../server/hooks";
import { useMessageCommands } from "../realtime/commandsContext";
import { finishPictures } from "../pictures/convert";
import type { ServerInfo } from "../server/types";
import { userKeys } from "../users/hooks";
import type { UserProfile } from "../users/types";
import {
  failPending,
  flattenMessages,
  messageKeys,
  patchMessage,
  removeMessage,
  restartPending,
  setReactions,
  settlePending,
  upsertMessage,
  type MessageCache,
} from "./cache";
import { dropQueuedReactions, heldFiles, holdFiles, isLocalId, localIdFor, queueReaction, releaseFiles, takeQueuedReactions, toggleReaction } from "./pending";
import type { Message, ReplyPreview, StickerToSend } from "./types";

export function useMessages(channelId: string) {
  const query = useInfiniteQuery({
    queryKey: messageKeys.channel(channelId),
    queryFn: ({ pageParam }) => loadMessages(channelId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: Infinity, // kept fresh by the realtime socket; refetched on reconnect
  });

  return { ...query, messages: flattenMessages(query.data) };
}

/**
 * The newest messages of a channel, for a quick look (the inbox) without opening it. Separate from the
 * channel's own history, which is kept live; this one is read when asked for and goes stale quickly.
 */
export function useRecentMessages(channelId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["messages", "recent", channelId] as const,
    queryFn: async () => (await loadMessages(channelId, null)).messages,
    enabled,
    staleTime: 15_000,
  });
}

/** The server refuses shorter queries. */
export const MIN_SEARCH_LENGTH = 2;

/** Searches a channel (or a DM conversation) for `query`, narrowed by `filters`; either may be empty, not both. */
export function useMessageSearch(channelId: string, query: string, dm = false, filters: ServerFilters = {}, enabled = true) {
  const client = useQueryClient();
  return useQuery({
    queryKey: ["messages", "search", channelId, query, filters] as const,
    queryFn: async () => (dm ? await searchDirectMessages(client, channelId, query, 20, filters) : null) ?? searchMessages(channelId, query, 20, dm, filters),
    enabled: enabled && (query.length >= MIN_SEARCH_LENGTH ? true : query.length === 0 && hasServerFilters(filters)),
    staleTime: 30_000,
  });
}

/** Typed `setQueryData` for one channel's message cache. */
function useMessageCache(channelId: string) {
  const queryClient = useQueryClient();
  return (update: (cache: MessageCache | undefined) => MessageCache | undefined) =>
    queryClient.setQueryData<MessageCache>(messageKeys.channel(channelId), update);
}

export interface SendInput {
  text: string;
  files?: File[];
  /** The message this replies to (its preview is shown on the pending row straight away). */
  replyTo?: ReplyPreview;
}

/** What a send request says about one sticker: its id, or for another server's, the pass that server gives for it. */
export async function stickerToSend(queryClient: QueryClient, stickerId: string, from?: StickerOrigin): Promise<StickerToSend> {
  if (!from) return { stickerIds: [stickerId] };
  const here = await queryClient.ensureQueryData({ queryKey: serverKeys.info, queryFn: getServerInfo });
  return { outsideSticker: { server: from.host, pass: await passFor(stickerId, from, here.server_id) } };
}

/**
 * Sends with an optimistic message. The composer clears at once; the row shows as pending (with
 * on-device previews of any files), becomes the server's message once it has it, or turns into a
 * failed row with Retry. Every send carries a nonce that a retry reuses, so a message the server
 * did commit is never posted twice.
 *
 * Text goes over the socket; attachments cannot, so a message with files goes through the HTTP
 * upload route (which honours the nonce too).
 */
export function useSendMessage(channelId: string) {
  const queryClient = useQueryClient();
  const commands = useMessageCommands();
  const update = useMessageCache(channelId);

  const post = useCallback(
    async (input: { text: string; files: File[]; nonce: string; replyToMessageId?: string; onUploadProgress?: (loaded: number, total: number) => void }) =>
      input.files.length || !commands
        ? sendMessage(channelId, { ...input, files: await finishPictures(input.files, queryClient.getQueryData<ServerInfo>(serverKeys.info)) })
        : commands.createMessage({ channelId, content: input.text, nonce: input.nonce, replyToMessageId: input.replyToMessageId }),
    [commands, channelId, queryClient],
  );

  // Reactions added while the message was pending, sent now that it has its real id. The row keeps
  // showing them meanwhile; if one can't be added, the row falls back to what the server has.
  const flushReactions = useCallback(
    async (localId: string, message: Message) => {
      const emojis = takeQueuedReactions(localId);
      let reactions = message.reactions;
      for (const emoji of emojis) {
        try {
          reactions = await requireCommands(commands).setReaction(channelId, message.id, emoji, true);
        } catch {
          // The message itself is sent; a lost reaction is not worth an error.
        }
      }
      if (emojis.length) update((cache) => setReactions(cache, message.id, reactions));
    },
    [commands, channelId, update],
  );

  const deliver = useCallback(
    async (localId: string, nonce: string, text: string, replyToMessageId?: string) => {
      try {
        const message = await post({
          text,
          files: heldFiles(localId),
          nonce,
          replyToMessageId,
          onUploadProgress: (loaded, total) => uploadProgress.set(localId, { loaded, total }),
        });
        const cache = queryClient.getQueryData<MessageCache>(messageKeys.channel(channelId));
        const optimistic = flattenMessages(cache).find((m) => m.id === localId)?.reactions ?? [];
        releaseFiles(localId);
        update((c) => settlePending(c, localId, optimistic.length ? { ...message, reactions: optimistic } : message));
        void flushReactions(localId, message);
      } catch (error) {
        update((cache) => failPending(cache, localId, describeFailure(error)));
      } finally {
        uploadProgress.clear(localId);
      }
    },
    [post, queryClient, channelId, update, flushReactions],
  );

  /** A sticker is a message of its own: sent over HTTP (the route that resolves it), then shown as it arrives. */
  const sendSticker = useCallback(
    async (stickerId: string, replyTo?: ReplyPreview, from?: StickerOrigin): Promise<void> => {
      const message = await sendMessage(channelId, { text: "", ...(await stickerToSend(queryClient, stickerId, from)), replyToMessageId: replyTo?.id, nonce: crypto.randomUUID() });
      update((cache) => upsertMessage(cache, message));
    },
    [channelId, queryClient, update],
  );

  const send = useCallback(
    async ({ text, files = [], replyTo }: SendInput): Promise<void> => {
      const cached = queryClient.getQueryData<MessageCache>(messageKeys.channel(channelId));
      const replyToMessageId = replyTo?.id;
      const nonce = crypto.randomUUID();

      // Nothing on screen to show a pending row in: send and wait.
      if (!cached) {
        const message = await post({ text, files, nonce, replyToMessageId });
        update((cache) => upsertMessage(cache, message));
        return;
      }

      const localId = localIdFor(nonce);
      const me = queryClient.getQueryData<UserProfile>(userKeys.profile);
      const pending: Message = {
        id: localId,
        channelId,
        authorId: me?.user_id ?? "",
        authorName: me?.username ?? "You",
        authorAvatarUrl: me?.avatar_url ?? null,
        text,
        sentAt: new Date().toISOString(),
        attachments: files.length ? holdFiles(localId, files) : [],
        reactions: [],
        editCount: 0,
        editedAt: null,
        status: "pending",
        nonce,
        ...(replyTo ? { replyTo } : {}),
      };
      update((cache) => upsertMessage(cache, pending));
      void deliver(localId, nonce, text, replyToMessageId);
    },
    [queryClient, channelId, update, post, deliver],
  );

  const retry = useCallback(
    (localId: string) => {
      const cache = queryClient.getQueryData<MessageCache>(messageKeys.channel(channelId));
      const failed = flattenMessages(cache).find((m) => m.id === localId && m.status === "failed");
      if (!failed?.nonce) return;
      update((c) => restartPending(c, localId));
      void deliver(localId, failed.nonce, failed.text, failed.replyTo?.id);
    },
    [queryClient, channelId, update, deliver],
  );

  const discard = useCallback(
    (localId: string) => {
      releaseFiles(localId);
      dropQueuedReactions(localId);
      update((cache) => removeMessage(cache, localId));
    },
    [update],
  );

  return { send, sendSticker, retry, discard };
}

/** Edit, delete and reactions only exist as socket commands; without a connection they fail with a plain message. */
function requireCommands<T>(commands: T | null | undefined): T {
  if (!commands) throw new Error("You are offline. Reconnect and try again.");
  return commands;
}

export function useEditMessage(channelId: string) {
  const update = useMessageCache(channelId);
  const commands = useMessageCommands();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => requireCommands(commands).editMessage(channelId, id, text),
    onSuccess: (result, { id }) =>
      update((cache) => patchMessage(cache, id, { text: result.text, editCount: result.editCount, editedAt: result.editedAt })),
  });
}

export function useDeleteMessage(channelId: string) {
  const update = useMessageCache(channelId);
  const commands = useMessageCommands();
  return useMutation({
    mutationFn: (id: string) => requireCommands(commands).deleteMessage(channelId, id),
    // Everyone else gets a `message.deleted` event; this removes it for the sender straight away.
    onSuccess: (_result, id) => update((cache) => removeMessage(cache, id)),
  });
}

export function useToggleReaction(channelId: string) {
  const queryClient = useQueryClient();
  const update = useMessageCache(channelId);
  const commands = useMessageCommands();
  return useMutation({
    mutationFn: async ({ id, emoji, present }: { id: string; emoji: string; present: boolean }) => {
      if (isLocalId(id)) {
        // Still sending: show it now and add it for real once the message has its id.
        queueReaction(id, emoji, present);
        const me = queryClient.getQueryData<UserProfile>(userKeys.profile)?.user_id ?? "";
        const cache = queryClient.getQueryData<MessageCache>(messageKeys.channel(channelId));
        return toggleReaction(flattenMessages(cache).find((m) => m.id === id)?.reactions ?? [], emoji, me, present);
      }
      return requireCommands(commands).setReaction(channelId, id, emoji, present);
    },
    onSuccess: (reactions, { id }) => update((cache) => setReactions(cache, id, reactions)),
  });
}

export function useReportMessage() {
  return useMutation({
    mutationFn: ({ id, category, description }: { id: string; category: string; description?: string }) =>
      reportMessage(id, category, description),
  });
}
