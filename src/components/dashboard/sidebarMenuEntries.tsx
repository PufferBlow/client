import { Bell, BellOff, CheckCheck, Eye, EyeOff, Globe, Info, LogOut, Palette, Plus, SlidersHorizontal, UserPlus } from "lucide-react";
import type { MenuEntry } from "../ui/ContextMenu";

/** Joins groups of actions with separators, skipping empty groups so no divider is ever doubled or dangling. */
export function joinGroups(groups: MenuEntry[][]): MenuEntry[] {
  const entries: MenuEntry[] = [];
  for (const group of groups.filter((g) => g.length > 0)) {
    if (entries.length > 0) entries.push({ kind: "separator", id: `sep-${entries.length}` });
    entries.push(...group);
  }
  return entries;
}

export interface ServerMenuContext {
  totalUnread: number;
  allMuted: boolean;
  /** Whether any channel is muted, and whether those are left out of the list. */
  anyMuted: boolean;
  hidingMuted: boolean;
  canCreate: boolean;
  canInvite: boolean;
  /** Has at least one screen of the control panel to go to. */
  canOpenPanel: boolean;
  isOwner: boolean;
  actions: {
    about: () => void;
    invite: () => void;
    markAllRead: () => void;
    toggleMute: () => void;
    toggleHideMuted: () => void;
    copyAddress: () => void;
    create: () => void;
    changeLook: () => void;
    openControlPanel: () => void;
    /** Only for a server joined with an account from elsewhere: give the membership up. */
    leave?: () => void;
  };
}

/** Actions for the server (instance) tile and header. */
export function serverMenuEntries(ctx: ServerMenuContext): MenuEntry[] {
  const { actions } = ctx;
  return joinGroups([
    [
      { kind: "item", id: "about", label: "About this server", icon: <Info size={15} />, onSelect: actions.about },
      ...(ctx.canInvite ? [{ kind: "item", id: "invite", label: "Invite people", icon: <UserPlus size={15} />, onSelect: actions.invite } as MenuEntry] : []),
      { kind: "item", id: "copy-address", label: "Copy server address", icon: <Globe size={15} />, onSelect: actions.copyAddress },
    ],
    [
      { kind: "item", id: "mark-all-read", label: "Mark all as read", icon: <CheckCheck size={15} />, onSelect: actions.markAllRead, disabled: ctx.totalUnread === 0 },
      {
        kind: "item",
        id: "mute",
        label: ctx.allMuted ? "Unmute server" : "Mute server",
        icon: ctx.allMuted ? <Bell size={15} /> : <BellOff size={15} />,
        onSelect: actions.toggleMute,
      },
      ...(ctx.anyMuted || ctx.hidingMuted
        ? [
            {
              kind: "item",
              id: "hide-muted",
              label: ctx.hidingMuted ? "Show muted channels" : "Hide muted channels",
              icon: ctx.hidingMuted ? <Eye size={15} /> : <EyeOff size={15} />,
              onSelect: actions.toggleHideMuted,
            } as MenuEntry,
          ]
        : []),
    ],
    [
      ...(ctx.canCreate ? [{ kind: "item", id: "create", label: "Create channel", icon: <Plus size={15} />, onSelect: actions.create } as MenuEntry] : []),
      ...(ctx.isOwner ? [{ kind: "item", id: "change-look", label: "Change the look", icon: <Palette size={15} />, onSelect: actions.changeLook } as MenuEntry] : []),
      ...(ctx.canOpenPanel
        ? [{ kind: "item", id: "control-panel", label: "Server control panel", icon: <SlidersHorizontal size={15} />, onSelect: actions.openControlPanel } as MenuEntry]
        : []),
    ],
    actions.leave ? [{ kind: "item", id: "leave-server", label: "Leave server", icon: <LogOut size={15} />, onSelect: actions.leave, danger: true }] : [],
  ]);
}
