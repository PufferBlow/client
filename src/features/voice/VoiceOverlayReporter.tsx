import { useEffect, useMemo, useRef } from "react";
import type { OverlayCall } from "../../../electron/overlay";
import { personName } from "../../lib/personName";
import { resolveAssetUrl } from "../../services/authed";
import { useChannels } from "../channels/hooks";
import { useMyProfile, useUsers } from "../users/hooks";
import { useVoice } from "./voiceContext";

/**
 * Tells the desktop app about the call, for the overlay it shows over a game, and does what is asked there or with a
 * shortcut. Its own component, so someone starting to talk doesn't redraw the shell. Nothing in a browser.
 */
export function VoiceOverlayReporter() {
  const bridge = window.electron?.voice;
  const voice = useVoice();
  const { data: channels } = useChannels();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();

  const { status, channelId, participants, isMuted, isDeafened } = voice;
  const call = useMemo<OverlayCall | null>(() => {
    if (status === "idle" || channelId === null) return null;
    return {
      channel: channels?.find((c) => c.channel_id === channelId)?.channel_name ?? "voice channel",
      status,
      muted: isMuted,
      deafened: isDeafened,
      people: participants.map((p) => {
        const user = users?.find((u) => u.user_id === p.userId);
        return {
          id: p.userId,
          name: personName({ username: user?.username ?? p.username, host: user?.origin_server }, me?.origin_server) || "Unknown",
          picture: resolveAssetUrl(user?.avatar_url) ?? null,
          speaking: p.isSpeaking,
          muted: p.isMuted,
          deafened: p.isDeafened,
          self: p.userId === me?.user_id,
        };
      }),
    };
  }, [status, channelId, participants, isMuted, isDeafened, channels, users, me]);

  useEffect(() => bridge?.report(call), [bridge, call]);
  useEffect(() => () => bridge?.report(null), [bridge]);

  const latest = useRef(voice);
  latest.current = voice;
  useEffect(
    () =>
      bridge?.onCommand((command) => {
        const { toggleMute, toggleDeafen, leave, join, channelId: current } = latest.current;
        if (command === "mute") toggleMute();
        else if (command === "deafen") toggleDeafen();
        else if (command === "leave") void leave();
        else if (current !== null) void join(current);
      }),
    [bridge],
  );
  return null;
}
