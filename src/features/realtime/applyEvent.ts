import type { QueryClient } from "@tanstack/react-query";
import { addPrivateAnswer } from "../bots/hooks";
import { callSignals } from "../calls/signals";
import { categoryKeys } from "../channels/categories";
import { channelKeys } from "../channels/hooks";
import { pinKeys } from "../channels/pins";
import type { Conversation } from "../dms/api";
import { dmSettingsKeys } from "../dms/disappearing";
import { isSealed, openKnown } from "../dms/crypto/session";
import { dmKeys, isConversationId } from "../dms/keys";
import { unlockCached } from "../dms/read";
import { markDmRead, noteIncomingDm } from "../dms/unread";
import type { AppNotification } from "../notifications/api";
import { notificationKeys } from "../notifications/hooks";
import type { UnreadCounts } from "../channels/types";
import { friendKeys } from "../friends/hooks";
import type { Friend } from "../friends/types";
import { messageKeys, patchMessage, removeMessage, setReactions, settlePending, upsertMessage, type MessageCache } from "../messages/cache";
import { localIdFor } from "../messages/pending";
import { clearTyping, noteTyping } from "../typing/store";
import { userKeys } from "../users/hooks";
import type { VoiceRoom } from "../voice/api";
import { voiceKeys } from "../voice/hooks";
import type { UserProfile } from "../users/types";
import { playSound } from "../sounds/sounds";
import type { RealtimeEvent } from "./events";

export interface EventContext {
  /** Channel currently on screen; messages arriving there are not counted as unread. */
  activeChannelId: string | undefined;
  /** The DM conversation on screen, if any. */
  activeConversationId?: string | undefined;
}

