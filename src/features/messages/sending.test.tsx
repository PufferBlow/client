import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetch, signIn } from "../../test/helpers";
import { stubXhrOverFetch } from "../../test/xhrOverFetch";
import { applyEvent } from "../realtime/applyEvent";
import { CommandError } from "../realtime/commands";
import { MessageCommandsContext } from "../realtime/commandsContext";
import type { MessageCommands } from "../realtime/messageCommands";
import { serverKeys } from "../server/hooks";
import { userKeys } from "../users/hooks";
import type { UserProfile } from "../users/types";
import { flattenMessages, messageKeys, type MessageCache } from "./cache";
import { useDeleteMessage, useEditMessage, useSendMessage, useToggleReaction } from "./hooks";
import type { Message } from "./types";

beforeEach(stubXhrOverFetch);

const server = (overrides: Partial<Message> = {}): Message => ({
  id: "m_server",
  channelId: "c1",
  authorId: "me",
  authorName: "ada",
  authorAvatarUrl: null,
  text: "hello",
  sentAt: "2030-01-01T10:00:00+00:00",
  attachments: [],
  reactions: [],
  editCount: 0,
  editedAt: null,
  ...overrides,
});

const profile: UserProfile = { user_id: "me", username: "ada", about: null, status: "online", accent_color: null, avatar_url: null, origin_server: "x" };

