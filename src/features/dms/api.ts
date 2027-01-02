import { isKeptName } from "../../lib/personName";
import { authed } from "../../services/authed";
import { asPresence } from "../members/presence";
import { normalizeMessage, reactionsFromView, sealedField, type WireMessage } from "../messages/normalize";
import type { Attachment, Encryption, MessagePage, Reaction, StickerToSend } from "../messages/types";
import type { PresenceStatus } from "../users/types";
import type { SealedMessage } from "./crypto/envelope";

const DMS = "/api/v1/dms";
/** The most the server returns per page. */
export const DM_PAGE_SIZE = 50;

/** One DM conversation, as the conversation list shows it. */
export interface Conversation {
  id: string;
  peerUserId: string;
  peerUsername: string;
  /** Home instance of the peer as the server reports it. */
  peerHost: string;
  peerAvatarUrl: string | null;
  peerStatus: PresenceStatus;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  lastMessageSenderIsMe: boolean;
  lastMessageId?: string;
  /** Of an end-to-end encrypted last message. Its preview is empty until it is unlocked. */
  lastMessageEncryption?: Encryption;
}

interface WireConversation {
  conversation_id: string;
  peer_user_id: string;
  peer_username: string;
  peer_origin_server?: string | null;
  peer_avatar_url?: string | null;
  peer_status?: string | null;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  last_message_sender_is_me?: boolean;
  last_message_id?: string;
  last_message_encrypted?: unknown;
}

/**
 * How to address a peer in the DM API: a bare username on this instance, `name@host` for
 * someone on another. `myHost` is the viewer's own instance (from their profile).
 *
 * Someone from elsewhere whom this server already knows is addressed by the name it keeps for them
 * (`fedi_ada_1a2b3c4d5e`). Their own server has never heard of that name, so it must not get a host.
 */
export function peerHandle(person: { username: string; host: string }, myHost?: string): string {
  const remote = person.host && person.host !== myHost && !isKeptName(person.username);
  return remote ? `${person.username}@${person.host}` : person.username;
}

/** Where a conversation is opened: its page, with the peer to load it by. */
export function conversationPath(conversation: Pick<Conversation, "id" | "peerUsername" | "peerHost">, myHost?: string): string {
  const peer = peerHandle({ username: conversation.peerUsername, host: conversation.peerHost }, myHost);
  return `/dashboard/dms/${encodeURIComponent(conversation.id)}?peer=${encodeURIComponent(peer)}`;
}

export async function listConversations(): Promise<Conversation[]> {
  const { conversations } = await authed.query<{ conversations?: WireConversation[] }>("GET", `${DMS}/conversations`);
  return (conversations ?? []).map((c) => {
    const encryption = sealedField(c.last_message_encrypted)?.encryption;
    return {
    id: c.conversation_id,
    peerUserId: c.peer_user_id,
    peerUsername: c.peer_username,
    peerHost: c.peer_origin_server ?? "",
    peerAvatarUrl: c.peer_avatar_url ?? null,
    peerStatus: asPresence(c.peer_status ?? undefined),
    lastMessageAt: c.last_message_at ?? null,
    lastMessagePreview: encryption ? "" : (c.last_message_preview ?? ""),
    lastMessageSenderIsMe: c.last_message_sender_is_me === true,
    ...(c.last_message_id ? { lastMessageId: c.last_message_id } : {}),
    ...(encryption ? { lastMessageEncryption: encryption } : {}),
    };
  });
}

/** Page 1 is the newest messages; each page is oldest first. */
export async function loadDirectMessages(peer: string, page: number): Promise<{ conversationId: string; page: MessagePage }> {
  const data = await authed.query<{ conversation_id: string; messages?: WireMessage[] }>("GET", `${DMS}/messages`, {
    query: { peer, page, messages_per_page: DM_PAGE_SIZE },
  });
  const messages = (data.messages ?? []).map((raw) => normalizeMessage(raw, data.conversation_id));
  return {
    conversationId: data.conversation_id,
    page: { messages, nextCursor: messages.length >= DM_PAGE_SIZE ? String(page + 1) : null },
  };
}

/**
 * Uploads one file for a DM; the message then refers to it by URL. `encrypted` says that it is, so the server stores it
 * as it comes instead of looking at what it is.
 */
