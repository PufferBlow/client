import {
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Download, FileText, Forward, Lock, LockOpen, MoreHorizontal, Music, Pencil, Play, Reply, ShieldAlert, SmilePlus, X } from "lucide-react";
import { BotTag } from "../ui/BotTag";
import { CustomEmoji, Emoji, EmojiText } from "../ui/Emoji";
import { useCustomEmoji } from "../../features/catalog/customEmojiContext";
import { LinkEmbed } from "../ui/Embed";
import { Markdown } from "../ui/Markdown";
import { clock } from "../../lib/clock";
import { MediaViewer, type ViewerItem } from "../ui/MediaViewer";
import { isEmojiOnly } from "../../lib/emoji";
import { embeddableUrls, parseMarkdown } from "../../lib/markdown";
import { handleFormatShortcut } from "../../lib/textEditing";
import { decodeTags, encodeTags, useChannelTags } from "../../lib/channelTags";
import { MentionDirectoryContext, mentionsUser } from "../../lib/mentions";
import { displayName, fileKind, formatBytes, galleryRows, isInstanceUrl, isSpoilerName } from "../../lib/files";
import { useAutoGrow } from "../../hooks/useAutoGrow";
import { useReadTags } from "../../features/channels/useReadTags";
import { messageSnippet } from "../../features/messages/replies";
import type { Encryption, Message, ReplyPreview } from "../../features/messages/types";
import { isBotId } from "../../features/bots/slash";
import { resolveAssetUrl } from "../../services/authed";
import { getApiUrl, getStoredInstance } from "../../services/instance";
import { fileOf, useSealedFiles, type FileState } from "../../features/dms/sealedFiles";
import { useUploadProgress } from "../../features/transfers/store";
import { useDownload } from "../../features/transfers/useDownload";
import { parsePuff, ProgressBar, PuffFace, puffReaction, RoleBadge, Button, Textarea } from "@pufferblow/spines";
import { useProfileCard } from "../profile/profileCardContext";
import { Avatar } from "./Avatar";
import { MessageSnippet } from "./MessageQuote";
import { PictureTile } from "./PictureTile";
import { PufferLoader } from "../ui/PufferLoader";
import { useQuickFaces } from "./quickFaces";

export interface MenuPoint {
  x: number;
  y: number;
}

interface MessageItemProps {
  message: Message;
  /** First message of a group shows the avatar and header; the rest are compact. */
  isGroupStart?: boolean;
  myUserId: string | undefined;
  onEdit: (id: string, text: string) => Promise<unknown>;
  onToggleReaction: (id: string, emoji: string, present: boolean) => void;
  /** Opens the message menu at a point. Right-click, the context-menu key and the "More" button all land here. */
  onOpenMenu?: (id: string, point: MenuPoint) => void;
  /** Opens the full emoji picker for adding a reaction. */
  onOpenPicker?: (id: string, point: MenuPoint) => void;
  /**
   * Controlled edit mode, so the context menu and the toolbar share one state. When omitted the
   * row manages its own.
   */
  editing?: boolean;
  onEditingChange?: (id: string, editing: boolean) => void;
  /** Resend a message that failed to go out (reuses its idempotency key). */
  onRetry?: (id: string) => void;
  /** Throw away a message that failed to go out. */
  onDiscard?: (id: string) => void;
  /** Start replying to this message in the composer. */
  onReply?: (id: string) => void;
  /** Pass this message on to a channel or person. */
  onForward?: (id: string) => void;
  /** A key pressed while the row has focus; true when it stood for an action of this message. */
  onShortcut?: (id: string, key: string) => boolean;
  /** Keeps the row picked out while its menu is open or it is being answered. */
  marked?: boolean;
  /** Scroll to (and flash) another message, e.g. the one a reply answers. */
  onJumpTo?: (id: string) => void;
}

const formatTime = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const formatFullTime = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? undefined : date.toLocaleString([], { dateStyle: "full", timeStyle: "short" });
};

type Attachment = Message["attachments"][number];

/** A file of an encrypted message that can't be read: there is nothing to say about it. */
const isLockedFile = (attachment: Attachment) => attachment.type === "encrypted" && !attachment.sealed;

const isMedia = (attachment: Attachment) => {
  const kind = fileKind(attachment.type);
  return (kind === "image" || kind === "video") && resolveAssetUrl(attachment.url) !== undefined;
};

