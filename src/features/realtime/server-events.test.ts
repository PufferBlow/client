import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestLog, routeFetch, signIn } from "../../test/helpers";
import { catchUpConversations } from "../dms/catchUp";
import { flattenMessages, messageKeys, type MessageCache } from "../messages/cache";
import type { Message } from "../messages/types";
import { userKeys } from "../users/hooks";
import type { VoiceRoom } from "../voice/api";
import { voiceKeys } from "../voice/hooks";
import { applyEvent } from "./applyEvent";
import { toRealtimeEvent } from "./events";

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
  client.setQueryData(userKeys.profile, { user_id: "me", username: "ada", origin_server: "here.example" });
});

const receive = (name: string, data: Record<string, unknown>, channelId: string | null = null) => {
  const event = toRealtimeEvent({ type: "event", id: "e", name, channelId, seq: null, epoch: null, data });
  if (event) applyEvent(client, event, { activeChannelId: undefined });
};
const row = (id: string, sentAt: string, extra: Partial<Message> = {}): Message => ({
  id, channelId: "dm-1", authorId: "bob", authorName: "bob", authorAvatarUrl: null, text: id, sentAt, attachments: [], reactions: [], editCount: 0, editedAt: null, ...extra,
});
const cached = () => flattenMessages(client.getQueryData<MessageCache>(messageKeys.channel("dm-1")));
const cache = (...messages: Message[]) =>
  client.setQueryData<MessageCache>(messageKeys.channel("dm-1"), { pages: [{ messages, nextCursor: null }], pageParams: ["1"] });

describe("a direct message of our own, announced to all our devices", () => {
  const frame = { conversation_id: "dm-1", message_id: "m1", sender_user_id: "me", username: "ada", message: "hi", sent_at: "2026-12-31T10:00:00Z" };

  it("takes the place of the row this device is still sending", () => {
    cache(row("local_n1", "2026-12-31T10:00:00Z", { authorId: "me", status: "pending", nonce: "n1" }));
    receive("dm.message.created", { ...frame, nonce: "n1" });
    expect(cached().map((m) => m.id)).toEqual(["m1"]);
    expect(cached()[0]!.status).toBeUndefined();
  });

  it("is added on a device that did not send it", () => {
    cache();
    receive("dm.message.created", { ...frame, nonce: "n1" });
    expect(cached().map((m) => m.text)).toEqual(["hi"]);
  });
});

it("reads our own profile again when our privileges were changed", () => {
  const refetch = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  receive("user.privileges_changed", {});
  expect(refetch).toHaveBeenCalledWith({ queryKey: userKeys.profile });
});

describe("a call's announcements", () => {
  const key = voiceKeys.participants("c1");
  const person = { userId: "bob", username: "bob", isMuted: false, isDeafened: false, isSpeaking: false };

  it("ask for the list again when someone joins or leaves", () => {
    const refetch = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    receive("channel.voice_session_event", { channel_id: "c1", event_type: "participant_joined", user_id: "bob" }, "c1");
    expect(refetch).toHaveBeenCalledWith({ queryKey: key });
  });

  it("show a mute at once, without asking", () => {
    const refetch = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    client.setQueryData<VoiceRoom>(key, { participants: [person], startedAt: 1 });
    receive("channel.voice_session_event", { channel_id: "c1", event_type: "state_changed", user_id: "bob", payload: { is_muted: true } }, "c1");
    expect(client.getQueryData<VoiceRoom>(key)?.participants[0]).toMatchObject({ userId: "bob", isMuted: true });
    expect(refetch).not.toHaveBeenCalled();
  });
});

describe("catching up with conversations after the connection was down", () => {
  const wire = (id: string, minute: number) => ({ message_id: id, sender_user_id: "bob", username: "bob", message: id, sent_at: `2026-12-31T10:0${minute}:00Z` });

  it("adds what was missed, drops what was deleted and keeps what is still being sent", async () => {
    signIn();
    const fetch = routeFetch({
      "GET /api/v1/dms/conversations": { conversations: [{ conversation_id: "dm-1", peer_user_id: "bob", peer_username: "bob", peer_origin_server: "here.example" }] },
      "GET /api/v1/dms/messages": { conversation_id: "dm-1", messages: [wire("m1", 1), wire("m3", 3)] },
    });
    cache(row("m1", "2026-12-31T10:01:00Z"), row("m2", "2026-12-31T10:02:00Z"), row("local_x", "2026-12-31T10:04:00Z", { status: "pending" }));

    await catchUpConversations(client);

    expect(cached().map((m) => m.id).sort()).toEqual(["local_x", "m1", "m3"]);
    expect(requestLog(fetch)).toHaveLength(2);
  });

  it("asks for nothing when no conversation was open", async () => {
    const fetch = routeFetch({});
    client.setQueryData(messageKeys.channel("6f1c"), { pages: [], pageParams: [] });
    await catchUpConversations(client);
    expect(fetch).not.toHaveBeenCalled();
  });
});
