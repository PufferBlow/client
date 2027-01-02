import type { QueryClient } from "@tanstack/react-query";
import { createLogger } from "../../lib/logger";
import { messageKeys, overlapsCache, reconcileWindow, type MessageCache } from "../messages/cache";
import { userKeys } from "../users/hooks";
import type { UserProfile } from "../users/types";
import { listConversations, peerHandle } from "./api";
import { isConversationId } from "./keys";
import { readDirectMessages } from "./read";

const log = createLogger("dms");

/**
 * Bring every cached conversation up to date after the connection was down. The socket's own catch-up covers channels
 * only, so the newest page of each is loaded again. Messages still being sent are kept.
 */
export async function catchUpConversations(queryClient: QueryClient): Promise<void> {
  const open = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["messages"] })
    .filter((query) => query.queryKey.length === 2 && isConversationId(String(query.queryKey[1])) && query.state.data !== undefined)
    .map((query) => String(query.queryKey[1]));
  if (open.length === 0) return;
  const home = queryClient.getQueryData<UserProfile>(userKeys.profile)?.origin_server;
  const known = new Map((await listConversations()).map((c) => [c.id, c]));

  for (const id of open) {
    const conversation = known.get(id);
    if (!conversation) continue;
    const key = messageKeys.channel(id);
    try {
      const { page } = await readDirectMessages(queryClient, peerHandle({ username: conversation.peerUsername, host: conversation.peerHost }, home), 1);
      queryClient.setQueryData<MessageCache>(key, (cache) => {
        if (!cache) return cache;
        // Nothing in common and more behind it: more was missed than one page holds, so start over from this one.
        if (page.nextCursor !== null && !overlapsCache(cache, page.messages)) {
          const unsent = cache.pages.flatMap((p) => p.messages.filter((m) => m.status !== undefined));
          return { pages: [{ ...page, messages: [...page.messages, ...unsent] }], pageParams: ["1"] };
        }
        return reconcileWindow(cache, page.messages);
      });
    } catch (error) {
      log.warn("couldn't catch up with a conversation", error);
    }
  }
}