describe("sending over the protocol", () => {
  let client: QueryClient;
  let commands: { [K in keyof MessageCommands]: ReturnType<typeof vi.fn> };

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MessageCommandsContext.Provider value={commands as unknown as MessageCommands}>{children}</MessageCommandsContext.Provider>
    </QueryClientProvider>
  );
  const rows = () => flattenMessages(client.getQueryData<MessageCache>(messageKeys.channel("c1")));

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(userKeys.profile, profile);
    client.setQueryData<MessageCache>(messageKeys.channel("c1"), { pageParams: [null], pages: [{ messages: [], nextCursor: null }] });
    commands = { createMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), setReaction: vi.fn(), startTyping: vi.fn(), listCommands: vi.fn(), invokeCommand: vi.fn(), privateAnswers: vi.fn() };
  });

  it("shows the message as pending at once, then replaces it with the server's copy on the ack", async () => {
    let ack!: (m: Message) => void;
    commands.createMessage.mockReturnValue(new Promise<Message>((resolve) => (ack = resolve)));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "hello" }));

    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ text: "hello", status: "pending", authorId: "me", authorName: "ada" });
    expect(rows()[0]!.id).toMatch(/^local_/);

    await act(async () => ack(server()));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ id: "m_server", text: "hello" });
    expect(rows()[0]!.status).toBeUndefined();
  });

  it("sends a nonce with the command", async () => {
    commands.createMessage.mockResolvedValue(server());
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await act(() => result.current.send({ text: "hello" }));
    const sent = commands.createMessage.mock.calls[0]![0] as { channelId: string; content: string; nonce: string };
    expect(sent).toMatchObject({ channelId: "c1", content: "hello" });
    expect(sent.nonce).toMatch(/[0-9a-f-]{20,}/);
  });

  it("does not duplicate the row when the broadcast event arrives after the ack", async () => {
    commands.createMessage.mockResolvedValue(server());
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await act(() => result.current.send({ text: "hello" }));
    await waitFor(() => expect(rows()[0]!.id).toBe("m_server"));

    applyEvent(client, { kind: "message", message: server() }, { activeChannelId: "c1" });
    expect(rows()).toHaveLength(1);
  });

  it("does not duplicate the row when the event arrives before the ack", async () => {
    let ack!: (m: Message) => void;
    commands.createMessage.mockReturnValue(new Promise<Message>((resolve) => (ack = resolve)));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await act(() => result.current.send({ text: "hello" }));

    applyEvent(client, { kind: "message", message: server() }, { activeChannelId: "c1" });
    expect(rows()).toHaveLength(2); // the pending copy and the server's, for a moment

    await act(async () => ack(server()));
    expect(rows().map((m) => m.id)).toEqual(["m_server"]);
  });

  it("keeps a failed send in the list with the reason, and retries with the same nonce", async () => {
    commands.createMessage.mockRejectedValueOnce(new CommandError("DISCONNECTED", "dropped", true));
    commands.createMessage.mockResolvedValueOnce(server());
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "hello" }));
    await waitFor(() => expect(rows()[0]!.status).toBe("failed"));
    expect(rows()[0]!.failure).toEqual({ message: "The connection dropped. Retry to send it.", retryable: true });

    const failed = rows()[0]!;
    await act(async () => result.current.retry(failed.id));
    await waitFor(() => expect(rows()[0]!.id).toBe("m_server"));

    expect(commands.createMessage).toHaveBeenCalledTimes(2);
    const [first, second] = commands.createMessage.mock.calls.map((c) => (c[0] as { nonce: string }).nonce);
    expect(second).toBe(first);
    expect(failed.nonce).toBe(first);
    expect(rows()).toHaveLength(1);
  });

  it("shows a pending state again while a retry is in flight", async () => {
    commands.createMessage.mockRejectedValueOnce(new CommandError("TIMEOUT", "slow", true));
    commands.createMessage.mockReturnValueOnce(new Promise(() => undefined));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await act(() => result.current.send({ text: "hello" }));
    await waitFor(() => expect(rows()[0]!.status).toBe("failed"));

    await act(async () => result.current.retry(rows()[0]!.id));
    expect(rows()[0]).toMatchObject({ status: "pending" });
    expect(rows()[0]!.failure).toBeUndefined();
  });

  it("explains a rate limit and a refusal in plain words, and flags a refusal as not retryable", async () => {
    commands.createMessage.mockRejectedValueOnce(new CommandError("RATE_LIMITED", "slow down", true, 0.4));
    commands.createMessage.mockRejectedValueOnce(new CommandError("PERMISSION_DENIED", "You cannot send messages in this channel.", false));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "one" }));
    await act(() => result.current.send({ text: "two" }));
    await waitFor(() => expect(rows().every((m) => m.status === "failed")).toBe(true));

    expect(rows()[0]!.failure).toEqual({ message: "You're sending too fast. Try again in a moment.", retryable: true });
    expect(rows()[1]!.failure).toEqual({ message: "You cannot send messages in this channel.", retryable: false });
  });

  it("discards a failed message", async () => {
    commands.createMessage.mockRejectedValue(new CommandError("TIMEOUT", "slow", true));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await act(() => result.current.send({ text: "hello" }));
    await waitFor(() => expect(rows()[0]!.status).toBe("failed"));
    act(() => result.current.discard(rows()[0]!.id));
    expect(rows()).toHaveLength(0);
  });

  it("sends attachments through the HTTP upload route instead of the socket", async () => {
    const { calledUrl, jsonResponse, mockFetch, signIn } = await import("../../test/helpers");
    signIn();
    const fetchMock = mockFetch(
      jsonResponse({ message_data: { message_id: "m_file", channel_id: "c1", sender_user_id: "me", username: "ada", message: "see file", sent_at: "2030-01-01T10:00:00Z" } }),
    );
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "see file", files: [new File(["x"], "a.txt")] }));

    expect(commands.createMessage).not.toHaveBeenCalled();
    expect(calledUrl(fetchMock, 0).pathname).toBe("/api/v1/channels/c1/send_message");
    expect(rows().map((m) => m.id)).toEqual(["m_file"]);
  });

  it("converts pictures first, also when nothing is on screen, if the server keeps them", async () => {
    const { mockFetch, signIn } = await import("../../test/helpers");
    signIn();
    client.removeQueries({ queryKey: messageKeys.channel("c1") });
    client.setQueryData(serverKeys.info, { takes_finished_avif: true });
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        terminate() {}
        postMessage() {
          queueMicrotask(() => this.onmessage?.({ data: { avif: new ArrayBuffer(10) } }));
        }
      },
    );
    const fetchMock = mockFetch(
      jsonResponse({ message_data: { message_id: "m_file", channel_id: "c1", sender_user_id: "me", username: "ada", message: "", sent_at: "2030-01-01T10:00:00Z" } }),
    );
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "", files: [new File([new Uint8Array(20_000)], "a.jpg", { type: "image/jpeg" })] }));

    const sent = (fetchMock.mock.calls[0]![1]!.body as FormData).get("attachments") as File;
    expect(sent).toMatchObject({ name: "a.jpg", type: "image/avif", size: 10 });
  });

  it("waits for the ack and throws when there is nothing on screen to show a pending row in", async () => {
    client.removeQueries({ queryKey: messageKeys.channel("c1") });
    commands.createMessage.mockRejectedValue(new CommandError("PERMISSION_DENIED", "nope", false));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await expect(result.current.send({ text: "hello" })).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
  });
});

