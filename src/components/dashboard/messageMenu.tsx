import { Copy, Fingerprint, Flag, Forward, Pencil, Pin, PinOff, Reply, SmilePlus, Trash2 } from "lucide-react";
import { PUFF_FACES, PuffFace, puffReaction } from "@pufferblow/spines";
import type { MenuEntry } from "../ui/ContextMenu";
import { canDeleteMessage, canEditMessage, canReportMessage } from "../../features/messages/permissions";
import type { Message } from "../../features/messages/types";
import type { UserProfile } from "../../features/users/types";

export interface MessageMenuActions {
  react: (emoji: string, present: boolean) => void;
  openPicker: () => void;
  reply: () => void;
  forward: () => void;
  copyText: () => void;
  copyId: () => void;
  edit: () => void;
  requestDelete: () => void;
  report: () => void;
  /** Pin or unpin: only offered when given (the viewer may moderate and the channel supports pins). */
  pin?: { pinned: boolean; toggle: () => void };
}

/** Who may do what to a message. Channels use the role-based rules; DMs pass their own. */
export interface MessagePermissions {
  canEdit: (message: Message, viewer: UserProfile | undefined) => boolean;
  canDelete: (message: Message, viewer: UserProfile | undefined) => boolean;
  canReport: (message: Message, viewer: UserProfile | undefined) => boolean;
}

export const CHANNEL_PERMISSIONS: MessagePermissions = {
  canEdit: canEditMessage,
  canDelete: canDeleteMessage,
  canReport: canReportMessage,
};

/**
 * The actions offered for one message, in groups: react, answer or pass on, keep, and last what takes it away.
 * Only things the app and backend support are listed; mark-unread and permalinks are absent until they exist.
 * The keys work in the open menu and on a focused message (see `MessageLog`).
 */
export function messageMenuEntries(
  message: Message,
  viewer: UserProfile | undefined,
  actions: MessageMenuActions,
  permissions: MessagePermissions = CHANNEL_PERMISSIONS,
): MenuEntry[] {
  const mine = (emoji: string) => message.reactions.some((r) => r.emoji === emoji && viewer !== undefined && r.userIds.includes(viewer.user_id));
  // An encrypted message this device can't open has nothing to pass on.
  const readable = !message.encryption || message.encryption.state === "open";
  const hasText = message.text.trim().length > 0;

  const entries: MenuEntry[] = [
    {
      kind: "choices",
      id: "react",
      label: "Add reaction",
      choices: [
        ...PUFF_FACES.map(({ face, label }) => {
          const reaction = puffReaction(face);
          return {
            id: reaction,
            label: `${mine(reaction) ? "Remove" : "Add"} ${label} reaction`,
            content: <PuffFace reaction={reaction} size={22} />,
            pressed: mine(reaction),
            onSelect: () => actions.react(reaction, !mine(reaction)),
          };
        }),
        {
          id: "more-reactions",
          label: "More reactions…",
          content: <SmilePlus size={20} aria-hidden="true" className="text-text-secondary" />,
          onSelect: actions.openPicker,
        },
      ],
    },
    { kind: "separator", id: "sep-react" },
    { kind: "item", id: "reply", label: "Reply", icon: <Reply size={15} />, onSelect: actions.reply, shortcut: { key: "r", label: "R" } },
    ...(readable ? [{ kind: "item" as const, id: "forward", label: "Forward", icon: <Forward size={15} />, onSelect: actions.forward, shortcut: { key: "f", label: "F" } }] : []),
  ];
  // A forwarded message is someone else's words: changing them under its label would be putting words in their mouth.
  if (permissions.canEdit(message, viewer) && !message.forwarded) {
    entries.push({ kind: "item", id: "edit", label: "Edit message", icon: <Pencil size={15} />, onSelect: actions.edit, shortcut: { key: "e", label: "E" } });
  }

  entries.push({ kind: "separator", id: "sep-keep" });
  if (hasText) entries.push({ kind: "item", id: "copy-text", label: "Copy text", icon: <Copy size={15} />, onSelect: actions.copyText, shortcut: { key: "c", label: "C" } });
  if (actions.pin) {
    entries.push({
      kind: "item",
      id: "pin",
      label: actions.pin.pinned ? "Unpin message" : "Pin message",
      icon: actions.pin.pinned ? <PinOff size={15} /> : <Pin size={15} />,
      onSelect: actions.pin.toggle,
      shortcut: { key: "p", label: "P" },
    });
  }
  entries.push({ kind: "item", id: "copy-id", label: "Copy message ID", icon: <Fingerprint size={15} />, onSelect: actions.copyId });

  const canReport = permissions.canReport(message, viewer);
  const canDelete = permissions.canDelete(message, viewer);
  if (canReport || canDelete) entries.push({ kind: "separator", id: "sep-danger" });
  if (canReport) entries.push({ kind: "item", id: "report", label: "Report message", icon: <Flag size={15} />, onSelect: actions.report, danger: true });
  if (canDelete) {
    entries.push({ kind: "item", id: "delete", label: "Delete message", icon: <Trash2 size={15} />, onSelect: actions.requestDelete, danger: true, shortcut: { key: "delete", label: "Del" } });
  }

  return entries;
}
