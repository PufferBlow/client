import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMatch } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { createLogger } from "../../lib/logger";
import { getAuthToken, renewSession } from "../../services/auth";
import { getStoredInstance, getWebSocketUrl } from "../../services/instance";
import { botKeys } from "../bots/hooks";
import { channelKeys, useChannels } from "../channels/hooks";
import { categoryKeys } from "../channels/categories";
import { catchUpConversations } from "../dms/catchUp";
import { dmKeys, isConversationId } from "../dms/keys";
import { friendKeys } from "../friends/hooks";
import { messageKeys, overlapsCache, reconcileWindow, type MessageCache } from "../messages/cache";
import { isShutOut, useInstanceStatus } from "../instance/status";
import { notificationKeys } from "../notifications/hooks";
import { userKeys } from "../users/hooks";
import { voiceKeys } from "../voice/hooks";
import { applyEvent } from "./applyEvent";
import type { ConnectionStatus } from "./client";
import { ConnectionStatusContext } from "./connection";
import { MessageCommandsContext } from "./commandsContext";
import { DEFAULT_RESYNC_LIMIT } from "./messageCommands";
import { RealtimeSession } from "./session";

const log = createLogger("realtime");

function buildSocketUrl(): string | null {
  const instance = getStoredInstance();
  const token = getAuthToken();
  if (!instance || !token) return null;
  return `${getWebSocketUrl(instance)}/ws?protocol=1&auth_token=${encodeURIComponent(token)}`;
}

/**
 * Owns the instance websocket while the dashboard is mounted. Events fold into the query cache;
 * the message hooks send their commands through the same connection.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const { data: channels } = useChannels();

  // The handler reads the active channel through a ref so the socket isn't rebuilt on navigation.
  const activeChannelId = useMatch("/dashboard/channels/:channelId")?.params.channelId;
  const activeChannelRef = useRef(activeChannelId);
  activeChannelRef.current = activeChannelId;
  const activeConversationId = useMatch("/dashboard/dms/:conversationId")?.params.conversationId;
  const activeConversationRef = useRef(activeConversationId);
  activeConversationRef.current = activeConversationId;

  const session = useMemo(
    () =>
      new RealtimeSession({
        buildUrl: buildSocketUrl,
        refreshCredentials: async () => {
          // A refused renewal says that something is wrong, not what. Any ordinary request does (banned, removed,
          // signed out), and puts the right screen up.
          if ((await renewSession()) === "rejected") void queryClient.invalidateQueries({ queryKey: userKeys.profile });
        },
        onStatus: setStatus,
        onEvent: (event) => applyEvent(queryClient, event, { activeChannelId: activeChannelRef.current, activeConversationId: activeConversationRef.current }),
        // Not searches or the inbox's previews (longer keys), nor conversations, which the server's resync does not cover.
        openChannelIds: () =>
          queryClient
            .getQueryCache()
            .findAll({ queryKey: ["messages"] })
            .filter((query) => query.queryKey.length === 2)
            .map((query) => String(query.queryKey[1]))
            .filter((id) => !isConversationId(id)),
        onResync: (channelId, messages) => {
          const key = messageKeys.channel(channelId);
          const cache = queryClient.getQueryData<MessageCache>(key);
          if (!cache) return;
          // A full window with no message in common means more was missed than one resync can cover.
          if (messages.length >= DEFAULT_RESYNC_LIMIT && !overlapsCache(cache, messages)) {
            void queryClient.invalidateQueries({ queryKey: key });
            return;
          }
          queryClient.setQueryData<MessageCache>(key, reconcileWindow(cache, messages));
        },
        // Messages are resynced per channel; everything else is simply refetched.
        onReconnect: () => {
          void queryClient.invalidateQueries({ queryKey: channelKeys.unread });
          void queryClient.invalidateQueries({ queryKey: channelKeys.list });
          void queryClient.invalidateQueries({ queryKey: userKeys.list });
          void queryClient.invalidateQueries({ queryKey: friendKeys.all });
          void queryClient.invalidateQueries({ queryKey: botKeys.allAnswers });
          void queryClient.invalidateQueries({ queryKey: userKeys.profile });
          void queryClient.invalidateQueries({ queryKey: categoryKeys.list });
          void queryClient.invalidateQueries({ queryKey: notificationKeys.list });
          void queryClient.invalidateQueries({ queryKey: voiceKeys.all });
          void queryClient.invalidateQueries({ queryKey: dmKeys.conversations });
          catchUpConversations(queryClient).catch((error) => log.warn("couldn't catch up with conversations", error));
        },
      }),
    [queryClient],
  );

  // The socket gives up when the session is refused, so it starts afresh once the person has signed in again.
  const signedOut = isShutOut(useInstanceStatus());
  useEffect(() => {
    if (signedOut) return;
    session.start();
    return () => session.stop();
  }, [session, signedOut]);

  // Channels created after the socket opened have to be subscribed to explicitly.
  useEffect(() => {
    if (status === "connected" && channels) session.syncChannels(channels.map((c) => c.channel_id));
  }, [session, status, channels]);

  return (
    <ConnectionStatusContext.Provider value={status}>
      <MessageCommandsContext.Provider value={session.commands}>{children}</MessageCommandsContext.Provider>
    </ConnectionStatusContext.Provider>
  );
}
