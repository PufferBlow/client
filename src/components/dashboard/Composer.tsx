import { useCustomEmoji } from "../../features/catalog/customEmojiContext";
import type { CatalogItem } from "../../features/catalog/api";
import type { StickerOrigin, StickerPlace } from "../../features/catalog/outside";
import { showToast } from "../../lib/toast";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, AtSign, Eye, EyeOff, File as FileIcon, Music, Paperclip, Pencil, Reply, Send, Smile, Trash2, Upload, X } from "lucide-react";
import { EmojiPickerPopover } from "../ui/EmojiPickerPopover";
import { classifyAuthError } from "../../utils/authErrors";
import { useAutoGrow } from "../../hooks/useAutoGrow";
import { applyEdit, fits, handleFormatShortcut } from "../../lib/textEditing";
import { SPOILER_PREFIX, descriptionOf, displayName, fileKind, formatBytes, renamed, withDescription } from "../../lib/files";
import { AttachmentEditor, type AttachmentDetails } from "./AttachmentEditor";
import { commandTyped, findSlashQuery, matchCommands, type OptionValue, type SlashCommand } from "../../features/bots/slash";
import { CommandForm } from "./CommandForm";
import { encodeTags, findTagQuery, matchTaggables, type Taggable } from "../../lib/channelTags";
import { ChannelIcon } from "../channels/ChannelIcon";
import { findMentionQuery, insertMention, matchMentionables, type Mentionable } from "../../lib/mentions";
import {
  completeTypedShortcode,
  findShortcodeQuery,
  insertShortcode,
  matchShortcodes,
  replaceShortcodes,
  type ShortcodeSuggestion,
} from "../../lib/shortcodes";
import { Emoji } from "../ui/Emoji";
import { attachmentLabel } from "../../features/messages/replies";
import type { Message } from "../../features/messages/types";
import { Avatar } from "./Avatar";
import { MessageSnippet } from "./MessageQuote";
import { TypingIndicator } from "./TypingIndicator";
import { Button, Input, Textarea } from "@pufferblow/spines";

/** One row of the suggestion list: a person to mention, a channel to tag, an emoji to insert or a bot's command to use. */
type Suggestion = { kind: "mention"; item: Mentionable } | { kind: "channel"; item: Taggable } | { kind: "emoji"; item: ShortcodeSuggestion } | { kind: "command"; item: SlashCommand };

const LIST_LABEL = { mention: "People to mention", channel: "Channels to tag", emoji: "Emoji", command: "Commands" } as const;
const optionKey = (s: Suggestion) => (s.kind === "mention" ? s.item.id : s.kind === "channel" ? s.item.tag : s.kind === "emoji" ? s.item.name : `${s.item.botId}/${s.item.name}`);
const optionLabel = (s: Suggestion) => (s.kind === "mention" ? (s.item.handle ?? s.item.name) : s.kind === "channel" ? `#${s.item.label}` : s.kind === "emoji" ? `:${s.item.name}:` : `/${s.item.name}, ${s.item.botName}${s.item.online ? "" : ", offline"}`);

/** The bots' slash commands, where there are any. */
export interface SlashCommands {
  commands: readonly SlashCommand[];
  /** Called when a `/` is typed, so the list is only asked for then. */
  onOpen: () => void;
  onRun: (command: SlashCommand, values: Record<string, OptionValue>) => Promise<void>;
  /** The channels a command's channel option can name. */
  channels: { id: string; name: string }[];
}

