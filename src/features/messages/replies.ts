import type { ChannelTags } from "../../lib/channelTags";
import { displayName } from "../../lib/files";
import { toPlainText } from "../../lib/markdown";
import type { Message, ReplyPreview } from "./types";

/** The preview a reply carries of `message`, built locally for the pending row. */
export function toReplyPreview(message: Message): ReplyPreview {
  return {
    id: message.id,
    authorId: message.authorId,
    authorName: message.authorName,
    authorAvatarUrl: message.authorAvatarUrl,
    text: message.text,
    hasAttachments: message.attachments.length > 0,
    deleted: false,
    ...(message.encryption ? { encryption: message.encryption } : {}),
  };
}

/** One short line of a message: its first line only, whitespace folded, cut at 100 characters. */
export function messageSnippet(text: string, read?: ChannelTags["read"]): string {
  const line = toPlainText(text, read).split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  const flat = line.replace(/\s+/g, " ");
  return flat.length > 100 ? `${flat.slice(0, 100).trimEnd()}…` : flat;
}

/** How a message's files are named when there is no text to show. */
export function attachmentLabel(attachments: Message["attachments"]): string {
  const [first] = attachments;
  if (!first) return "Message";
  if (first.type === "encrypted") return "Encrypted message"; // one that can't be read here
  if (attachments.length > 1) return `${attachments.length} attachments`;
  return first.type === "sticker" ? "Sticker" : displayName(first.filename);
}
