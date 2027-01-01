import { descriptionOf } from "../../lib/files";
import type { ServerFilters } from "../../lib/searchFilters";
import { api } from "../../services/api";
import { authed, requireSession } from "../../services/authed";
import { normalizeMessage, type WireMessage } from "./normalize";
import type { Message, MessagePage } from "./types";

export const PAGE_SIZE = 30;

const channelPath = (channelId: string) => `/api/v1/channels/${encodeURIComponent(channelId)}`;

interface LoadMessagesResponse {
  messages: WireMessage[];
  next_cursor: string | null;
}

/**
 * History has two modes. The first page uses `page=1` (newest N, oldest-first) and returns no
 * cursor; older pages use `before_cursor` (newest-first). Both are returned oldest-first here,
 * and a cursor is derived from the oldest message on the first page.
 */
export async function loadMessages(channelId: string, cursor: string | null): Promise<MessagePage> {
  const { messages, next_cursor } = await authed.query<LoadMessagesResponse>("GET", `${channelPath(channelId)}/load_messages`, {
    query: cursor ? { before_cursor: cursor, messages_per_page: PAGE_SIZE } : { page: 1, messages_per_page: PAGE_SIZE },
  });

  const normalized = (messages ?? []).map((m) => normalizeMessage(m, channelId));

  if (cursor) return { messages: normalized.reverse(), nextCursor: next_cursor };

  const oldest = normalized[0];
  const hasMore = normalized.length >= PAGE_SIZE && oldest !== undefined;
  return { messages: normalized, nextCursor: hasMore ? `${oldest.sentAt}|${oldest.id}` : null };
}

interface SendMessageResponse {
  message_data: WireMessage;
}

/** `send_message` is multipart and reads `auth_token` from a form field rather than the query. */
/** Sends over HTTP (the route that takes attachments). A retry with the same `nonce` never posts twice. */
export async function sendMessage(
  channelId: string,
  input: { text: string; files?: File[]; stickerIds?: string[]; outsideSticker?: { server: string; pass: string }; replyToMessageId?: string; nonce?: string; onUploadProgress?: (loaded: number, total: number) => void },
): Promise<Message> {
  const { origin, token } = requireSession();
  const form = new FormData();
  form.set("auth_token", token);
  form.set("message", input.text);
  for (const file of input.files ?? []) form.append("attachments", file);
  const described = (input.files ?? []).map(descriptionOf);
  if (described.some(Boolean)) form.set("attachment_descriptions", JSON.stringify(described));
  if (input.stickerIds?.length) form.set("sticker_ids", input.stickerIds.join(","));
  if (input.outsideSticker) {
    form.set("outside_sticker_server", input.outsideSticker.server);
    form.set("outside_sticker_pass", input.outsideSticker.pass);
  }
  if (input.replyToMessageId) form.set("reply_to_message_id", input.replyToMessageId);
  if (input.nonce) form.set("nonce", input.nonce);

  const { message_data } = await api.post<SendMessageResponse>(`${origin}${channelPath(channelId)}/send_message`, {
    form,
    timeout: 60_000,
    ...(input.onUploadProgress && input.files?.length ? { onUploadProgress: input.onUploadProgress } : {}),
  });
  return normalizeMessage(message_data, channelId);
}

interface SearchResponse {
  messages: WireMessage[];
  scanned: number;
  truncated_scan: boolean;
}

export interface SearchResult {
  /** Newest first. */
  messages: Message[];
  /** How many recent messages the server looked through. */
  scanned: number;
  /** True when the channel had more history than the server scans, so older matches may be missing. */
  truncated: boolean;
}

/** Substring search over a channel's recent messages (the server decrypts and scans them; there is no full-text index). */
export async function searchMessages(channelId: string, query: string, limit = 20, dm = false, filters: ServerFilters = {}): Promise<SearchResult> {
  const path = dm ? `/api/v1/dms/conversations/${encodeURIComponent(channelId)}` : channelPath(channelId);
  const res = await authed.query<SearchResponse>("GET", `${path}/search`, {
    query: {
      ...(query ? { q: query } : {}),
      limit,
      ...(filters.fromUserId ? { from_user_id: filters.fromUserId } : {}),
      ...(filters.mentions ? { mentions: filters.mentions } : {}),
      ...(filters.has?.length ? { has: filters.has.join(",") } : {}),
      ...(filters.before ? { before: filters.before } : {}),
      ...(filters.after ? { after: filters.after } : {}),
      ...(filters.authorType ? { author_type: filters.authorType } : {}),
    },
  });
  return { messages: (res.messages ?? []).map((m) => normalizeMessage(m, channelId)), scanned: res.scanned ?? 0, truncated: res.truncated_scan === true };
}

/** Files a moderation report for a message; the server checks you can see its channel. */
export async function reportMessage(messageId: string, category: string, description?: string): Promise<void> {
  await authed.body("POST", "/api/v1/moderation/reports/messages", {
    message_ids: [messageId],
    category,
    ...(description ? { description } : {}),
  });
}
