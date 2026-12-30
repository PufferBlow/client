import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { forwardMessage, sendDirectMessage, type Conversation, type ForwardTarget } from "../dms/api";
import { dmKeys } from "../dms/keys";
import { conversationFor, rememberOutgoing } from "../dms/outgoing";
import { userKeys } from "../users/hooks";
import type { UserProfile } from "../users/types";
import { sendMessage } from "./api";
import { messageKeys, upsertMessage, type MessageCache } from "./cache";

/** How far one destination got, so trying again never sends what already arrived. */
export interface ForwardProgress {
  forwarded: boolean;
  /** The note's idempotency key: a retry reuses it. */
  nonce: string;
}

/**
 * Forwards a message to one destination and then, when there is one, posts the note after it as a message of its
 * own. `progress` is updated as each part arrives; call again with the same one to do only what is missing.
 */
export function useForward() {
  const queryClient = useQueryClient();

  return useCallback(
    async (messageId: string, target: ForwardTarget, note: string, progress: ForwardProgress): Promise<void> => {
      const dm = "peer" in target;
      try {
        if (!progress.forwarded) {
          const { conversationId } = await forwardMessage(messageId, target);
          progress.forwarded = true;
          const me = queryClient.getQueryData<UserProfile>(userKeys.profile);
          const listed = queryClient.getQueryData<Conversation[]>(dmKeys.conversations)?.some((c) => c.id === conversationId);
          // A first message to someone new isn't listed by the server until they answer.
          if (dm && me && conversationId && !listed) {
            rememberOutgoing(me.user_id, conversationFor({ id: conversationId, peer: target.peer, myHost: me.origin_server ?? "", preview: note || "Forwarded message" }));
          }
          if (dm && conversationId) void queryClient.invalidateQueries({ queryKey: messageKeys.channel(conversationId) });
        }
        if (!note) return;
        if (dm) {
          const { conversationId } = await sendDirectMessage({ peer: target.peer, text: note, attachments: [] });
          void queryClient.invalidateQueries({ queryKey: messageKeys.channel(conversationId) });
        } else {
          const sent = await sendMessage(target.channelId, { text: note, nonce: progress.nonce });
          queryClient.setQueryData<MessageCache>(messageKeys.channel(target.channelId), (cache) => upsertMessage(cache, sent));
        }
      } finally {
        if (dm) void queryClient.invalidateQueries({ queryKey: dmKeys.conversations });
      }
    },
    [queryClient],
  );
}