/** A file card for anything that isn't an image or video (those go in the gallery). */
/** The files of a message that is still sending: how much of them has gone up. */
function UploadStatus({ id, count }: { id: string; count: number }) {
  const progress = useUploadProgress(id);
  const what = count === 1 ? "1 file" : `${count} files`;
  const known = progress && progress.total > 0;
  return (
    <div className="mt-1.5 flex w-[min(100%,320px)] flex-col gap-1" aria-live="polite">
      <ProgressBar loaded={progress?.loaded ?? 0} total={progress?.total ?? 0} label={`Uploading ${what}`} />
      <span className="text-xs tabular-nums text-text-muted">
        {known ? `Uploading ${what} · ${Math.round((progress.loaded / progress.total) * 100)}% (${formatBytes(progress.loaded)} of ${formatBytes(progress.total)})` : `Uploading ${what}…`}
      </span>
    </div>
  );
}

/**
 * A file the message carries. One the signed-in instance hosts downloads inside the app, with its
 * progress; one hosted by a third party opens in the default browser instead.
 */
function FileRow({ href, name, size, kind, sealed }: { href: string | undefined; name: string; size: number | undefined; kind: "file" | "audio"; sealed?: Attachment }) {
  const Icon = kind === "audio" ? Music : FileText;
  const instance = getStoredInstance();
  const inApp = !!href && isInstanceUrl(href, instance ? getApiUrl(instance) : null);
  const { state, start, cancel } = useDownload(inApp ? href : undefined, name, sealed && (() => fileOf(sealed)));
  const label = (
    <>
      <Icon size={15} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{name}</span>
      {size !== undefined && <span className="shrink-0 text-xs text-text-muted">{formatBytes(size)}</span>}
    </>
  );
  const row = "inline-flex max-w-full min-w-0 items-center gap-2 text-sm text-text-secondary hover:text-text";

  if (!inApp) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={row}>
        {label}
      </a>
    );
  }

  const progress = state.status === "downloading" ? state.progress : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="plain"
          type="button"
          onClick={start}
          disabled={!!progress}
          aria-label={`Download ${name}`}
          className={`${row} border-0 bg-transparent p-0 text-left disabled:cursor-default`}
        >
          {label}
          {!progress && <Download size={14} aria-hidden="true" className="shrink-0 text-text-muted" />}
        </Button>
        {progress && (
          <Button variant="plain"
            type="button"
            onClick={cancel}
            aria-label={`Cancel download of ${name}`}
            className="grid size-5 shrink-0 place-items-center rounded-full border-0 bg-surface-tertiary p-0 text-text-secondary hover:text-text"
          >
            <X size={12} aria-hidden="true" />
          </Button>
        )}
      </div>
      {progress && (
        <>
          <ProgressBar loaded={progress.loaded} total={progress.total} label={`Downloading ${name}`} />
          <span className="text-xs tabular-nums text-text-muted">
            {progress.total > 0 ? `${formatBytes(progress.loaded)} of ${formatBytes(progress.total)}` : formatBytes(progress.loaded)}
          </span>
        </>
      )}
      {state.status === "done" && (
        <span role="status" className="text-xs text-text-muted">
          Downloaded
        </span>
      )}
      {state.status === "failed" && (
        <span role="alert" className="text-xs text-error-text">
          {state.message} Select the file to try again.
        </span>
      )}
    </div>
  );
}

/** Sound that is encrypted has to be fetched whole before any of it plays, so that waits until it is asked for. */
function SealedAudio({ attachment, name }: { attachment: Attachment; name: string }) {
  const [wanted, setWanted] = useState(false);
  const [state] = useSealedFiles([attachment], () => wanted);
  if (state?.status === "ready") return <audio src={state.url} controls autoPlay={wanted} className="w-full" />;
  return (
    <Button variant="secondary" size="sm" type="button" loading={state?.status === "loading"} onClick={() => setWanted(true)} disabled={state?.status === "failed"} className="self-start" aria-label={`Play ${name}`}>
      {state?.status === "failed" ? "Couldn't load it" : "Play"}
    </Button>
  );
}

