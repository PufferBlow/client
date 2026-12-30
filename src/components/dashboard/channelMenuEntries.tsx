import { Bell, BellOff, CheckCheck, CopyPlus, Fingerprint, Headphones, HeadphoneOff, Link2, Mic, MicOff, Phone, PhoneOff, Plus, Settings2, Trash2, UserPlus } from "lucide-react";
import type { MenuEntry } from "../ui/ContextMenu";
import { hasText, hasVoice, type Channel } from "../../features/channels/types";
import { joinGroups } from "./sidebarMenuEntries";

export interface ChannelMenuContext {
  unread: number;
  muted: boolean;
  /** Where the viewer stands in the channel's call, for channels that have one. */
  call: { state: "out" | "in"; full: boolean; micOff: boolean; deafened: boolean };
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** May choose who is let into private channels. */
  canManagePeople: boolean;
  /** Links only make sense when the client is served over http(s), not from a packaged app. */
  canCopyLink: boolean;
  actions: {
    joinCall: () => void;
    leaveCall: () => void;
    toggleMic: () => void;
    toggleDeafen: () => void;
    markRead: () => void;
    toggleMute: () => void;
    copyLink: () => void;
    copyId: () => void;
    addPeople: () => void;
    create: () => void;
    duplicate: () => void;
    settings: () => void;
    remove: () => void;
  };
}

/** Getting in and out of the call, and your microphone and sound while you are in it. */
function callEntries({ call, actions }: ChannelMenuContext): MenuEntry[] {
  if (call.state === "out")
    return [{ kind: "item", id: "join-call", label: call.full ? "Call is full" : "Join call", icon: <Phone size={15} />, onSelect: actions.joinCall, disabled: call.full }];
  return [
    { kind: "item", id: "mic", label: call.micOff ? "Unmute microphone" : "Mute microphone", icon: call.micOff ? <Mic size={15} /> : <MicOff size={15} />, onSelect: actions.toggleMic },
    { kind: "item", id: "deafen", label: call.deafened ? "Undeafen" : "Deafen", icon: call.deafened ? <Headphones size={15} /> : <HeadphoneOff size={15} />, onSelect: actions.toggleDeafen },
    { kind: "item", id: "leave-call", label: "Leave call", icon: <PhoneOff size={15} />, onSelect: actions.leaveCall },
  ];
}

/** Keeping up with messages. Muting is about their notifications, so a channel with only a call has neither. */
function messageEntries({ unread, muted, actions }: ChannelMenuContext): MenuEntry[] {
  return [
    { kind: "item", id: "mark-read", label: "Mark as read", icon: <CheckCheck size={15} />, onSelect: actions.markRead, disabled: unread === 0 },
    { kind: "item", id: "mute", label: muted ? "Unmute channel" : "Mute channel", icon: muted ? <Bell size={15} /> : <BellOff size={15} />, onSelect: actions.toggleMute },
  ];
}

/**
 * What can be done with a channel, by its type: a call to join where there is one, reading and muting where there are
 * messages, both for a channel that has both. A voice channel has no page, so it has no link to copy either.
 */
export function channelMenuEntries(channel: Channel, ctx: ChannelMenuContext): MenuEntry[] {
  const { actions } = ctx;
  const item = (when: boolean, entry: Omit<Extract<MenuEntry, { kind: "item" }>, "kind">): MenuEntry[] => (when ? [{ kind: "item", ...entry }] : []);

  return joinGroups([
    hasVoice(channel) ? callEntries(ctx) : [],
    hasText(channel) ? messageEntries(ctx) : [],
    [
      ...item(hasText(channel) && ctx.canCopyLink, { id: "copy-link", label: "Copy channel link", icon: <Link2 size={15} />, onSelect: actions.copyLink }),
      ...item(true, { id: "copy-id", label: "Copy channel ID", icon: <Fingerprint size={15} />, onSelect: actions.copyId }),
    ],
    [
      ...item(channel.is_private && ctx.canEdit && ctx.canManagePeople, { id: "add-people", label: "Add people", icon: <UserPlus size={15} />, onSelect: actions.addPeople }),
      ...item(ctx.canEdit, { id: "settings", label: "Channel settings", icon: <Settings2 size={15} />, onSelect: actions.settings }),
      ...item(ctx.canCreate, { id: "duplicate", label: "Duplicate channel", icon: <CopyPlus size={15} />, onSelect: actions.duplicate }),
      ...item(ctx.canCreate, { id: "create", label: "Create channel", icon: <Plus size={15} />, onSelect: actions.create }),
    ],
    item(ctx.canDelete, { id: "delete", label: "Delete channel", icon: <Trash2 size={15} />, onSelect: actions.remove, danger: true }),
  ]);
}
