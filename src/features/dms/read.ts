import type { QueryClient } from "@tanstack/react-query";
import type { ServerFilters } from "../../lib/searchFilters";
import { fileKind } from "../../lib/files";
import { mentionsUser } from "../../lib/mentions";
import { flattenMessages, messageKeys, patchMessage, type MessageCache } from "../messages/cache";
import type { Message, MessagePage } from "../messages/types";
import { getMyProfile } from "../users/api";
import { userKeys } from "../users/hooks";
import { listConversations, loadDirectMessages, peerHandle, type Conversation } from "./api";
import { isSealed, openMessages, peerOf, rememberPeer, serverEncrypts } from "./crypto/session";

/** Reading direct messages: what the server has, with the encrypted ones opened on this device. */

export async function readDirectMessages(client: QueryClient, peer: string, page: number): Promise<{ conversationId: string; page: MessagePage }> {
  const loaded = await loadDirectMessages(peer, page);
  rememberPeer(loaded.conversationId, peer);
  return { ...loaded, page: { ...loaded.page, messages: await openMessages(client, loaded.page.messages) } };
}

/** Opens sealed messages of a conversation that are in the cache already: all that wait for it, or one. */
export async function unlockCached(client: QueryClient, conversationId: string, messageId?: string): Promise<void> {
  const key = messageKeys.channel(conversationId);
  const locked = flattenMessages(client.getQueryData<MessageCache>(key)).filter((m) => isSealed(m) && (!messageId || m.id === messageId));
  const opened = await openMessages(client, locked);
  client.setQueryData<MessageCache>(key, (cache) =>
    locked.reduce((now, before, i) => {
      // Edited meanwhile, it is not this text any more.
      const current = flattenMessages(now).find((m) => m.id === before.id);
      if (!current || current.encryption !== before.encryption) return now;
      const { encryption, text, attachments, replyTo } = opened[i]!;
      return patchMessage(now, before.id, { encryption, text, attachments, ...(replyTo ? { replyTo } : {}) });
    }, cache),
  );
}

const SNIPPET = 120;

/** The last line of each conversation is opened too. It is a message like any other, with only its text and author known. */
export async function readConversations(client: QueryClient): Promise<Conversation[]> {
  const conversations = await listConversations();
  if (conversations.length === 0) return conversations;
  const me = await client.ensureQueryData({ queryKey: userKeys.profile, queryFn: getMyProfile });
  for (const c of conversations) rememberPeer(c.id, peerHandle({ username: c.peerUsername, host: c.peerHost }, me.origin_server));
  const last = conversations.map((c): Message => ({
    id: c.lastMessageId ?? "",
    channelId: c.id,
    authorId: c.lastMessageSenderIsMe ? me.user_id : c.peerUserId,
    authorName: "",
    authorAvatarUrl: null,
    text: "",
    sentAt: "",
    attachments: [],
    reactions: [],
    editCount: 0,
    editedAt: null,
    ...(c.lastMessageId && c.lastMessageEncryption ? { encryption: c.lastMessageEncryption } : {}),
  }));
  const opened = await openMessages(client, last);
  return conversations.map((c, i) => {
    const { encryption, text } = opened[i]!;
    return encryption ? { ...c, lastMessageEncryption: encryption, lastMessagePreview: text.slice(0, SNIPPET) } : c;
  });
}

/** How far back a search reads: this many pages. */
const SEARCH_PAGES = 20;

/** The recent history of a conversation, read once for the searches that follow each other. */
const historyOf = (client: QueryClient, conversationId: string, peer: string) =>
  client.fetchQuery({
    queryKey: ["messages", "history", conversationId] as const,
    staleTime: 30_000,
    queryFn: async () => {
      const messages: Message[] = [];
      for (let page = 1; page <= SEARCH_PAGES; page++) {
        const { page: found } = await readDirectMessages(client, peer, page);
        messages.push(...found.messages.toReversed());
        if (found.nextCursor === null) return { messages, truncated: false };
      }
      return { messages, truncated: true };
    },
  });

const LINK = /https?:\/\/\S+/i;
const KINDS = { image: "image", video: "video", audio: "sound", file: "file" } as const;
const DAY_MS = 86_400_000;

/** The same filters as the server's search (its `search_filters.py`). */
function matches(message: Message, words: string[], filters: ServerFilters): boolean {
  if (message.kind === "system") return false;
  const text = message.text.toLowerCase();
  if (!words.every((w) => text.includes(w) || message.attachments.some((a) => a.sealed && a.filename.toLowerCase().includes(w)))) return false;
  if (filters.fromUserId && message.authorId !== filters.fromUserId) return false;
  if (filters.authorType && (filters.authorType === "bot") !== message.authorId.startsWith("bot:")) return false;
  const sent = Date.parse(message.sentAt);
  if (filters.before && !(sent < Date.parse(`${filters.before}T00:00:00Z`))) return false;
  if (filters.after && !(sent >= Date.parse(`${filters.after}T00:00:00Z`) + DAY_MS)) return false;
  if (filters.mentions && !mentionsUser(message.text, new Set([filters.mentions.toLowerCase()]))) return false;
  const has = new Set<string>(message.attachments.map((a) => (a.type === "sticker" ? "sticker" : KINDS[fileKind(a.type)])));
  if (LINK.test(message.text)) has.add("link");
  return (filters.has ?? []).every((kind) => has.has(kind));
}

/** Searches a conversation on this device, as the server can't read what is in it. Null when the server can (it is older). */
export async function searchDirectMessages(client: QueryClient, conversationId: string, query: string, limit: number, filters: ServerFilters) {
  const peer = peerOf(conversationId);
  if (!peer || !(await serverEncrypts(client))) return null;
  const { messages, truncated } = await historyOf(client, conversationId, peer);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return { messages: messages.filter((m) => matches(m, words, filters)).slice(0, limit), scanned: messages.length, truncated };
}
