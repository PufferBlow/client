import { Hash, Lock, MessagesSquare, Volume2 } from "lucide-react";
import type { ChannelType } from "../../features/channels/types";

/** The mark of a channel's type: `#` for text, a speaker for voice, two bubbles for both. A private text channel is a lock. */
export function ChannelIcon({ type, isPrivate = false, size = 16, className }: { type: ChannelType; isPrivate?: boolean; size?: number | string; className?: string }) {
  const Icon = type === "voice" ? Volume2 : type === "mixed" ? MessagesSquare : isPrivate ? Lock : Hash;
  return <Icon size={size} className={className} aria-hidden="true" />;
}
