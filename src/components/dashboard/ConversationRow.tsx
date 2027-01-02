import { NavLink } from "react-router";
import { X } from "lucide-react";
import { Button, lookOf } from "@pufferblow/spines";
import { conversationPath, type Conversation } from "../../features/dms/api";
import { useReadTags } from "../../features/channels/useReadTags";
import { useTypingUsers } from "../../features/typing/store";
import type { UserProfile } from "../../features/users/types";
import { toPlainText } from "../../lib/markdown";
import { elsewhere, personName } from "../../lib/personName";
import { shortWhen } from "../../lib/shortWhen";
import { PersonName } from "../people/PersonName";
import { EmojiText } from "../ui/Emoji";
import { Avatar, CountBadge } from "./Avatar";

interface ConversationRowProps {
  conversation: Conversation;
  /** Their profile, when this server lists it: how they chose to look. */
  person: UserProfile | undefined;
  home: string | undefined;
  active: boolean;
  unread: number;
  onMenu: (point: { x: number; y: number }) => void;
  onClose: () => void;
}

/** When there is no text to show: what the last message was instead. */
function emptyPreview({ lastMessageAt, lastMessageEncryption: encryption }: Conversation): string {
  if (!lastMessageAt) return "";
  if (encryption?.state === "sealed") return "";
  return encryption && encryption.state !== "open" ? "Encrypted message" : "Sent an attachment";
}

/** One conversation in the sidebar: who it is with, the last thing said (or that they are typing), and when. */
export function ConversationRow({ conversation: c, person, home, active, unread, onMenu, onClose }: ConversationRowProps) {
  const name = personName({ username: c.peerUsername, host: c.peerHost }, home);
  const host = elsewhere(c.peerHost, home);
  const typing = useTypingUsers(c.id).length > 0;
  const preview = toPlainText(c.lastMessagePreview, useReadTags(c.lastMessagePreview)).replace(/\s+/g, " ").trim() || emptyPreview(c);
  const bright = active || unread > 0;

  return (
    <li className="group/dm relative">
      <NavLink
        to={conversationPath(c, home)}
        aria-current={active ? "page" : undefined}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu({ x: e.clientX, y: e.clientY });
        }}
        className={`flex h-[52px] items-center gap-3 rounded-md px-2 no-underline transition-colors duration-(--motion-fast) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${active ? "bg-surface-tertiary" : "hover:bg-surface-secondary"}`}
      >
        <Avatar
          name={name}
          src={c.peerAvatarUrl}
          seed={c.peerUserId}
          size={36}
          presence={c.peerStatus}
          bristle={unread > 0}
          frame={person && lookOf(person).ringSmall}
          ringColor={active ? "var(--color-surface-tertiary)" : "var(--color-background-secondary)"}
        />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="flex items-baseline gap-1.5">
            <PersonName name={name} person={person} dim={!bright && c.peerStatus === "offline"} className={`text-sm ${unread > 0 ? "font-bold" : "font-semibold"} ${bright ? "text-text" : "text-text-secondary"}`} />
            {host && <span className="min-w-0 shrink-[4] truncate text-xs text-text-muted">{host}</span>}
            <span className="ml-auto shrink-0 pl-1 text-xs text-text-muted group-focus-within/dm:invisible group-hover/dm:invisible">{shortWhen(c.lastMessageAt)}</span>
          </span>
          <span className="mt-1 flex h-4 items-center gap-2">
            {typing ? (
              <span className="truncate text-xs font-medium text-text">typing…</span>
            ) : (
              <span className={`truncate text-xs ${unread > 0 ? "text-text-body" : "text-text-muted"}`}>
                {c.lastMessageSenderIsMe && preview ? "You: " : ""}
                <EmojiText text={preview} size="1.1em" />
              </span>
            )}
            <CountBadge count={unread} className="ml-auto h-4! shrink-0" />
          </span>
        </span>
      </NavLink>
      <Button
        variant="plain"
        type="button"
        aria-label={`Close the conversation with ${name}`}
        title="Close conversation"
        onClick={onClose}
        className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-sm bg-transparent text-text-tertiary opacity-0 hover:bg-text/10 hover:text-text focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-focus group-hover/dm:opacity-100"
      >
        <X size={14} aria-hidden="true" />
      </Button>
    </li>
  );
}