interface ComposerProps {
  channelName: string;
  /** Who the message goes to, as shown in the field ("#general", "@grace"). Defaults to `#channelName`. */
  target?: string;
  /** Instance limit for message text, when known. */
  maxLength?: number;
  /** Instance limit for all attachments of one message together, in MB, when known. */
  maxAttachmentMB?: number;
  /** The message being replied to, shown above the field until sent or cancelled. */
  replyingTo?: { id: string; authorName: string } & Partial<Pick<Message, "text" | "attachments">> & { colour?: string };
  /** Shows the message being replied to in the log. */
  onShowReplied?: (id: string) => void;
  onCancelReply?: () => void;
  /** People (and `@everyone`, if the viewer may use it) offered when typing `@`. Omit for no suggestions. */
  mentionables?: Mentionable[];
  /** Channels offered when typing `#`, and tagged when named in what is sent. */
  taggable?: readonly Taggable[];
  /** Called when a `#` is typed, so the channels are only asked for then. */
  onTagOpen?: () => void;
  onSend: (input: { text: string; files: File[] }) => Promise<unknown>;
  /** Sends a sticker as a message of its own. Without this the picker has no Stickers tab. */
  onSendSticker?: (item: CatalogItem, from?: StickerOrigin) => Promise<unknown>;
  /** Where this writes to: the picker then also offers the stickers of your other servers, where they are taken. */
  stickerPlace?: StickerPlace;
  /** Offered when the message starts with `/`. Omit where bots can't be used. */
  slash?: SlashCommands;
  /** Nothing can be sent for now (slow mode); what is written stays. */
  waiting?: boolean;
  /** Called as the user types, so the others can be told (the caller throttles). */
  onTyping?: () => void;
  /** Names of the people typing here, shown under the field. */
  typingNames?: readonly string[];
}

/** How close to the length limit the remaining-characters count appears. */
const counterThreshold = (maxLength: number) => Math.min(200, Math.max(20, Math.floor(maxLength * 0.1)));

/** A file waiting to be sent, with a local preview for images and video. */
interface PendingFile {
  id: number;
  file: File;
  spoiler: boolean;
  /** The name it is sent under (without the spoiler marker) and what it shows, both editable before sending. */
  name: string;
  description: string;
  previewUrl: string | null;
}

/** The file as it will be sent: renamed, marked as a spoiler and described as chosen. */
function toSend(pending: PendingFile): File {
  return withDescription(renamed(pending.file, (pending.spoiler ? SPOILER_PREFIX : "") + pending.name), pending.description);
}

function toPending(file: File, id: number): PendingFile {
  const kind = fileKind(file.type);
  const canPreview = (kind === "image" || kind === "video") && typeof URL.createObjectURL === "function";
  return { id, file, spoiler: false, name: displayName(file.name), description: descriptionOf(file), previewUrl: canPreview ? URL.createObjectURL(file) : null };
}

const releasePreview = (pending: PendingFile) => {
  if (pending.previewUrl) URL.revokeObjectURL(pending.previewUrl);
};

