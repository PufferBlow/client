import { useState } from "react";
import { Copy, Fingerprint, Maximize2, MessageCircle, MoreHorizontal, Pencil } from "lucide-react";
import { Button, type Look } from "@pufferblow/spines";
import { copyToClipboard } from "../../lib/clipboard";
import { ContextMenu, type MenuEntry } from "../ui/ContextMenu";
import type { CardProfile } from "./profileData";

export interface ProfileActionHandlers {
  onMessage?: () => void;
  onEdit?: () => void;
  /** Opens the full profile; left out where it is already open. */
  onExpand?: () => void;
}

/** The one thing to do with this person (message them, or edit yourself), and the rest behind "More". */
export function ProfileActions({ profile, look, onMessage, onEdit, onExpand }: ProfileActionHandlers & { profile: CardProfile; look: Look }) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const main = onMessage ? { label: "Message", Icon: MessageCircle, run: onMessage } : onEdit ? { label: "Edit profile", Icon: Pencil, run: onEdit } : null;
  if (!main) return null;

  const handle = `${profile.username}@${profile.origin_server}`;
  const entries: MenuEntry[] = [
    ...(onExpand ? [{ kind: "item" as const, id: "expand", label: "Full profile", icon: <Maximize2 size={15} />, onSelect: onExpand }] : []),
    { kind: "item", id: "copy-handle", label: "Copy handle", icon: <Copy size={15} />, onSelect: () => void copyToClipboard(handle) },
    ...(profile.user_id ? [{ kind: "item" as const, id: "copy-id", label: "Copy user ID", icon: <Fingerprint size={15} />, onSelect: () => void copyToClipboard(profile.user_id) }] : []),
  ];

  return (
    <div className="flex gap-2">
      <Button
        variant="plain"
        type="button"
        onClick={main.run}
        className="pb-label-button flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-sm border-0 px-4 text-sm text-on-primary transition-[filter] duration-(--motion-fast) hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        style={{ background: look.buttonColour }}
      >
        <main.Icon size={15} aria-hidden="true" />
        {main.label}
      </Button>
      <Button
        variant="plain"
        type="button"
        aria-label="More"
        aria-haspopup="menu"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setMenuAt({ x: rect.left, y: rect.bottom + 4 });
        }}
        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-sm border-0 bg-text/10 text-text-body transition-colors duration-(--motion-fast) hover:bg-text/20 hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </Button>
      {menuAt && <ContextMenu x={menuAt.x} y={menuAt.y} entries={entries} label={`Actions for ${profile.username}`} onClose={() => setMenuAt(null)} />}
    </div>
  );
}