function AttachmentView(attachment: Attachment) {
  const { url, filename, type, size, display_name, server } = attachment;
  const sealed = attachment.sealed ? attachment : undefined;
  const href = resolveAssetUrl(url);
  const name = displayName(filename);
  const spoiler = isSpoilerName(filename);
  const [revealed, setRevealed] = useState(false);

  if (type === "sticker" && href) {
    const title = display_name || displayName(filename);
    return <img src={href} alt={title} title={server ? `${title}, from ${server}` : title} draggable={false} className="mt-2 block size-36 max-w-full object-contain" />;
  }

  let body;
  if (fileKind(type) === "audio" && href) {
    body = (
      <div className="flex w-[min(100%,400px)] flex-col gap-2 rounded-lg bg-surface-secondary p-3">
        <FileRow href={href} name={name} size={size} kind="audio" sealed={sealed} />
        {sealed ? <SealedAudio attachment={sealed} name={name} /> : <audio src={href} controls preload="none" className="w-full" />}
      </div>
    );
  } else {
    body = (
      <div className="inline-flex max-w-full rounded-lg bg-surface-secondary px-3 py-2">
        <FileRow href={href} name={name} size={size} kind="file" sealed={sealed} />
      </div>
    );
  }

  if (!spoiler || revealed) return <div className="mt-2 max-w-full">{body}</div>;
  return (
    <div className="relative mt-2 inline-block max-w-full overflow-hidden rounded-xl align-top">
      {/* Blurred and unreachable until revealed. */}
      <div aria-hidden="true" inert className="pointer-events-none select-none blur-2xl">
        {body}
      </div>
      <Button variant="plain"
        type="button"
        aria-label={`Spoiler attachment ${name}, select to reveal`}
        onClick={() => setRevealed(true)}
        className="absolute inset-0 grid place-items-center bg-black/35 transition-colors hover:bg-black/25"
      >
        <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white">SPOILER</span>
      </Button>
    </div>
  );
}

const ROW_HEIGHT: Record<number, number> = { 1: 280, 2: 240, 3: 170 };

/** An encrypted picture or video that isn't here yet: its preview, and what it waits for. */
function LockedMedia({ item, state, single }: { item: ViewerItem; state: FileState; single: boolean }) {
  return (
    <span className={`relative block overflow-hidden bg-surface-secondary ${single ? "h-60 w-80 max-w-full" : "h-full w-full"}`}>
      {item.preview && <img src={item.preview} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 h-full w-full scale-110 object-cover blur-lg" />}
      <span className="absolute inset-0 grid place-items-center">
        {state.status === "loading" ? (
          <PufferLoader />
        ) : (
          <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-2 text-xs font-semibold text-white">
            {state.status === "waiting" && <Play size={14} fill="currentColor" aria-hidden="true" />}
            {state.status === "waiting" ? "Load video" : `Couldn't load this ${item.kind === "image" ? "picture" : "video"}`}
          </span>
        )}
      </span>
    </span>
  );
}

/** One image or video in the gallery. Selecting it opens the full-screen viewer; a spoiler is revealed first. */
function MediaTile({ item, state, single, rowSize, onOpen }: { item: ViewerItem; state: FileState; single: boolean; rowSize: number; onOpen: () => void }) {
  const name = displayName(item.filename);
  const [revealed, setRevealed] = useState(!isSpoilerName(item.filename));
  const [length, setLength] = useState<number | null>(null);
  const hidden = !revealed;
  // A lone item keeps its own proportions; items sharing a row are cropped to fill it.
  const fill = single ? "block max-h-80 max-w-full" : "block h-full w-full object-cover";
  const media =
    state.status !== "ready" ? (
      <LockedMedia item={item} state={state} single={single} />
    ) : item.kind === "image" ? (
      <PictureTile src={item.href} preview={item.preview} alt={item.description || name} title={item.description} single={single} />
    ) : (
      <>
        <video
          src={item.href}
          preload="metadata"
          muted
          aria-label={item.description || name}
          title={item.description}
          onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
          className={`${fill} bg-black`}
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="grid size-12 place-items-center rounded-full bg-black/60 text-white">
            <Play size={20} fill="currentColor" className="translate-x-px" />
          </span>
        </span>
        {length !== null && Number.isFinite(length) && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-black/70 px-1.5 py-0.5 text-xs tabular-nums text-white">{clock(length)}</span>
        )}
      </>
    );

  return (
    <div
      className={`relative overflow-hidden bg-black ${single ? "inline-block max-w-full rounded-xl align-top" : "min-w-0 flex-1"}`}
      style={single ? undefined : { height: ROW_HEIGHT[rowSize] ?? 170 }}
    >
      <Button variant="plain"
        type="button"
        aria-label={hidden ? `Spoiler attachment ${name}, select to reveal` : `Open ${name}`}
        onClick={hidden ? () => setRevealed(true) : onOpen}
        className="relative block h-full w-full cursor-pointer border-0 bg-transparent p-0 outline-none focus-visible:outline-2 focus-visible:outline-focus"
      >
        <span aria-hidden={hidden || undefined} inert={hidden || undefined} className={`block h-full w-full ${hidden ? "pointer-events-none select-none blur-2xl" : ""}`}>
          {media}
        </span>
        {hidden && (
          <span className="absolute inset-0 grid place-items-center bg-black/35">
            <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white">SPOILER</span>
          </span>
        )}
      </Button>
    </div>
  );
}

