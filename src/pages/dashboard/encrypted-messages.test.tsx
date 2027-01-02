import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { memoryKeyStore } from "../../features/calls/crypto/identity";
import { checkDevice, loadDevice, type Device, type DeviceKeys } from "../../features/dms/crypto/device";
import { openMessage, sealMessage, type SealedMessage } from "../../features/dms/crypto/envelope";
import { accountOf, forgetOpened } from "../../features/dms/crypto/session";
import { trust } from "../../features/dms/crypto/trust";
import { applyEvent } from "../../features/realtime/applyEvent";
import { toRealtimeEvent } from "../../features/realtime/events";
import { jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { DirectMessageView } from "./DirectMessageView";

const me = { user_id: "me", username: "r0d", about: null, status: "online", accent_color: null, avatar_url: null, origin_server: "home.example" };
const PLACEHOLDER = "This message is end-to-end encrypted.";

const wire = (d: Device, label?: string) => ({ key_id: d.identity.keyId, public_key: d.identity.publicKey, encryption_key: d.encryptionKey, encryption_signature: d.encryptionSignature, label });
const keysOf = async (d: Device): Promise<DeviceKeys> => (await checkDevice(wire(d)))!;
const newDevice = () => loadDevice("them", memoryKeyStore());

let mine: Device;
let theirs: Device;
let server: { mine: Device[]; theirs: Device[]; messages: unknown[]; sent: Record<string, unknown>[] };

const from = (author: "me" | "u2", id: string, sealed: SealedMessage | null, message = PLACEHOLDER) => ({
  message_id: id,
  conversation_id: "dm-1",
  sender_user_id: author,
  username: author === "me" ? "r0d" : "grace",
  message,
  sent_at: "2030-01-01T12:00:00Z",
  ...(sealed ? { encrypted: sealed } : {}),
});
const write = async (text: string, by = theirs, conversation = "dm-1", to = [mine, theirs]) =>
  sealMessage({ id: crypto.randomUUID(), sentAt: "", text, files: [] }, conversation, by, await Promise.all(to.map(keysOf)));

const open = (routes: Record<string, unknown> = {}) => {
  const fetchMock = routeFetch({
    "POST /api/v1/users/profile": { user_data: me },
    "GET /api/v1/users/list": { users: [me, { ...me, user_id: "u2", username: "grace" }] },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "S", max_message_length: 2000, encrypted_direct_messages: true } },
    "GET /api/v1/dms/conversations": {
      conversations: [{ conversation_id: "dm-1", peer_user_id: "u2", peer_username: "grace", peer_origin_server: "home.example", last_message_at: "2030-01-01T12:00:00Z", last_message_preview: PLACEHOLDER, last_message_sender_is_me: false }],
    },
    "GET /api/v1/dms/messages": () => jsonResponse({ conversation_id: "dm-1", messages: server.messages }),
    "GET /api/v1/dms/keys": () => jsonResponse({ conversation_id: "dm-1", mine: server.mine.map((d) => wire(d, "Linux")), theirs: server.theirs.map((d) => wire(d)) }),
    "POST /api/v1/dms/send": (_url: URL, init: RequestInit) => {
      server.sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return jsonResponse({ result: { conversation_id: "dm-1", message_id: `sent-${server.sent.length}` } });
    },
    "PATCH /api/v1/dms/messages/sent-1": (_url: URL, init: RequestInit) => {
      server.sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return jsonResponse({ message: PLACEHOLDER, edit_count: 1, last_edited_at: "2030-01-01T12:01:00Z" });
    },
    "GET /api/v1/dms/conversations/dm-1/pins": { pins: [], limit: 50 },
    "GET /api/v1/dms/conversations/dm-1/settings": { settings: { disappear_after_seconds: null } },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
    "GET /api/v1/friends": { friends: [] },
    "GET /api/v1/friends/requests": { incoming: [], outgoing: [] },
    "GET /api/v1/friends/blocks": { blocks: [] },
    "POST /api/v1/channels/list/": { channels: [] },
    ...routes,
  });
  return { fetchMock, ...renderWithProviders(<DirectMessageView />, { route: "/dashboard/dms/dm-1?peer=grace", path: "/dashboard/dms/:conversationId" }) };
};
const composer = () => screen.findByRole("textbox", { name: /message/i });