/** Fold one realtime event into the query cache. Only already-cached data is touched. */
export function applyEvent(queryClient: QueryClient, event: RealtimeEvent, context: EventContext): void {
  const updateMessages = (channelId: string, update: (cache: MessageCache | undefined) => MessageCache | undefined) =>
    queryClient.setQueryData<MessageCache>(messageKeys.channel(channelId), update);

  switch (event.kind) {
    case "message": {
      const message = openKnown(event.message);
      // Our own message can be announced before the request that sent it is answered: it takes the pending row's place.
      const pending = event.dm && message.nonce ? localIdFor(message.nonce) : null;
      updateMessages(message.channelId, (cache) => (pending ? settlePending(cache, pending, message) : upsertMessage(cache, message)));
      if (isSealed(message)) void unlockCached(queryClient, message.channelId, message.id);
      clearTyping(message.channelId, message.authorId); // they finished

      const myId = queryClient.getQueryData<UserProfile>(userKeys.profile)?.user_id;

      if (event.dm) {
        // The conversation list shows the latest message and orders by it.
        void queryClient.invalidateQueries({ queryKey: dmKeys.conversations });
        // Every message in a DM is worth a notification, reply or not, unless you are reading it.
        if (myId && message.authorId !== myId) {
          if (message.channelId === context.activeConversationId) markDmRead(myId, message.channelId);
          else noteIncomingDm(myId, message.channelId);
        }
        return;
      }

      if (message.channelId !== context.activeChannelId && message.authorId !== myId) {
        queryClient.setQueryData<UnreadCounts>(channelKeys.unread, (counts) => ({
          ...counts,
          [message.channelId]: (counts?.[message.channelId] ?? 0) + 1,
        }));
      }
      return;
    }

    case "call":
      callSignals.emit(event.signal);
      return;

    case "message_edited": {
      const { text, editCount, editedAt, encryption } = event;
      // The old text stays until the new one is unlocked. An edit that isn't encrypted makes the message one that isn't.
      const change = encryption ? { encryption } : { text, ...(isConversationId(event.channelId) ? { encryption: undefined } : {}) };
      updateMessages(event.channelId, (cache) => patchMessage(cache, event.messageId, { ...change, editCount, editedAt }));
      if (encryption) void unlockCached(queryClient, event.channelId, event.messageId);
      return;
    }

    case "message_deleted":
      updateMessages(event.channelId, (cache) => removeMessage(cache, event.messageId));
      if (event.dm) void queryClient.invalidateQueries({ queryKey: dmKeys.conversations });
      return;

    case "reactions":
      updateMessages(event.channelId, (cache) => setReactions(cache, event.messageId, event.reactions));
      return;

    case "presence":
      queryClient.setQueryData<UserProfile[]>(userKeys.list, (users) =>
        users?.map((u) => (u.user_id === event.userId ? { ...u, status: event.status } : u)),
      );
      queryClient.setQueryData<UserProfile>(userKeys.profile, (me) =>
        me && me.user_id === event.userId ? { ...me, status: event.status } : me,
      );
      queryClient.setQueryData<Friend[]>(friendKeys.list, (friends) =>
        friends?.map((f) => (f.userId === event.userId ? { ...f, status: event.status } : f)),
      );
      queryClient.setQueryData<Conversation[]>(dmKeys.conversations, (conversations) =>
        conversations?.map((c) => (c.peerUserId === event.userId ? { ...c, peerStatus: event.status } : c)),
      );
      return;

    case "channel":
      if (event.change === "deleted" || event.change === "revoked") queryClient.removeQueries({ queryKey: messageKeys.channel(event.channelId) });
      void queryClient.invalidateQueries({ queryKey: channelKeys.list });
      void queryClient.invalidateQueries({ queryKey: categoryKeys.list });
      return;

    case "voice_roster":
      void queryClient.invalidateQueries({ queryKey: voiceKeys.participants(event.channelId) });
      return;

    case "voice_state": {
      const { userId, isMuted, isDeafened, isSpeaking } = event;
      queryClient.setQueryData<VoiceRoom>(voiceKeys.participants(event.channelId), (room) =>
        room && { ...room, participants: room.participants.map((p) => (p.userId === userId ? { ...p, isMuted, isDeafened, isSpeaking } : p)) },
      );
      return;
    }

    case "pins":
      void queryClient.invalidateQueries({ queryKey: pinKeys.channel(event.channelId) });
      return;

    case "notification": {
      void queryClient.invalidateQueries({ queryKey: channelKeys.unread });
      // A ping sounds only for a notification that turns up while the app is running: one the list did not have a
      // moment ago. The first load of the list (nothing to compare with) and anything already read stay silent.
      const known = queryClient.getQueryData<AppNotification[]>(notificationKeys.list);
      void queryClient.invalidateQueries({ queryKey: notificationKeys.list }).then(() => {
        const now = queryClient.getQueryData<AppNotification[]>(notificationKeys.list);
        if (known && now?.some((n) => !n.read && !known.some((k) => k.id === n.id))) playSound("ping");
      });
      return;
    }

    case "privileges":
      void queryClient.invalidateQueries({ queryKey: userKeys.profile });
      void queryClient.invalidateQueries({ queryKey: userKeys.list });
      return;

    case "join_requests":
      // Someone asked to join, or a request was decided: the waiting list and its count are stale.
      void queryClient.invalidateQueries({ queryKey: ["admin", "join-requests"] });
      return;

    case "friends":
      void queryClient.invalidateQueries({ queryKey: friendKeys.all });
      if (event.change === "requested" && event.by !== queryClient.getQueryData<UserProfile>(userKeys.profile)?.user_id) playSound("ping");
      return;

    case "dm_settings":
      void queryClient.invalidateQueries({ queryKey: dmSettingsKeys.conversation(event.conversationId) });
      return;

    case "private_answer":
      addPrivateAnswer(queryClient, event.answer);
      return;

    case "typing":
      // Your own other tabs and devices announce you too; you don't need to see that.
      if (event.userId === queryClient.getQueryData<UserProfile>(userKeys.profile)?.user_id) return;
      noteTyping(event.scope, event.userId, event.expiresInMs);
      return;
  }
}