export async function uploadAttachment(file: File, onUploadProgress?: (loaded: number, total: number) => void, encrypted = false): Promise<Attachment> {
  const form = new FormData();
  form.set("file", file);
  form.set("directory", "attachments");
  if (encrypted) form.set("encrypted", "true");
  const uploaded = await authed.query<{ url: string; filename?: string; type?: string; size?: number }>("POST", "/api/v1/storage/upload", {
    form,
    timeout: 60_000,
    ...(onUploadProgress ? { onUploadProgress } : {}),
  });
  return { url: uploaded.url, filename: uploaded.filename ?? file.name, type: uploaded.type ?? file.type, size: uploaded.size ?? file.size };
}

export async function sendDirectMessage(input: {
  peer: string;
  text: string;
  /** The text and what the files are, encrypted. `text` is then ignored. */
  encrypted?: SealedMessage;
  attachments?: Attachment[];
  sticker?: StickerToSend;
  replyToMessageId?: string;
  /** Comes back in the live event to our own devices, so this one knows its message. */
  nonce?: string;
}): Promise<{ conversationId: string; messageId: string; attachments?: Attachment[] }> {
  const { stickerIds, outsideSticker } = input.sticker ?? {};
  const { result } = await authed.body<{ result: { conversation_id: string; message_id: string; attachments?: Attachment[] } }>("POST", `${DMS}/send`, {
    peer: input.peer,
    ...(input.encrypted ? { encrypted: input.encrypted } : { message: input.text }),
    attachments: input.attachments ?? [],
    ...(stickerIds ? { sticker_ids: stickerIds } : {}),
    ...(outsideSticker ? { outside_sticker_server: outsideSticker.server, outside_sticker_pass: outsideSticker.pass } : {}),
    ...(input.replyToMessageId ? { reply_to_message_id: input.replyToMessageId } : {}),
    ...(input.nonce ? { nonce: input.nonce } : {}),
  });
  return { conversationId: result.conversation_id, messageId: result.message_id, attachments: result.attachments };
}

/** Where a message is forwarded to: the DM with a person, or a channel of this instance. */
export type ForwardTarget = { peer: string } | { channelId: string };

/** What a forward says, when the server cannot read the original or must not read the copy. */
export type ForwardCopy = ({ message: string } | { encrypted: SealedMessage }) & { attachments: Attachment[] };

/**
 * Forwards a message (a channel's or a DM's). `peer` is a bare username here or `name@host` for
 * someone on another instance. The server re-sends the text and attachments as the caller and
 * marks the copy as forwarded. For a DM it also says which conversation that is.
 */
export async function forwardMessage(messageId: string, target: ForwardTarget, copy?: ForwardCopy): Promise<{ conversationId: string | null }> {
  const body = "peer" in target ? { peer: target.peer } : { channel_id: target.channelId };
  const { result } = await authed.body<{ result?: { conversation_id?: string } }>("POST", `/api/v1/messages/${encodeURIComponent(messageId)}/forward`, { ...body, ...copy });
  return { conversationId: result?.conversation_id ?? null };
}

export async function editDirectMessage(messageId: string, text: string, encrypted?: SealedMessage) {
  const result = await authed.body<{ message: string; edit_count: number; last_edited_at: string | null }>(
    "PATCH",
    `${DMS}/messages/${encodeURIComponent(messageId)}`,
    encrypted ? { encrypted } : { message: text },
  );
  return { text: encrypted ? text : result.message, editCount: result.edit_count, editedAt: result.last_edited_at };
}

export async function deleteDirectMessage(messageId: string): Promise<void> {
  await authed.query("DELETE", `${DMS}/messages/${encodeURIComponent(messageId)}`);
}

export async function setDirectReaction(messageId: string, emoji: string, present: boolean): Promise<Reaction[]> {
  const path = `${DMS}/messages/${encodeURIComponent(messageId)}/reactions`;
  const result = present
    ? await authed.body<{ reactions?: unknown }>("POST", path, { emoji })
    : await authed.query<{ reactions?: unknown }>("DELETE", path, { query: { emoji } });
  return reactionsFromView(result.reactions);
}
