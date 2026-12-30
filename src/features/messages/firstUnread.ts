import { useMemo, useState } from "react";
import type { Message } from "./types";

/**
 * The oldest of the `count` newest messages from other people, looking back from `newestId`. Undefined
 * while it is further back than what is loaded.
 */
export function firstUnreadOf(messages: readonly Message[], count: number, newestId: string, myUserId: string | undefined): string | undefined {
  if (count <= 0) return undefined;
  let left = count;
  for (let i = messages.findIndex((m) => m.id === newestId); i >= 0; i--) {
    const message = messages[i]!;
    if (message.authorId === myUserId) continue;
    left -= 1;
    if (left === 0) return message.id;
  }
  return undefined;
}

/** The first message from someone else sent after `time`. */
export function firstMessageAfter(messages: readonly Message[], time: string, myUserId: string | undefined): string | undefined {
  const after = Date.parse(time);
  return messages.find((m) => m.authorId !== myUserId && Date.parse(m.sentAt) > after)?.id;
}

/**
 * Where the reader left off in a channel: the first message they had not read when they opened it. Taken
 * once, so it stays put while they read and as more arrives. `unread` is undefined until the count is known;
 * `known` says it has been taken.
 * Mount it per channel (the chat panel is keyed by channel).
 */
export function useFirstUnread(messages: readonly Message[], unread: number | undefined, myUserId: string | undefined): { known: boolean; id: string | undefined } {
  const [opened, setOpened] = useState<{ count: number; newestId: string }>();
  const newestId = messages.findLast((m) => m.status === undefined)?.id;
  if (!opened && unread !== undefined && newestId !== undefined) setOpened({ count: unread, newestId });
  const id = useMemo(() => (opened && myUserId !== undefined ? firstUnreadOf(messages, opened.count, opened.newestId, myUserId) : undefined), [messages, opened, myUserId]);
  return { known: opened !== undefined, id };
}