/** An encrypted video has to be fetched whole before it plays. One larger than this waits until it is asked for. */
const EAGER_BYTES = 20 * 1024 * 1024;

/** A message's images and videos as a Discord-style grid, with the full-screen viewer behind it. */
function MediaGallery({ message }: { message: Message }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const media = message.attachments.filter(isMedia);
  const files = useSealedFiles(media, (a) => fileKind(a.type) === "image" || (a.size ?? 0) <= EAGER_BYTES || asked.has(a.url));
  const items = media.map((a, i): ViewerItem => {
    const state = files[i]!;
    const href = state.status === "ready" ? state.url : "";
    // Only the server's own small copy of this same file, or the one that came inside an encrypted message.
    const small = resolveAssetUrl(a.lqip_url);
    const preview = a.sealed?.preview ?? (href && small?.startsWith(`${href}?`) ? small : undefined);
    return { href, filename: a.filename, type: a.type, kind: fileKind(a.type) as ViewerItem["kind"], ...(preview ? { preview } : {}), ...(a.description ? { description: a.description } : {}) };
  });
  if (items.length === 0) return null;
  const ready = items.filter((item) => item.href);
  const open = (index: number) => {
    const item = items[index]!;
    if (item.href) setViewing(ready.indexOf(item));
    else setAsked(new Set([...asked, media[index]!.url]));
  };
  const only = items[0]!;

  const rows: { start: number; size: number }[] = [];
  let start = 0;
  for (const size of galleryRows(items.length)) {
    rows.push({ start, size });
    start += size;
  }

  return (
    <div className="mt-2 max-w-full">
      {items.length === 1 ? (
        <MediaTile item={only} state={files[0]!} single rowSize={1} onOpen={() => open(0)} />
      ) : (
        <div className="flex w-[min(100%,520px)] flex-col gap-0.5 overflow-hidden rounded-xl">
          {rows.map(({ start: first, size }) => (
            <div key={first} className="flex gap-0.5">
              {items.slice(first, first + size).map((item, i) => (
                <MediaTile key={`${first + i}:${media[first + i]!.url}`} item={item} state={files[first + i]!} single={false} rowSize={size} onOpen={() => open(first + i)} />
              ))}
            </div>
          ))}
        </div>
      )}
      {viewing !== null && ready[viewing] && (
        <MediaViewer
          message={message}
          items={ready}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
          author={{ name: message.authorName, avatarUrl: message.authorAvatarUrl }}
          sentAt={message.sentAt}
        />
      )}
    </div>
  );
}

/**
 * The line above a reply: who and what it answers, joined to the avatar below by a curved spine
 * the way Discord draws it. Clicking it jumps to the original.
 */
function ReplyLine({ reply, onJumpTo }: { reply: ReplyPreview; onJumpTo?: (id: string) => void }) {
  const { looks, avatars } = useContext(MentionDirectoryContext);
  const read = useReadTags(reply.text);
  const locked = reply.encryption && reply.encryption.state !== "open";
  const snippet = reply.deleted ? "" : messageSnippet(reply.text, read);
  const avatar = avatars?.has(reply.authorId) ? avatars.get(reply.authorId) : reply.authorAvatarUrl;
  return (
    <div className="flex h-[22px] basis-full items-center gap-3 overflow-hidden">
      <div className="relative h-[22px] w-10 shrink-0" aria-hidden="true">
        <span className="absolute -bottom-1 left-[19px] top-[11px] w-[29px] rounded-tl-[7px] border-l-2 border-t-2 border-border" />
      </div>
      {reply.deleted ? (
        <span className="min-w-0 truncate text-sm italic text-text-muted">Original message was deleted</span>
      ) : (
        <Button variant="plain"
          type="button"
          onClick={() => onJumpTo?.(reply.id)}
          aria-label={`Replying to ${reply.authorName || "a message"}: ${snippet || (locked ? "encrypted message" : reply.hasAttachments ? "attachment" : "")}. Jump to it`}
          className="flex min-w-0 items-center gap-1.5 rounded text-left text-sm text-text-tertiary outline-none transition-colors duration-(--motion-fast) hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Avatar name={reply.authorName} src={avatar ?? null} seed={reply.authorId} size={16} />
          <span className="shrink-0 font-semibold text-text-secondary" style={{ color: looks?.get(reply.authorId)?.colour }}>
            {reply.authorName || "Unknown user"}
          </span>
          <span className="min-w-0 whitespace-nowrap truncate">
            {locked && !snippet ? "Encrypted message" : <MessageSnippet text={reply.text} attachment={reply.hasAttachments ? "Attachment" : "Message"} />}
          </span>
        </Button>
      )}
    </div>
  );
}

