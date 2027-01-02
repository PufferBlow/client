import { useContext } from "react";
import { Paperclip } from "lucide-react";
import { attachmentLabel, messageSnippet } from "../../features/messages/replies";
import type { Message } from "../../features/messages/types";
import { fileKind, isSpoilerName } from "../../lib/files";
import { MentionDirectoryContext } from "../../lib/mentions";
import { useReadTags } from "../../features/channels/useReadTags";
import { resolveAssetUrl } from "../../services/authed";
import { EmojiText } from "../ui/Emoji";
import { Avatar } from "./Avatar";

/** What a message says in one line: the start of its text, or what it carries when it has none. */
export function MessageSnippet({ text, attachment }: { text: string; attachment?: string }) {
  const snippet = messageSnippet(text, useReadTags(text));
  if (snippet) return <EmojiText text={snippet} size="1.1em" />;
  return (
    <span className="inline-flex max-w-full items-center gap-1 align-bottom">
      <Paperclip size={12} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{attachment ?? "Attachment"}</span>
    </span>
  );
}

/** The message a dialog is about: who wrote it, how it starts, and its first picture. */
export function MessageQuote({ message }: { message: Message }) {
  const { looks, avatars } = useContext(MentionDirectoryContext);
  const picture = message.attachments.find((a) => (fileKind(a.type) === "image" || a.type === "sticker") && !isSpoilerName(a.filename));
  const pictureUrl = picture && (picture.sealed ? picture.sealed.preview : resolveAssetUrl(picture.url));
  const avatar = avatars?.has(message.authorId) ? avatars.get(message.authorId) : message.authorAvatarUrl;
  return (
    <blockquote className="m-0 flex items-start gap-3 rounded-lg bg-surface-secondary px-3 py-2.5">
      <Avatar name={message.authorName} src={avatar ?? null} seed={message.authorId} size={32} />
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-text" style={{ color: looks?.get(message.authorId)?.colour }}>
          {message.authorName}
        </span>
        <span className="line-clamp-2 break-words text-sm text-text-body">
          <MessageSnippet text={message.text} attachment={attachmentLabel(message.attachments)} />
        </span>
      </div>
      {pictureUrl && <img src={pictureUrl} alt="" draggable={false} className="size-10 shrink-0 rounded-md object-cover" />}
    </blockquote>
  );
}