beforeEach(async () => {
  localStorage.clear();
  trust.reset();
  forgetOpened();
  signIn("tok");
  Element.prototype.scrollIntoView = () => undefined;
  mine = await loadDevice(accountOf("me"));
  theirs = await newDevice();
  server = { mine: [mine], theirs: [theirs], messages: [], sent: [] };
});

describe("an encrypted conversation", () => {
  it("shows what the other person wrote, and keeps what you write from the server", async () => {
    server.messages = [from("u2", "m1", await write("the reef at noon"))];
    const { user } = open();
    expect(await screen.findByText("the reef at noon")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "End-to-end encrypted" })).toBeInTheDocument();

    await user.type(await composer(), "see you there{Enter}");
    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(JSON.stringify(server.sent[0])).not.toContain("see you");
    const sealed = server.sent[0]!.encrypted as SealedMessage;
    expect((await openMessage(sealed, theirs))!.text).toBe("see you there");
    expect((await openMessage(sealed, mine))!.text).toBe("see you there");
    expect(screen.getByText("see you there")).toBeInTheDocument();
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/see you|the reef/);
  });

  it("says so when a message can't be read or trusted, and never shows one that isn't theirs", async () => {
    const eve = await newDevice();
    const replayed = await write("yes");
    server.messages = [
      from("u2", "m1", await write("for another device", theirs, "dm-1", [theirs])),
      from("u2", "m2", await write("written by the server", eve)),
      from("u2", "m3", await write("from another conversation", theirs, "dm-2")),
      from("me", "m4", await write("words put in your mouth")),
      from("u2", "m5", replayed),
      from("u2", "m6", replayed),
      from("u2", "m7", null, "sent in the open"),
    ];
    open();
    expect(await screen.findByText("sent in the open")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText(/couldn't be verified/)).toHaveLength(4));
    expect(screen.getByText(/Sent before you signed in on this device/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/written by the server|another conversation|in your mouth|for another device/);
    expect(screen.getAllByText("yes")).toHaveLength(1);
    expect(screen.getAllByText("Not encrypted")).toHaveLength(1);
  });

  it("encrypts an edit too, and takes no edit from the server that isn't", async () => {
    const { user, queryClient } = open();
    await user.type(await composer(), "frist{Enter}");
    await waitFor(() => expect(server.sent).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "Edit message" }));
    await user.clear(screen.getByRole("textbox", { name: "Edit message" }));
    await user.type(screen.getByRole("textbox", { name: "Edit message" }), "first{Enter}");
    expect(await screen.findByText("first", { ignore: "textarea" })).toBeInTheDocument();
    await waitFor(() => expect(server.sent).toHaveLength(2));
    expect(server.sent[1]).not.toHaveProperty("message");
    const edited = (await openMessage(server.sent[1]!.encrypted as SealedMessage, theirs))!;
    expect(edited.text).toBe("first");
    expect(edited.id).toBe((await openMessage(server.sent[0]!.encrypted as SealedMessage, theirs))!.id);

    const plain = toRealtimeEvent({ name: "dm.message.updated", data: { conversation_id: "dm-1", message_id: "sent-1", message: "forged", edit_count: 2 } } as never);
    applyEvent(queryClient, plain!, { activeChannelId: undefined });
    expect(await screen.findByText("forged")).toBeInTheDocument();
    expect(queryClient.getQueryData<{ pages: { messages: { encryption?: unknown }[] }[] }>(["messages", "dm-1"])!.pages[0]!.messages[0]!.encryption).toBeUndefined();
  });

  it("unlocks a message that arrives while it is open", async () => {
    server.messages = [from("u2", "m1", await write("first"))];
    const { queryClient } = open();
    await screen.findByText("first");
    const event = toRealtimeEvent({ name: "dm.message.created", data: from("u2", "m2", await write("just now")) } as never);
    applyEvent(queryClient, event!, { activeChannelId: undefined });
    expect(await screen.findByText("just now")).toBeInTheDocument();
  });

  it("holds messages back when a device is added after the numbers were compared", async () => {
    const { user, queryClient } = open();
    await user.click(await screen.findByRole("button", { name: "End-to-end encrypted" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "They match" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "They match" }));
    expect(await screen.findByRole("button", { name: "End-to-end encrypted and verified", hidden: true })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    server.theirs = [theirs, await newDevice()];
    await queryClient.invalidateQueries({ queryKey: ["dms", "devices"] });
    expect(await screen.findByText(/added a device since you compared/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /message/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Go on without" }));
    expect(await composer()).toBeInTheDocument();
  });

  it("points out a new device of theirs and of yours", async () => {
    const { user, queryClient } = open();
    await screen.findByRole("button", { name: "End-to-end encrypted" });
    server.mine = [mine, await newDevice()];
    server.theirs = [theirs, await newDevice()];
    await queryClient.invalidateQueries({ queryKey: ["dms", "devices"] });
    expect(await screen.findByText(/A device was added to your account \(Linux\)/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "It was me" }));
    expect(await screen.findByText(/grace signed in on a new device/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByText(/signed in on a new device/)).toBeNull());
  });
});

describe("someone whose app can't read encrypted messages", () => {
  it("registers itself once, and stays off the list when it was removed until you add it again", async () => {
    server.mine = [];
    let puts = 0;
    const routes = {
      "PUT /api/v1/identity-keys": () => {
        puts++;
        if (puts === 1) return jsonResponse({ detail: "Too many devices" }, 409);
        server.mine = [mine];
        return jsonResponse({ created: true });
      },
    };
    const first = open(routes);
    expect(await screen.findByText(/This device isn't on your account's list/)).toBeInTheDocument();
    await first.user.click(screen.getByRole("button", { name: "Add it" }));
    await waitFor(() => expect(screen.queryByText(/isn't on your account's list/)).toBeNull());
    expect(puts).toBe(2);
    first.unmount();

    server.mine = []; // removed from another device
    const second = open(routes);
    expect(await screen.findByText(/isn't on your account's list/)).toBeInTheDocument();
    expect(puts).toBe(2);
    await second.user.click(screen.getByRole("button", { name: "Add it" }));
    await waitFor(() => expect(puts).toBe(3));
  });

  it("says so when a device of yours that was removed comes back", async () => {
    const other = await newDevice();
    trust.note(accountOf("me"), "dm-1", await Promise.all([mine, other].map(keysOf)), [], mine.identity.keyId);
    trust.note(accountOf("me"), "dm-1", [await keysOf(mine)], [], mine.identity.keyId);
    server.mine = [mine, other];
    open();
    expect(await screen.findByText(/A device was added to your account/)).toBeInTheDocument();
  });

  it("is written to in the open only once you choose to", async () => {
    server.theirs = [];
    const { user } = open();
    expect(await screen.findByText(/can't read encrypted messages yet/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /message/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Write anyway" }));
    await user.type(await composer(), "hello{Enter}");
    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(server.sent[0]).toMatchObject({ message: "hello" });
  });

  it("is never taken for that when they had such an app before, or can't be asked", async () => {
    const first = open();
    await screen.findByRole("button", { name: "End-to-end encrypted" });
    server.theirs = [];
    await first.queryClient.invalidateQueries({ queryKey: ["dms", "devices"] });
    expect(await screen.findByText(/None of grace's devices/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Write anyway" })).toBeNull();
    first.unmount();

    trust.reset();
    localStorage.removeItem(`pb_dm_trust:${accountOf("me")}`);
    open({ "GET /api/v1/dms/keys": jsonResponse({ detail: "Their server did not answer." }, 502) });
    expect(await screen.findByText(/Couldn't ask which devices/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Write anyway" })).toBeNull();
  });
});