export function Composer({
  channelName,
  target = `#${channelName}`,
  maxLength,
  maxAttachmentMB,
  replyingTo,
  onCancelReply,
  onShowReplied,
  mentionables,
  taggable,
  onTagOpen,
  onSend,
  onSendSticker,
  stickerPlace,
  slash,
  waiting = false,
  onTyping,
  typingNames = [],
}: ComposerProps) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const nextFileId = useRef(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null);
  const customEmoji = useCustomEmoji();
  /** The popover closes itself on any press outside it, including on this button, so remember it was open to make the button a toggle. */
  const pickerWasOpen = useRef(false);

  // Typing `@` offers people to mention. The caret decides which `@word` is being typed.
  const [caret, setCaret] = useState(0);
  /**
   * Where the caret goes once rewritten text is in the field. Set as the text is drawn and not a frame later, or a
   * key pressed in between lands in the wrong place.
   */
  const nextCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = nextCaret.current;
    if (at === null) return;
    nextCaret.current = null;
    textInput.current?.setSelectionRange(at, at);
  });
  const rewriteText = (next: { text: string; caret: number }) => {
    nextCaret.current = next.caret;
    setText(next.text);
    setCaret(next.caret);
  };
  const [activeMention, setActiveMention] = useState(0);
  /** The `@word` whose list was dismissed with Escape; it stays away until the word changes. */
  const [dismissedMention, setDismissedMention] = useState<string | null>(null);
  const mention = useMemo(() => (mentionables?.length ? findMentionQuery(text, caret) : null), [mentionables, text, caret]);
  // Typing `#` offers channels to tag.
  const tag = useMemo(() => (mention || !(taggable || onTagOpen) ? null : findTagQuery(text, caret)), [mention, taggable, onTagOpen, text, caret]);
  const tagOpen = tag !== null;
  useEffect(() => {
    if (tagOpen) onTagOpen?.();
  }, [tagOpen, onTagOpen]);
  // Typing `:` and two letters offers emoji the same way (a `@word` or `#word` wins when the caret is in one).
  const shortcode = useMemo(() => (mention || tag ? null : findShortcodeQuery(text, caret)), [mention, tag, text, caret]);
  // A `/` at the very start offers the bots' commands.
  const slashQuery = useMemo(() => (slash ? findSlashQuery(text) : null), [slash, text]);
  const slashOpen = slashQuery !== null;
  const openSlash = slash?.onOpen;
  useEffect(() => {
    if (slashOpen) openSlash?.();
  }, [slashOpen, openSlash]);
  const [command, setCommand] = useState<SlashCommand | null>(null);
  useAutoGrow(textInput, text, command === null);
  const slashCommands = slash?.commands;
  const mentionKey = slashQuery !== null ? `/${slashQuery}` : mention ? `@${mention.start}:${mention.query}` : tag ? `#${tag.start}:${tag.query}` : shortcode ? `:${shortcode.start}:${shortcode.query}` : null;
  const suggestions = useMemo<Suggestion[]>(() => {
    if (mentionKey === null || mentionKey === dismissedMention) return [];
    if (slashQuery !== null) return matchCommands(slashCommands ?? [], slashQuery).map((item) => ({ kind: "command", item }));
    if (mention && mentionables) return matchMentionables(mentionables, mention.query).map((item) => ({ kind: "mention", item }));
    if (tag) return matchTaggables(taggable ?? [], tag.query).map((item) => ({ kind: "channel", item }));
    if (shortcode) return matchShortcodes(shortcode.query).map((item) => ({ kind: "emoji", item }));
    return [];
  }, [mention, tag, taggable, shortcode, mentionables, mentionKey, dismissedMention, slashQuery, slashCommands]);
  const suggesting = suggestions.length > 0;
  useEffect(() => setActiveMention(0), [mentionKey]);

  const startCommand = (chosen: SlashCommand) => {
    if (!chosen.online) {
      setError(`${chosen.botName} is offline right now.`);
      return;
    }
    setError(null);
    setText("");
    setCommand(chosen);
  };

  const closeCommand = () => {
    setCommand(null);
    requestAnimationFrame(() => textInput.current?.focus());
  };

  const pickSuggestion = (choice: Suggestion) => {
    if (choice.kind === "command") return startCommand(choice.item);
    const next =
      choice.kind === "mention" && mention
        ? insertMention(text, mention, caret, choice.item.handle ?? choice.item.name)
        : choice.kind === "channel" && tag
          ? insertMention(text, tag, caret, choice.item.label, "#")
        : choice.kind === "emoji" && shortcode
          ? insertShortcode(text, shortcode, caret, choice.item.emoji)
          : null;
    if (!next) return;
    if (maxLength !== undefined && next.text.length > maxLength) return;
    textInput.current?.focus();
    rewriteText(next);
  };

  const totalBytes = files.reduce((sum, f) => sum + f.file.size, 0);
  const tooLarge = maxAttachmentMB !== undefined && totalBytes > maxAttachmentMB * 1024 * 1024;
  const canSend = !sending && !waiting && !tooLarge && (text.trim().length > 0 || files.length > 0);
  const remaining = maxLength === undefined ? null : maxLength - text.length;
  const showCounter = remaining !== null && maxLength !== undefined && remaining <= counterThreshold(maxLength);

  const addFiles = useCallback((added: File[]) => {
    if (added.length === 0) return;
    setFiles((prev) => [...prev, ...added.map((file) => toPending(file, nextFileId.current++))]);
  }, []);

  const removeFile = (id: number) =>
    setFiles((prev) => {
      const gone = prev.find((f) => f.id === id);
      if (gone) releasePreview(gone);
      return prev.filter((f) => f.id !== id);
    });

  const editFile = (id: number, details: AttachmentDetails) => setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...details } : f)));

  const toggleSpoiler = (id: number) => setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, spoiler: !f.spoiler } : f)));

  // Previews are object URLs; let them go when the composer goes away.
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  });
  useEffect(() => () => filesRef.current.forEach(releasePreview), []);

  // Files dragged anywhere onto the window land here (and Electron doesn't navigate to them).
  useEffect(() => {
    let depth = 0;
    const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      addFiles(Array.from(e.dataTransfer?.files ?? []));
      textInput.current?.focus();
    };
    document.addEventListener("dragenter", onEnter);
    document.addEventListener("dragover", onOver);
    document.addEventListener("dragleave", onLeave);
    document.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("dragenter", onEnter);
      document.removeEventListener("dragover", onOver);
      document.removeEventListener("dragleave", onLeave);
      document.removeEventListener("drop", onDrop);
    };
  }, [addFiles]);

  const handleFiles = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(e.target.files ?? []));
    e.target.value = ""; // allow picking the same file again
  };

  /** Pasted files (a screenshot, files copied in the file manager) are attached instead of pasted as text. */
  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length === 0) return;
    e.preventDefault();
    addFiles(pasted);
  };

  const sendSticker = async (item: CatalogItem, from?: StickerOrigin) => {
    setPicker(null);
    try {
      await onSendSticker?.(item, from);
    } catch (error) {
      // Nothing was written in the field to lose, and the person can pick it again.
      showToast(classifyAuthError(error, "Couldn't send the sticker.").message, "error");
    }
  };

  /** Put an emoji where the caret is (or replace the selection), then hand focus back to the field. */
  const insertEmoji = (emoji: string) => {
    setPicker(null);
    // After the popover has closed, since closing hands focus back to whatever had it before.
    requestAnimationFrame(() => {
      const input = textInput.current;
      if (!input) return;
      const start = input.selectionStart;
      const end = input.selectionEnd;
      const edit = { from: start, to: end, insert: emoji, selectionStart: start + emoji.length, selectionEnd: start + emoji.length };
      if (fits(input.value, edit, maxLength)) applyEdit(input, edit, setText);
      else input.focus();
    });
  };

  // Starting a reply puts the caret in the field, ready to type it.
  const replyingToId = replyingTo?.id;
  useEffect(() => {
    if (replyingToId) textInput.current?.focus();
  }, [replyingToId]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggesting && !e.nativeEvent.isComposing) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActiveMention((i) => (i + step + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const choice = suggestions[activeMention] ?? suggestions[0];
        if (choice) pickSuggestion(choice);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissedMention(mentionKey);
        return;
      }
    }
    if (e.key === "Escape" && replyingTo && onCancelReply) {
      e.preventDefault();
      onCancelReply();
      return;
    }
    // Enter sends; Shift+Enter is a new line. Not while an IME is composing (Enter picks the candidate).
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
      return;
    }
    handleFormatShortcut(e, setText, maxLength);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    const written = encodeTags(replaceShortcodes(text.trim(), new Set(customEmoji.byAlias.keys())), taggable ?? []);
    // A tag is sent as the channel's id, which is longer than its name.
    if (maxLength !== undefined && text.trim().length <= maxLength && written.length > maxLength) {
      setError("The channel tags make this message too long. Remove one, or shorten the text.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSend({ text: written, files: files.map(toSend) });
      setText("");
      files.forEach(releasePreview);
      setFiles([]);
    } catch (err) {
      setError(classifyAuthError(err, "Message couldn't be sent. Try again.").message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="relative mx-3.5 mb-3.5 shrink-0">
      {suggesting && (
        <ul
          id="composer-mentions"
          role="listbox"
          aria-label={LIST_LABEL[suggestions[0]!.kind]}
          className="absolute bottom-full left-0 right-0 z-20 m-0 mb-2 max-h-72 list-none overflow-y-auto rounded-lg bg-surface-tertiary p-1.5 shadow-popover"
        >
          {suggestions.map((choice, i) => (
            <li
              key={optionKey(choice)}
              id={`composer-mention-${i}`}
              role="option"
              aria-label={optionLabel(choice)}
              aria-selected={i === activeMention}
              onMouseDown={(e) => {
                e.preventDefault(); // keep the caret in the field
                pickSuggestion(choice);
              }}
              onMouseEnter={() => setActiveMention(i)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm ${i === activeMention ? "bg-text/10 text-text" : "text-text-body"}`}
            >
              {choice.kind === "command" ? (
                <>
                  <Avatar name={choice.item.botName} src={null} seed={choice.item.botId} size={24} />
                  <span className={`flex min-w-0 flex-1 items-baseline gap-2 ${choice.item.online ? "" : "opacity-60"}`}>
                    <span className="shrink-0 font-medium">/{choice.item.name}</span>
                    {choice.item.options.length > 0 && <span className="shrink-0 text-xs text-text-muted">{choice.item.options.map((o) => o.name).join(" ")}</span>}
                    <span className="min-w-0 truncate text-text-tertiary">{choice.item.description}</span>
                  </span>
                  <span className="shrink-0 text-xs text-text-muted">{choice.item.online ? choice.item.botName : `${choice.item.botName} is offline`}</span>
                </>
              ) : choice.kind === "channel" ? (
                <>
                  <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center text-text-tertiary">
                    <ChannelIcon type={choice.item.type} isPrivate={choice.item.isPrivate} size={16} />
                  </span>
                  <span className="min-w-0 truncate font-medium">{choice.item.name}</span>
                  {choice.item.server && <span className="ml-auto min-w-0 truncate text-xs text-text-muted">{choice.item.server}</span>}
                </>
              ) : choice.kind === "emoji" ? (
                <>
                  <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center text-base">
                    <Emoji char={choice.item.emoji} size="1.4em" />
                  </span>
                  <span className="min-w-0 truncate font-medium">:{choice.item.name}:</span>
                </>
              ) : (
                <>
                  {choice.item.everyone ? (
                    <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-text/15 text-text">
                      <AtSign size={14} />
                    </span>
                  ) : (
                    <Avatar name={choice.item.name} src={choice.item.avatarUrl} seed={choice.item.id} size={24} />
                  )}
                  <span className="min-w-0 truncate font-medium">{choice.item.name}</span>
                  {choice.item.handle && <span className="min-w-0 truncate text-text-muted">{choice.item.handle.slice(choice.item.name.length)}</span>}
                  {choice.item.everyone && <span className="ml-auto shrink-0 text-xs text-text-muted">Notify everyone who can read this channel</span>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mb-1.5 flex items-center gap-1.5 px-1 text-sm text-error">
          <AlertCircle size={14} aria-hidden="true" />
          {error}
        </p>
      )}
      {command && slash && (
        <CommandForm
          key={`${command.botId}/${command.name}`}
          command={command}
          people={mentionables ?? []}
          channels={slash.channels}
          onRun={async (values) => {
            await slash.onRun(command, values);
            closeCommand();
          }}
          onClose={closeCommand}
        />
      )}
      {/* Kept while a command is filled in, so the files and the reply waiting in it are still there after. */}
      <form
        onSubmit={submit}
        hidden={command !== null}
        className="rounded-lg bg-surface-secondary text-text-tertiary"
      >
        {replyingTo && (
          <div className="flex items-center gap-3 border-b border-border-secondary py-2 pl-3 pr-2 text-sm">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center text-text-muted">
              <Reply size={16} />
            </span>
            <Button variant="plain"
              type="button"
              title="Show the message"
              onClick={() => onShowReplied?.(replyingTo.id)}
              className="min-w-0 flex-1 rounded-sm border-0 bg-transparent p-0 text-left leading-5 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="block truncate text-text-tertiary">
                Replying to{" "}
                <span className="font-semibold text-text" style={{ color: replyingTo.colour }}>
                  {replyingTo.authorName}
                </span>
              </span>
              {replyingTo.text !== undefined && (
                <span className="block truncate text-text-body">
                  <MessageSnippet text={replyingTo.text} attachment={attachmentLabel(replyingTo.attachments ?? [])} />
                </span>
              )}
            </Button>
            {onCancelReply && (
              <Button variant="plain"
                type="button"
                aria-label="Cancel reply"
                title="Cancel reply (Esc)"
                onClick={onCancelReply}
                className="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-text-tertiary transition-colors hover:bg-surface-tertiary hover:text-text"
              >
                <X size={16} />
              </Button>
            )}
          </div>
        )}
        {files.length > 0 && (
          <>
            <ul aria-label="Attachments" className="m-0 flex list-none gap-3 overflow-x-auto px-3 pb-2 pt-3.5">
              {files.map((pending) => (
                <AttachmentPreview
                  key={pending.id}
                  pending={pending}
                  onRemove={() => removeFile(pending.id)}
                  onToggleSpoiler={() => toggleSpoiler(pending.id)}
                  onEdit={(details) => editFile(pending.id, details)}
                />
              ))}
            </ul>
            {tooLarge && maxAttachmentMB !== undefined && (
              <p role="alert" className="m-0 flex items-center gap-1.5 px-3.5 pb-1 text-xs text-error">
                <AlertCircle size={13} aria-hidden="true" />
                {formatBytes(totalBytes)} in total; this server allows {maxAttachmentMB} MB per message.
              </p>
            )}
            <div className="mx-3 border-t border-border-secondary" />
          </>
        )}
        <div className="flex items-end gap-3 py-1.75 pl-3 pr-2">
          <Input variant="plain" ref={fileInput} type="file" multiple hidden onChange={handleFiles} />
          <Button variant="plain"
            type="button"
            aria-label="Attach files"
            onClick={() => fileInput.current?.click()}
            className="mb-0.75 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-tertiary hover:text-text"
          >
            <Paperclip size={15} />
          </Button>
          <Textarea variant="plain"
            ref={textInput}
            rows={1}
            value={text}
            onChange={(e) => {
              // The closing colon of `:tada:` turns it into the emoji on the spot.
              const typed = e.target.selectionStart;
              const closed = (e.nativeEvent as InputEvent).inputType === "insertText" ? completeTypedShortcode(e.target.value, typed) : null;
              if (closed && (maxLength === undefined || closed.text.length <= maxLength)) {
                rewriteText(closed);
              } else {
                setText(e.target.value);
                setCaret(typed);
                // `/roll ` picks the command as choosing it from the list would.
                const named = slash && commandTyped(slash.commands, e.target.value);
                if (named) startCommand(named);
              }
              if (e.target.value.trim() && !(slash && e.target.value.startsWith("/"))) onTyping?.();
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            maxLength={maxLength}
            placeholder={`Message ${target}`}
            aria-label={`Message ${target}`}
            aria-describedby={showCounter ? "composer-remaining" : undefined}
            aria-autocomplete="list"
            aria-controls={suggesting ? "composer-mentions" : undefined}
            aria-activedescendant={suggesting ? `composer-mention-${activeMention}` : undefined}
            className="max-h-[50vh] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2 text-sm leading-5 text-text outline-none placeholder:text-text-tertiary"
          />
          {showCounter && remaining !== null && (
            <span
              id="composer-remaining"
              aria-label={`${remaining} characters left`}
              className={`mb-2.5 shrink-0 text-xs tabular-nums ${remaining <= 0 ? "text-error" : remaining <= 20 ? "text-warning" : "text-text-muted"}`}
            >
              {remaining}
            </span>
          )}
          <Button variant="plain"
            type="button"
            aria-label="Add emoji"
            aria-haspopup="dialog"
            aria-expanded={picker !== null}
            onPointerDown={() => {
              pickerWasOpen.current = picker !== null;
            }}
            onClick={(e) => {
              if (pickerWasOpen.current) {
                pickerWasOpen.current = false;
                return; // this press already closed it
              }
              const rect = e.currentTarget.getBoundingClientRect();
              setPicker({ x: rect.right, y: rect.top });
            }}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface-tertiary hover:text-text ${picker ? "bg-surface-tertiary text-primary" : ""}`}
          >
            <Smile size={18} />
          </Button>
          <Button variant="plain"
            type="submit"
            aria-label="Send message"
            disabled={!canSend}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary text-on-primary transition-[background-color,color,transform] active:scale-95 disabled:bg-transparent disabled:text-text-muted"
          >
            <Send size={16} />
          </Button>
        </div>
      </form>
      {/* Lives in the space under the field, so it never moves the layout. */}
      <div className="absolute left-2 right-2 top-full h-3.5">
        <TypingIndicator names={typingNames} />
      </div>
      {picker && (
        <EmojiPickerPopover
          x={picker.x}
          y={picker.y}
          side="top"
          align="end"
          onSelect={insertEmoji}
          onCustom={(item) => insertEmoji(`:${item.alias}: `)}
          onSticker={onSendSticker ? (item, from) => void sendSticker(item, from) : undefined}
          stickerPlace={stickerPlace}
          onClose={() => setPicker(null)}
        />
      )}
      {dragging &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[80] grid place-items-center bg-background/70 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-text/40 bg-surface-secondary px-12 py-9 text-center shadow-modal">
              <span className="grid size-14 place-items-center rounded-full bg-text/15 text-text">
                <Upload size={26} />
              </span>
              <p className="m-0 text-base font-bold text-text">Drop to attach</p>
              <p className="m-0 text-sm text-text-muted">The files will be added to your message to {target}.</p>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** One file waiting to be sent: a preview (or icon), its name and size, and spoiler/remove actions. */
function AttachmentPreview({
  pending,
  onRemove,
  onToggleSpoiler,
  onEdit,
}: {
  pending: PendingFile;
  onRemove: () => void;
  onToggleSpoiler: () => void;
  onEdit: (details: AttachmentDetails) => void;
}) {
  const { file, spoiler, previewUrl, name, description } = pending;
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const kind = fileKind(file.type);
  const hide = spoiler ? "scale-110 blur-xl" : "";
  const action = "grid h-7 w-7 place-items-center text-text-tertiary transition-colors hover:bg-surface-tertiary hover:text-text";

  return (
    <li className="relative w-[164px] shrink-0 rounded-xl border border-border-secondary bg-background-secondary p-2">
      <div className="relative grid h-[108px] place-items-center overflow-hidden rounded-lg bg-surface">
        {kind === "image" && previewUrl ? (
          <img src={previewUrl} alt="" className={`h-full w-full object-cover ${hide}`} />
        ) : kind === "video" && previewUrl ? (
          <video src={previewUrl} muted preload="metadata" className={`h-full w-full object-cover ${hide}`} />
        ) : kind === "audio" ? (
          <Music size={30} className="text-text-muted" aria-hidden="true" />
        ) : (
          <FileIcon size={30} className="text-text-muted" aria-hidden="true" />
        )}
        {spoiler && (
          <span className="absolute rounded-full bg-black/75 px-2.5 py-0.5 text-xs font-bold text-white">SPOILER</span>
        )}
      </div>
      <p className="m-0 mt-1.5 truncate text-xs text-text-secondary" title={name}>
        {name}
      </p>
      <p className="m-0 text-xs text-text-muted">{formatBytes(file.size)}</p>
      <div className="absolute -right-2 -top-2 flex overflow-hidden rounded-lg border border-border-secondary bg-surface-secondary shadow-popover">
        <Button variant="plain"
          ref={editButton}
          type="button"
          aria-label={`Edit ${name}`}
          aria-expanded={editing}
          title={kind === "image" || kind === "video" ? "Edit name and description" : "Rename"}
          onClick={() => setEditing((open) => !open)}
          className={`${action} ${description ? "text-primary" : ""}`}
        >
          <Pencil size={14} />
        </Button>
        <Button variant="plain"
          type="button"
          aria-label={spoiler ? `Unmark ${name} as spoiler` : `Mark ${name} as spoiler`}
          aria-pressed={spoiler}
          title={spoiler ? "Remove spoiler" : "Mark as spoiler"}
          onClick={onToggleSpoiler}
          className={`${action} ${spoiler ? "text-primary" : ""}`}
        >
          {spoiler ? <EyeOff size={14} /> : <Eye size={14} />}
        </Button>
        <Button variant="plain" type="button" aria-label={`Remove ${name}`} title="Remove" onClick={onRemove} className={`${action} hover:text-error`}>
          <Trash2 size={14} />
        </Button>
      </div>
      {editing && <AttachmentEditor anchor={editButton} originalName={displayName(file.name)} describable={kind === "image" || kind === "video"} value={{ name, description }} onSave={onEdit} onClose={() => setEditing(false)} />}
    </li>
  );
}