/** The tag on a message that has been changed since it was sent. */
function EditedTag({ at, className = "" }: { at: string | null | undefined; className?: string }) {
  const when = at ? new Date(at) : null;
  const title = when && !Number.isNaN(when.getTime()) ? `Edited ${when.toLocaleString()}` : "Edited";
  return (
    <span className={`pb-edited-tag ${className}`} title={title}>
      Edited
    </span>
  );
}

const LOCKED_COPY = {
  unreadable: "Sent before you signed in on this device, or not encrypted for it",
  unverified: "This message isn't shown, because it couldn't be verified that they wrote it. Someone in between may have changed it.",
  waiting: "This message is still locked: their server didn't say which devices are theirs. It will be tried again.",
};

/** Stands in for the text of an encrypted message that can't be shown. */
function LockedNote({ encryption, own }: { encryption: Encryption; own: boolean }) {
  if (encryption.state === "open") return null;
  if (encryption.state === "sealed") return <span className="block h-6 w-40 max-w-full rounded bg-text/[0.05]" role="status" aria-label="Unlocking the message" />;
  const Icon = encryption.state === "unverified" ? ShieldAlert : Lock;
  const copy = own && encryption.state === "unverified" ? LOCKED_COPY.unverified.replace("they wrote it", "you wrote it") : LOCKED_COPY[encryption.state];
  return (
    <p className={`m-0 flex max-w-[640px] items-start gap-2 text-sm leading-5 ${encryption.state === "unverified" ? "text-error-text" : "text-text-muted"}`}>
      <Icon size={14} aria-hidden="true" className="mt-[3px] shrink-0" />
      {copy}
    </p>
  );
}

function EditForm({ initial, onSubmit, onCancel }: { initial: string; onSubmit: (text: string) => Promise<unknown>; onCancel: () => void }) {
  // Tagged channels are edited by name, as they were typed.
  const { read } = useChannelTags();
  const { taggable = [] } = useContext(MentionDirectoryContext);
  const [before] = useState(() => decodeTags(initial, read));
  const [text, setText] = useState(before.text);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(field, text);

  // Focus with the caret at the end, ready to keep typing.
  useLayoutEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const unchanged = !text.trim() || text.trim() === before.text;

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") return onCancel();
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
      return;
    }
    handleFormatShortcut(e, setText);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (unchanged) return onCancel();
    const next = encodeTags(text.trim(), [...before.written, ...taggable]);
    setSaving(true);
    try {
      await onSubmit(next);
      onCancel();
    } catch {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex w-full max-w-[min(100%,720px)] flex-col gap-2 rounded-xl bg-surface-secondary p-2.5 shadow-[inset_0_0_0_1px_rgba(242,242,242,0.08)]">
      <Textarea variant="plain"
        ref={field}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={saving}
        aria-label="Edit message"
        className="max-h-[50vh] min-h-[84px] w-full resize-none overflow-y-auto rounded-lg border-0 bg-background px-3 py-2.5 text-base leading-6 text-text outline-none focus-visible:shadow-[0_0_0_1px_rgba(242,242,242,0.35)]"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="min-w-0 flex-1 text-xs text-text-muted">Escape to cancel · Enter to save · Shift+Enter for a new line</span>
        <Button variant="plain" type="button" onClick={onCancel} disabled={saving} className="pb-label-button rounded-md border-0 bg-transparent px-2.5 py-2 text-text-tertiary hover:text-text">
          Cancel
        </Button>
        <Button variant="plain" type="submit" disabled={saving || unchanged} className="pb-label-button rounded-md border-0 bg-text px-3 py-2 text-on-primary disabled:bg-surface-tertiary disabled:text-text-faint">
          Save
        </Button>
      </div>
    </form>
  );
}

