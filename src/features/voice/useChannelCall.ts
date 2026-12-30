import { type Channel } from "../channels/types";
import { useVoiceRoom } from "./hooks";
import { useVoice } from "./voiceContext";

/** The call in a channel as it is now, and where this person stands in it. */
export function useChannelCall(channel: Channel, enabled = true) {
  const voice = useVoice();
  const here = voice.channelId === channel.channel_id;
  const connected = here && voice.status === "connected";
  // The call you are in reports its own roster; every other channel is read from the API. Both use the server's start time.
  const { data: room, refetch } = useVoiceRoom(channel.channel_id, enabled);
  const participants = connected ? voice.participants : (room?.participants ?? []);
  const limit = channel.user_limit ?? 0;
  return {
    connected,
    connecting: here && voice.status === "connecting",
    participants,
    startedAt: room?.startedAt ?? null,
    refetch,
    limit,
    /** No place left for someone who is not in it. */
    full: limit > 0 && !connected && participants.length >= limit,
    join: () => voice.requestJoin(channel.channel_id),
  };
}

export type ChannelCall = ReturnType<typeof useChannelCall>;
