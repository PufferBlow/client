/**
 * Query keys for DMs. A conversation's messages live under the same key shape as a channel's
 * (`messageKeys.channel(conversationId)`), so the shared cache helpers and realtime handlers
 * work on both.
 */
export const dmKeys = {
  conversations: ["dms", "conversations"] as const,
  /** The devices of you and `peer` (as the API addresses them) that can read encrypted messages. */
  devices: (peer: string) => ["dms", "devices", peer] as const,
};

/** Whether an id under `["messages", id]` is a conversation: the server names those `dm-…`, and channels by uuid. */
export const isConversationId = (id: string): boolean => id.startsWith("dm-");