/** A reaction under a message. Puff reactions are drawn as their face and pop when you add one. */
function ReactionChip({ emoji, count, mine, onToggle }: { emoji: string; count: number; mine: boolean; onToggle: (present: boolean) => void }) {
  const [pop, setPop] = useState(0);
  const puff = parsePuff(emoji);
  const { byId } = useCustomEmoji();
  // A custom emoji (or a sticker) used to react is stored as `sticker:<id>`.
  const custom = emoji.startsWith("sticker:") ? byId.get(emoji.slice("sticker:".length)) : undefined;
  return (
    <Button variant="plain"
      type="button"
      aria-pressed={mine}
      aria-label={puff ? `${puff.label} reaction, ${count}` : custom ? `${custom.alias ? `:${custom.alias}:` : custom.display_name} reaction, ${count}` : undefined}
      onClick={() => {
        if (puff && !mine) setPop((n) => n + 1);
        onToggle(!mine);
      }}
      className={[
        "flex h-7 items-center gap-1.5 rounded-pill px-2.5 text-xs font-semibold transition-colors duration-(--motion-fast)",
        puff ? "pl-1.5" : "",
        mine ? "bg-text text-on-primary" : "bg-surface-secondary text-text-body shadow-[inset_0_0_0_1px_rgba(242,242,242,0.08)] hover:bg-surface-tertiary",
      ].join(" ")}
    >
      {puff ? <PuffFace reaction={emoji} size={18} pop={pop} /> : custom ? <CustomEmoji item={custom} size={18} /> : emoji.startsWith("sticker:") ? <span aria-hidden="true">?</span> : <Emoji char={emoji} size={16} />}
      <span className="text-xs">{count}</span>
    </Button>
  );
}

const toolButton =
  "grid h-8 w-8 place-items-center rounded-md text-text-tertiary transition-colors duration-(--motion-fast) hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";
/** Everything but the menu button, which is all a touch screen shows. */
const pointerOnly = `${toolButton} pointer-coarse:hidden`;