describe("edit, delete and react over the protocol", () => {
  let client: QueryClient;
  let commands: { [K in keyof MessageCommands]: ReturnType<typeof vi.fn> };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MessageCommandsContext.Provider value={commands as unknown as MessageCommands}>{children}</MessageCommandsContext.Provider>
    </QueryClientProvider>
  );
  const rows = () => flattenMessages(client.getQueryData<MessageCache>(messageKeys.channel("c1")));

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    client.setQueryData<MessageCache>(messageKeys.channel("c1"), { pageParams: [null], pages: [{ messages: [server()], nextCursor: null }] });
    commands = { createMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), setReaction: vi.fn(), startTyping: vi.fn(), listCommands: vi.fn(), invokeCommand: vi.fn(), privateAnswers: vi.fn() };
  });

  it("edits through message.edit and patches the cache", async () => {
    commands.editMessage.mockResolvedValue({ text: "changed", editCount: 1, editedAt: "2030-01-01T10:05:00+00:00" });
    const { result } = renderHook(() => useEditMessage("c1"), { wrapper });
    await act(() => result.current.mutateAsync({ id: "m_server", text: "changed" }));
    expect(commands.editMessage).toHaveBeenCalledWith("c1", "m_server", "changed");
    expect(rows()[0]).toMatchObject({ text: "changed", editCount: 1 });
  });

  it("deletes through message.delete and removes the row", async () => {
    commands.deleteMessage.mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteMessage("c1"), { wrapper });
    await act(() => result.current.mutateAsync("m_server"));
    expect(commands.deleteMessage).toHaveBeenCalledWith("c1", "m_server");
    expect(rows()).toHaveLength(0);
  });

  it("toggles a reaction through reaction.add / reaction.remove", async () => {
    commands.setReaction.mockResolvedValue([{ emoji: "👍", count: 1, userIds: ["me"] }]);
    const { result } = renderHook(() => useToggleReaction("c1"), { wrapper });
    await act(() => result.current.mutateAsync({ id: "m_server", emoji: "👍", present: true }));
    expect(commands.setReaction).toHaveBeenCalledWith("c1", "m_server", "👍", true);
    expect(rows()[0]!.reactions).toEqual([{ emoji: "👍", count: 1, userIds: ["me"] }]);
  });

  it("surfaces a refused edit", async () => {
    commands.editMessage.mockRejectedValue(new CommandError("PERMISSION_DENIED", "Only the author can edit this.", false));
    const { result } = renderHook(() => useEditMessage("c1"), { wrapper });
    await expect(act(() => result.current.mutateAsync({ id: "m_server", text: "x" }))).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    expect(rows()[0]!.text).toBe("hello");
  });
});

