import { Button, fishUrl, patternUrl, type Expression } from "@pufferblow/spines";
import type { ReactNode } from "react";
import { Paperclip } from "lucide-react";
import { useReadTags } from "../../features/channels/useReadTags";
import { toPlainText } from "../../lib/markdown";
import { Avatar } from "../dashboard/Avatar";
import { EmojiText } from "../ui/Emoji";

/** What the avatars sit on, so their dots and glyphs are cut out of the panel. */
const PANEL_COLOUR = "var(--color-surface-secondary)";

/** The whole row is the target. */
export const rowButton =
  "flex w-full min-w-0 cursor-pointer items-start gap-3 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left outline-none transition-colors duration-(--motion-fast) hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

/** A row's buttons: out of the way until the row is pointed at or focused, always there without a mouse. */
export const rowActions =
  "absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity duration-(--motion-fast) group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100";

export function IconButton({ label, title, onClick, children, pressed, disabled }: { label: string; title: string; onClick: () => void; children: ReactNode; pressed?: boolean; disabled?: boolean }) {
  return (
    <Button
      variant="plain"
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-8 shrink-0 cursor-pointer place-items-center rounded-md border-0 outline-none transition-colors duration-(--motion-fast) hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-tertiary ${pressed ? "bg-active text-text" : "bg-surface-secondary text-text-tertiary"}`}
    >
      {children}
    </Button>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <h3 className="pb-section-label m-0 px-2.5 pb-1.5 pt-3">{children}</h3>;
}

/** Someone's avatar with a small sign of what they did in its corner. */
export function ActorAvatar({ name, src, seed, bristle, colour, glyph }: { name: string; src?: string | null; seed: string; bristle?: boolean; colour?: string; glyph: ReactNode }) {
  return (
    <span className="relative mt-0.5 shrink-0">
      <Avatar name={name} src={src} seed={seed} size={36} bristle={bristle} bristleColour={colour} ringColor={PANEL_COLOUR} />
      <span aria-hidden="true" className="absolute -bottom-1 -right-1 grid size-[18px] place-items-center rounded-full bg-text text-on-primary shadow-[0_0_0_2px_var(--color-surface-secondary)]">
        {glyph}
      </span>
    </span>
  );
}

/** The start of what a message says; what it was when it has no words. */
export function MessageText({ text, hasAttachments = false, deleted = false, read = false }: { text: string; hasAttachments?: boolean; deleted?: boolean; read?: boolean }) {
  const plain = toPlainText(text, useReadTags(text)).replace(/\s+/g, " ").trim();
  if (deleted) return <span className="block text-sm italic text-text-muted">The message was deleted.</span>;
  if (!plain && !hasAttachments) return null;
  return (
    <>
      {plain && (
        <span className={`line-clamp-2 break-words text-sm leading-snug ${read ? "text-text-tertiary" : "text-text-body"}`}>
          <EmojiText text={plain} size="1.1em" />
        </span>
      )}
      {hasAttachments && (
        <span className="pb-meta mt-0.5 flex items-center gap-1">
          <Paperclip size={12} aria-hidden="true" />
          {plain ? "Attachment" : "Sent an attachment"}
        </span>
      )}
    </>
  );
}

/** Nothing to show: one of the fish, drifting among the bubbles. */
export function InboxEmpty({ face, title, children }: { face: Expression; title: string; children: ReactNode }) {
  return (
    <div className="relative grid min-h-[300px] flex-1 place-items-center overflow-hidden">
      {/* The pattern is drawn in ink for coloured banners; turned white, it shows on the dark panel. */}
      <div aria-hidden="true" className="absolute inset-0 opacity-40 invert" style={{ background: `url(${patternUrl("bubbles")}) center / 150px` }} />
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(closest-side,var(--color-surface-secondary)_35%,transparent_160%)]" />
      <div className="relative flex flex-col items-center px-8 text-center">
        <img src={fishUrl(face, "paper")} alt="" width={72} height={72} draggable={false} className="size-[72px] select-none" />
        <p className="pb-title m-0 mt-4">{title}</p>
        <p className="m-0 mt-1.5 max-w-[270px] text-sm text-text-tertiary">{children}</p>
      </div>
    </div>
  );
}
