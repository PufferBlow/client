import { useQuery } from "@tanstack/react-query";
import type { VoiceRoom } from "./api";
import { getVoiceRoom } from "./api";

export const voiceKeys = {
  all: ["voice"] as const,
  participants: (channelId: string) => ["voice", "participants", channelId] as const,
};

/** The server announces who joins, leaves and mutes; asking now and then only covers an announcement that was lost. */
export const VOICE_POLL_MS = 30_000;

/** Who is in a voice channel's call. A channel you have joined shows the live list from the call instead. */
export function useVoiceParticipants(channelId: string, enabled = true) {
  return useVoiceRoom(channelId, enabled, (room) => room.participants);
}

/** A channel's call: who is in it and when it began. Shares its cache with `useVoiceParticipants`. */
export function useVoiceRoom<T = VoiceRoom>(channelId: string, enabled = true, select?: (room: VoiceRoom) => T) {
  return useQuery({
    queryKey: voiceKeys.participants(channelId),
    queryFn: () => getVoiceRoom(channelId),
    enabled,
    refetchInterval: VOICE_POLL_MS,
    staleTime: VOICE_POLL_MS / 2,
    select: select as (room: VoiceRoom) => T,
  });
}
