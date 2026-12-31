import { useQuery, type QueryClient } from "@tanstack/react-query";
import { CommandError } from "../realtime/commands";
import { useMessageCommands } from "../realtime/commandsContext";
import type { PrivateAnswer, SlashCommand } from "./slash";

export const botKeys = {
  commands: (channelId: string) => ["slash-commands", channelId] as const,
  allAnswers: ["private-answers"] as const,
  answers: (channelId: string) => ["private-answers", channelId] as const,
};

/** A server from before slash commands doesn't know the question: that is "none", not a failure. */
async function orNone<T>(asked: Promise<T[]>): Promise<T[]> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof CommandError && error.code === "UNKNOWN_COMMAND") return [];
    throw error;
  }
}

/** What can be used in a channel, as of the last `refetch`: asked each time a `/` is typed, since bots come and go. */
export function useChannelCommands(channelId: string) {
  const commands = useMessageCommands();
  return useQuery<SlashCommand[]>({
    queryKey: botKeys.commands(channelId),
    queryFn: () => orNone(commands!.listCommands(channelId)),
    enabled: false,
  });
}

/** The answers bots gave this person alone in a channel, oldest first. `connected`: they are read over the live connection. */
export function usePrivateAnswers(channelId: string, connected: boolean) {
  const commands = useMessageCommands();
  return useQuery<PrivateAnswer[]>({
    queryKey: botKeys.answers(channelId),
    queryFn: () => orNone(commands!.privateAnswers(channelId)),
    enabled: connected && commands !== null,
    staleTime: Infinity, // new ones are added as they arrive, and all are read again after a reconnect
  });
}

/** Adds an answer that just arrived. A channel not opened yet reads its own when it is. */
export function addPrivateAnswer(queryClient: QueryClient, answer: PrivateAnswer): void {
  queryClient.setQueryData<PrivateAnswer[]>(botKeys.answers(answer.channelId), (known) =>
    known && !known.some((a) => a.id === answer.id) ? [...known, answer] : known,
  );
}
