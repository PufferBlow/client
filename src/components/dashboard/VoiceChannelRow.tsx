import { useEffect, useState, type MouseEvent } from "react";
import { ChevronDown, ChevronRight, HeadphoneOff, Loader2, Lock, MicOff, Phone, SignalHigh, Users, Volume2 } from "lucide-react";
import { useChannelCall, type ChannelCall } from "../../features/voice/useChannelCall";
import { useElapsed } from "../../features/voice/useElapsed";
import type { VoiceParticipant } from "../../features/voice/types";
import type { Channel } from "../../features/channels/types";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { personName } from "../../lib/personName";
import { Avatar } from "./Avatar";
import { Button } from "@pufferblow/spines";

interface VoiceChannelRowProps {
  channel: Channel;
  onMenu: (channelId: string, point: { x: number; y: number }) => void;
  /** The "more" button, passed in so the row stays in step with the text channel rows. */
  moreButton: React.ReactNode;
}

export function ChannelRoster({ participants }: { participants: VoiceParticipant[] }) {
  // A call only says who is in it; how they look, and what someone from another server is called, is in the member list.
  const { data: users } = useUsers();
  const home = useMyProfile().data?.origin_server;
  if (participants.length === 0) return null;
  const people = participants.map((p) => {
    const user = users?.find((u) => u.user_id === p.userId);
    return { ...p, avatarUrl: user?.avatar_url ?? null, username: personName({ username: user?.username ?? p.username, host: user?.origin_server }, home) };
  });
  return (
    <ul aria-label="In this call" className="m-0 mb-1 ml-[22px] mt-0.5 list-none space-y-px p-0">
      {people.map((p) => (
        <li key={p.userId} className="flex h-7 items-center gap-2 rounded-md pl-2 pr-1.5 text-sm text-text-body">
          {/* Speaking is the only ring here; muted and deafened are the marks at the end of the line. */}
          <span className="rounded-full" data-speaking={p.isSpeaking || undefined}>
            <Avatar name={p.username || "?"} src={p.avatarUrl} seed={p.userId} size={22} speaking={p.isSpeaking} ringColor="var(--color-surface)" />
          </span>
          <span className="min-w-0 flex-1 truncate">{p.username || "Unknown"}</span>
          {p.isMuted && <MicOff size={12} aria-label="Muted" className="shrink-0 text-text-muted" />}
          {p.isDeafened && <HeadphoneOff size={12} aria-label="Deafened" className="shrink-0 text-text-muted" />}
        </li>
      ))}
    </ul>
  );
}

const inCallText = (count: number) => (count > 0 ? `, ${count} ${count === 1 ? "person" : "people"} in the call` : "");

/** The way into a channel's call, at the end of its row; once in, the mark that you are. */
export function JoinOrConnected({ channel, call }: { channel: Channel; call: ChannelCall }) {
  if (call.connected) {
    return (
      <span title="You are in this call" className="absolute right-8 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center text-success">
        <SignalHigh size={15} aria-hidden="true" />
        <span className="sr-only">Connected</span>
      </span>
    );
  }
  return (
    <Button variant="plain"
      type="button"
      disabled={call.connecting || call.full}
      aria-label={`Join voice channel ${channel.channel_name}${inCallText(call.participants.length)}${call.full ? ", full" : ""}`}
      title={call.full ? "This call is full" : "Join"}
      onClick={call.join}
      className="absolute right-8 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md bg-surface-secondary text-text-body hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
    >
      <Phone size={14} aria-hidden="true" />
    </Button>
  );
}

/**
 * A voice channel. Clicking the row only shows or hides who is in the call; the Join button is the way in, and
 * leaving is done from the call card. While exactly one person is in, a timer shows how long the channel has been busy.
 */
export function VoiceChannelRow({ channel, onMenu, moreButton }: VoiceChannelRowProps) {
  const id = channel.channel_id;
  const call = useChannelCall(channel);
  const { connected, connecting, participants, startedAt, refetch, limit } = call;
  const [open, setOpen] = useState(true);

  const count = participants.length;
  // Someone joining or leaving can start or end the call, so ask the server for its start time again rather than wait for the next poll.
  useEffect(() => {
    void refetch();
  }, [count, refetch]);
  const elapsed = useElapsed(count === 1 ? startedAt : null);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div
      className="group relative"
      onContextMenu={(e: MouseEvent) => {
        e.preventDefault();
        onMenu(id, { x: e.clientX, y: e.clientY });
      }}
    >
      {/* Its own box, so the buttons on the right centre on this line however long the roster below grows. */}
      <div className="relative">
        <Button variant="plain"
          type="button"
          aria-expanded={count > 0 ? open : undefined}
          aria-label={`${channel.channel_name}${connected ? ", connected" : ""}${inCallText(count)}`}
          onClick={() => setOpen((v) => !v)}
          className={`flex h-[34px] w-full items-center gap-2 rounded-sm pl-2.5 text-left text-sm transition-colors duration-(--motion-fast) hover:bg-surface-secondary ${
            count > 0 ? "pr-[7.5rem]" : "pr-[4.5rem]"
          } ${connected ? "font-semibold text-success" : "text-text-tertiary"}`}
        >
          {connecting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
          <span className="truncate">{channel.channel_name}</span>
          {channel.is_private && <Lock size={12} aria-label="Private" className="shrink-0 text-text-muted" />}
          {elapsed && (
            <time title="How long this channel has been in a call" className={`shrink-0 text-xs font-medium tabular-nums ${connected ? "text-success" : "text-text-muted"}`}>
              {elapsed}
            </time>
          )}
          {count > 0 && <Chevron size={12} className="shrink-0 text-text-muted" aria-hidden="true" />}
        </Button>
        {count > 0 && (
          <span
            aria-hidden="true"
            title={limit > 0 ? `${count} of ${limit} in the call` : `${count} in the call`}
            className="pointer-events-none absolute right-[3.75rem] top-1/2 flex -translate-y-1/2 items-center gap-1 rounded-full bg-surface-secondary px-1.5 py-px text-xs font-medium tabular-nums text-text-muted"
          >
            <Users size={11} />
            {limit > 0 ? `${count}/${limit}` : count}
          </span>
        )}
        <JoinOrConnected channel={channel} call={call} />
        {moreButton}
      </div>
      {open && <ChannelRoster participants={participants} />}
    </div>
  );
}