export const MessageItem = memo(function MessageItem({
  message,
  isGroupStart = true,
  myUserId,
  onEdit,
  onToggleReaction,
  onOpenMenu,
  onOpenPicker,
  editing: controlledEditing,
  onEditingChange,
  onRetry,
  onDiscard,
  onReply,
  onForward,
  onShortcut,
  marked = false,
  onJumpTo,
}: MessageItemProps) {
  const quickFaces = useQuickFaces();
  const [localEditing, setLocalEditing] = useState(false);
  const editing = controlledEditing ?? localEditing;
  const setEditing = (next: boolean) => (controlledEditing === undefined ? setLocalEditing(next) : onEditingChange?.(message.id, next));
  const isOwn = myUserId !== undefined && message.authorId === myUserId;
  // A bot has no profile to open.
  const fromBot = isBotId(message.authorId);
  // Not on the server yet (sending) or never got there (failed): it has no real id, so the menu,
  // reply and edit wait. A pending message can still be reacted to (sent once it arrives).
  const isLocal = message.status !== undefined;
  const isPending = message.status === "pending";
  const blocks = useMemo(() => parseMarkdown(message.text), [message.text]);
  const embedUrls = useMemo(() => embeddableUrls(blocks), [blocks]);
  // Someone else answering one of my messages: tinted, like a mention.
  // Someone @-mentioned the viewer by name: the row is picked out the same way as a reply to them.
  const profileCard = useProfileCard();
  const showCard = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    profileCard.open(message.authorId, { x: rect.right + 8, y: rect.top });
  };
  const { me: myHandles, hosts, home, looks, roles, avatars } = useContext(MentionDirectoryContext);
  const authorRole = roles?.get(message.authorId);
  const authorLook = looks?.get(message.authorId);
  const authorAvatar = avatars?.has(message.authorId) ? avatars.get(message.authorId) : message.authorAvatarUrl;
  // People bring the colour: a name is in its owner's own. Barlow is the default; only another name style needs its own font.
  const nameColour = authorLook?.colour;
  const nameFont =
    authorLook && authorLook.nameFont !== "barlow"
      ? { color: nameColour, font: authorLook.nameStyle.fontSmall, letterSpacing: authorLook.nameStyle.letterSpacing, textTransform: authorLook.nameStyle.textTransform as "none" | "uppercase" }
      : { color: nameColour };
  const nameStyle = { ...nameFont, ...authorLook?.paint };
  // Local authors show no host; remote ones always do.
  const authorHost = hosts?.get(message.authorId);
  const remoteHost = authorHost !== undefined && home !== undefined && authorHost !== home ? authorHost : undefined;
  const mentionsMe = myHandles !== undefined && message.authorId !== myUserId && mentionsUser(message.text, myHandles);
  const repliesToMe =
    myUserId !== undefined && message.replyTo !== undefined && !message.replyTo.deleted && message.replyTo.authorId === myUserId && message.authorId !== myUserId;
  const editedMarker = !isGroupStart && message.editCount > 0 && <EditedTag at={message.editedAt} className="ml-1.5" />;

  const handleContextMenu = (e: MouseEvent<HTMLElement>) => {
    if (!onOpenMenu || editing || isLocal) return;
    // Links and text fields keep the browser menu (open image, paste, spellcheck...).
    if ((e.target as HTMLElement).closest("a, input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    onOpenMenu(message.id, { x: e.clientX, y: e.clientY });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!onOpenMenu || editing || isLocal || e.target !== e.currentTarget) return;
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      onOpenMenu(message.id, { x: rect.left + 72, y: rect.top + Math.min(rect.height, 40) });
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && onShortcut?.(message.id, e.key.toLowerCase())) {
      e.preventDefault();
    }
  };

  return (
    <article
      data-message-id={message.id}
      data-marked={marked || undefined}
      aria-label={`${message.authorName} at ${formatTime(message.sentAt)}`}
      tabIndex={0}
      onContextMenu={handleContextMenu}
      onKeyDown={handleKeyDown}
      className={`group relative flex flex-wrap gap-x-[14px] gap-y-0.5 px-4 outline-none hover:bg-text/[0.03] focus-visible:bg-text/[0.05] ${isGroupStart ? "mt-[14px] py-[3px] first:mt-0" : "py-px"} ${repliesToMe || mentionsMe ? "bg-text/[0.035] shadow-[inset_3px_0_0_var(--color-text)] hover:bg-text/[0.06]" : ""} ${marked ? "bg-text/[0.06]!" : ""}`}
    >
      {message.replyTo && <ReplyLine reply={message.replyTo} onJumpTo={onJumpTo} />}
      {/* Same gutter width for every row so content never shifts horizontally. */}
      <div className="w-10 shrink-0">
        {isGroupStart && fromBot ? (
          <Avatar name={message.authorName} src={authorAvatar} seed={message.authorId} size={40} />
        ) : isGroupStart ? (
          <Button variant="plain" type="button" onClick={showCard} aria-label={`View ${message.authorName}'s profile`} className="block cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none focus-visible:outline-2 focus-visible:outline-focus">
            <Avatar name={message.authorName} src={authorAvatar} seed={message.authorId} size={40} frame={authorLook?.frame} />
          </Button>
        ) : (
          <time
            dateTime={message.sentAt}
            className="-mx-2 block whitespace-nowrap pt-[3px] text-center text-xs text-text-muted opacity-0 group-focus-visible:opacity-100 group-has-[:focus-visible]:opacity-100 group-hover:opacity-100"
          >
            {formatTime(message.sentAt)}
          </time>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {isGroupStart && (
          <header className="flex flex-wrap items-baseline gap-2">
            {fromBot ? (
              <>
                <span className="pb-username">{message.authorName}</span>
                <BotTag />
              </>
            ) : (
            <Button variant="plain" type="button" onClick={showCard} className="pb-username cursor-pointer border-0 bg-transparent p-0 text-left outline-none hover:underline focus-visible:underline" style={nameStyle}>
              {message.authorName}
            </Button>
            )}
            {authorRole && <RoleBadge badge={authorRole.badge} size={16} label={authorRole.name} />}
            {remoteHost && <span className="pb-timestamp max-w-60 truncate" title={`@${remoteHost}`}>@{remoteHost}</span>}
            <time dateTime={message.sentAt} title={formatFullTime(message.sentAt)} className="pb-timestamp">
              {formatTime(message.sentAt)}
            </time>
            {message.editCount > 0 && <EditedTag at={message.editedAt} />}
          </header>
        )}

        {/* What was passed on is set apart from what the sender says themselves. */}
        <div className={message.forwarded ? "my-1 border-l-2 border-border pl-3" : "contents"}>
        {message.forwarded && (
          <p className="pb-meta m-0 mb-0.5 flex items-center gap-1.5">
            <Forward size={13} aria-hidden="true" />
            Forwarded
          </p>
        )}

        {editing ? (
          <EditForm initial={message.text} onSubmit={(text) => onEdit(message.id, text)} onCancel={() => setEditing(false)} />
        ) : message.encryption && message.encryption.state !== "open" && !message.text ? (
          <LockedNote encryption={message.encryption} own={isOwn} />
        ) : (
          message.text && (
            <div
              className={`whitespace-pre-wrap break-words text-base leading-normal text-text-body ${message.status === "pending" ? "opacity-60" : ""}`}
              aria-busy={message.status === "pending" || undefined}
            >
              {isEmojiOnly(message.text) ? (
                <p className="m-0 leading-[1.15]">
                  <EmojiText text={message.text} size={48} />
                  {editedMarker}
                </p>
              ) : (
                <Markdown blocks={blocks} trailing={editedMarker} />
              )}
            </div>
          )
        )}

        <MediaGallery message={message} />
        {message.attachments
          .filter((attachment) => !isMedia(attachment) && !isLockedFile(attachment))
          .map((attachment, index) => (
            <AttachmentView key={`${index}:${attachment.url}`} {...attachment} />
          ))}
        {isPending && message.attachments.length > 0 && <UploadStatus id={message.id} count={message.attachments.length} />}

        {!editing &&
          embedUrls.map((url) => (
            <LinkEmbed key={url} url={url} />
          ))}
        </div>

        {message.exposed && (
          <p className="pb-meta m-0 mt-0.5 flex items-center gap-1.5 text-xs" title="The servers it passed through could read it, and could have changed it.">
            <LockOpen size={12} aria-hidden="true" />
            Not encrypted
          </p>
        )}

        {message.status === "failed" && (
          <p role="alert" className="m-0 mt-1 flex flex-wrap items-center gap-x-2 text-xs text-error">
            <span>{message.failure?.message ?? "The message couldn't be sent."}</span>
            {message.failure?.retryable !== false && onRetry && (
              <Button variant="plain" type="button" className="font-semibold underline underline-offset-2" onClick={() => onRetry(message.id)}>
                Retry
              </Button>
            )}
            {onDiscard && (
              <Button variant="plain" type="button" className="text-text-tertiary underline underline-offset-2 hover:text-text" onClick={() => onDiscard(message.id)}>
                Delete
              </Button>
            )}
          </p>
        )}

        {message.reactions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {message.reactions.map((reaction) => {
              const mine = myUserId !== undefined && reaction.userIds.includes(myUserId);
              return (
                <ReactionChip
                  key={reaction.emoji}
                  emoji={reaction.emoji}
                  count={reaction.count}
                  mine={mine}
                  onToggle={(present) => onToggleReaction(message.id, reaction.emoji, present)}
                />
              );
            })}
          </div>
        )}
      </div>

      {!editing && (!isLocal || isPending) && (
        // By touch there is no hovering, so every row would carry the whole bar: there it is only the button to the menu.
        <div
          data-message-toolbar
          className="hidden absolute -top-4 right-4 z-10 items-center gap-0.5 rounded-lg border border-border-secondary bg-surface-secondary p-0.5 shadow-popover group-focus-visible:flex group-has-[:focus-visible]:flex group-hover:flex pointer-coarse:top-0 pointer-coarse:right-2 pointer-coarse:flex pointer-coarse:border-0 pointer-coarse:bg-transparent pointer-coarse:shadow-none"
        >
          {quickFaces.map(({ face, label }) => {
            const reaction = puffReaction(face);
            const mine = message.reactions.some((r) => r.emoji === reaction && myUserId !== undefined && r.userIds.includes(myUserId));
            return (
              <Button variant="plain"
                key={face}
                type="button"
                className={pointerOnly}
                aria-label={`${mine ? "Remove" : "Add"} ${label} reaction`}
                title={label}
                onClick={() => onToggleReaction(message.id, reaction, !mine)}
              >
                <PuffFace reaction={reaction} size={20} />
              </Button>
            );
          })}
          {onOpenPicker && (
            <Button variant="plain"
              type="button"
              className={pointerOnly}
              aria-label="Add reaction"
              title="Add reaction"
              aria-haspopup="dialog"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenPicker(message.id, { x: rect.left, y: rect.bottom + 4 });
              }}
            >
              <SmilePlus size={16} />
            </Button>
          )}
          {onOpenPicker && !isLocal && <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border-secondary pointer-coarse:hidden" />}
          {onReply && !isLocal && (
            <Button variant="plain" type="button" className={pointerOnly} aria-label="Reply" title="Reply" onClick={() => onReply(message.id)}>
              <Reply size={16} />
            </Button>
          )}
          {onForward && !isLocal && (
            <Button variant="plain" type="button" className={pointerOnly} aria-label="Forward" title="Forward" onClick={() => onForward(message.id)}>
              <Forward size={16} />
            </Button>
          )}
          {/* Delete is deliberately not here: it lives in the menu, behind a confirmation. */}
          {isOwn && !isLocal && !message.forwarded && (
            <Button variant="plain" type="button" className={pointerOnly} aria-label="Edit message" title="Edit" onClick={() => setEditing(true)}>
              <Pencil size={16} />
            </Button>
          )}
          {onOpenMenu && !isLocal && (
            <Button variant="plain"
              type="button"
              className={toolButton}
              aria-label="More actions"
              title="More"
              aria-haspopup="menu"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenMenu(message.id, { x: rect.left, y: rect.bottom + 4 });
              }}
            >
              <MoreHorizontal size={16} />
            </Button>
          )}
        </div>
      )}
    </article>
  );
});