describe("pending rows for attachments, and reactions while sending", () => {
  let client: QueryClient;
  let commands: { [K in keyof MessageCommands]: ReturnType<typeof vi.fn> };

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MessageCommandsContext.Provider value={commands as unknown as MessageCommands}>{children}</MessageCommandsContext.Provider>
    </QueryClientProvider>
  );
  const rows = () => flattenMessages(client.getQueryData<MessageCache>(messageKeys.channel("c1")));
  const file = () => new File(["png"], "cat.png", { type: "image/png" });
  const sentWithFiles = {
    message_data: { message_id: "m_files", message: "look", sent_at: "2030-01-01T10:00:00+00:00", sender_user_id: "me", username: "ada", attachments: [{ url: "/storage/cat.png", filename: "cat.png", type: "image/png", size: 3 }] },
  };
  const nonceOf = (fetchMock: ReturnType<typeof mockFetch>, call = 0) => (fetchMock.mock.calls[call]![1]!.body as FormData).get("nonce");

  const createObjectURL = vi.fn(() => "blob:preview");
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    signIn();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    client.setQueryData(userKeys.profile, profile);
    client.setQueryData<MessageCache>(messageKeys.channel("c1"), { pageParams: [null], pages: [{ messages: [], nextCursor: null }] });
    commands = { createMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), setReaction: vi.fn(), startTyping: vi.fn(), listCommands: vi.fn(), invokeCommand: vi.fn(), privateAnswers: vi.fn() };
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
  });

  it("shows a message with files at once, previewed from the device, then the server's copy", async () => {
    let respond!: (r: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => (respond = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "look", files: [file()] }));

    expect(rows()[0]).toMatchObject({ status: "pending", text: "look", attachments: [{ url: "blob:preview", filename: "cat.png", type: "image/png" }] });
    expect(nonceOf(fetchMock)).toBe(rows()[0]!.nonce);
    expect(commands.createMessage).not.toHaveBeenCalled();

    await act(async () => respond(jsonResponse(sentWithFiles, 201)));
    await waitFor(() => expect(rows()[0]!.id).toBe("m_files"));
    expect(rows()[0]!.attachments[0]!.url).toBe("/storage/cat.png");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("retries a failed upload with the same files and nonce", async () => {
    const fetchMock = mockFetch(jsonResponse({ detail: "boom" }, 503), jsonResponse(sentWithFiles, 201));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "look", files: [file()] }));
    await waitFor(() => expect(rows()[0]!.status).toBe("failed"));
    expect(rows()[0]!.failure?.retryable).toBe(true);

    act(() => result.current.retry(rows()[0]!.id));
    await waitFor(() => expect(rows()[0]!.id).toBe("m_files"));

    expect(nonceOf(fetchMock, 1)).toBe(nonceOf(fetchMock, 0));
    expect((fetchMock.mock.calls[1]![1]!.body as FormData).getAll("attachments")).toHaveLength(1);
  });

  it("does not offer a retry when the instance refuses the files", async () => {
    mockFetch(jsonResponse({ detail: "Combined attachment size exceeds the instance limit of 25MB." }, 400));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });

    await act(() => result.current.send({ text: "", files: [file()] }));
    await waitFor(() => expect(rows()[0]!.status).toBe("failed"));
    expect(rows()[0]!.failure).toMatchObject({ retryable: false });
    expect(rows()[0]!.failure!.message).toMatch(/25MB/);
  });

  it("discarding a failed upload releases its previews", async () => {
    mockFetch(jsonResponse({}, 503));
    const { result } = renderHook(() => useSendMessage("c1"), { wrapper });
    await act(() => result.current.send({ text: "look", files: [file()] }));
    await waitFor(() => expect(rows()[0]!.status).toBe("failed"));

    act(() => result.current.discard(rows()[0]!.id));
    expect(rows()).toHaveLength(0);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("shows a reaction on a pending message at once and adds it for real after the ack", async () => {
    let ack!: (m: Message) => void;
    commands.createMessage.mockReturnValue(new Promise<Message>((resolve) => (ack = resolve)));
    commands.setReaction.mockResolvedValue([{ emoji: "👍", count: 1, userIds: ["me"] }]);
    const { result } = renderHook(() => ({ send: useSendMessage("c1"), react: useToggleReaction("c1") }), { wrapper });

    await act(() => result.current.send.send({ text: "hello" }));
    const localId = rows()[0]!.id;
    await act(() => result.current.react.mutateAsync({ id: localId, emoji: "👍", present: true }));

    expect(rows()[0]!.reactions).toEqual([{ emoji: "👍", count: 1, userIds: ["me"] }]);
    expect(commands.setReaction).not.toHaveBeenCalled();

    await act(async () => ack(server()));
    await waitFor(() => expect(commands.setReaction).toHaveBeenCalledWith("c1", "m_server", "👍", true));
    expect(rows()[0]).toMatchObject({ id: "m_server", reactions: [{ emoji: "👍", count: 1, userIds: ["me"] }] });
  });

  it("does not send a reaction that was taken back before the ack", async () => {
    let ack!: (m: Message) => void;
    commands.createMessage.mockReturnValue(new Promise<Message>((resolve) => (ack = resolve)));
    const { result } = renderHook(() => ({ send: useSendMessage("c1"), react: useToggleReaction("c1") }), { wrapper });

    await act(() => result.current.send.send({ text: "hello" }));
    const localId = rows()[0]!.id;
    await act(() => result.current.react.mutateAsync({ id: localId, emoji: "👍", present: true }));
    await act(() => result.current.react.mutateAsync({ id: localId, emoji: "👍", present: false }));
    expect(rows()[0]!.reactions).toEqual([]);

    await act(async () => ack(server()));
    await waitFor(() => expect(rows()[0]!.id).toBe("m_server"));
    expect(commands.setReaction).not.toHaveBeenCalled();
  });
});
