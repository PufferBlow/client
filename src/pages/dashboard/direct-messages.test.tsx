import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { HomeSidebar } from "../../components/dashboard/HomeSidebar";
import { ChannelTagsProvider } from "../../features/channels/ChannelTagsProvider";
import { requestLog, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { DirectMessageView } from "./DirectMessageView";

beforeEach(() => {
  localStorage.clear();
  signIn("tok");
  Element.prototype.scrollIntoView = () => undefined;
});

const KEPT = "fedi_ada_eed6e28d7e";
const me = { user_id: "me", username: "r0d", about: null, status: "online", accent_color: null, avatar_url: null, origin_server: "home.example" };
const talk = (id: string, peer: string, name: string, host = "home.example") => ({
  conversation_id: id,
  peer_user_id: peer,
  peer_username: name,
  peer_origin_server: host,
  last_message_at: "2020-01-01T12:00:00Z",
  last_message_preview: `from ${id}`,
  last_message_sender_is_me: false,
});

const backend = (extra: Record<string, unknown> = {}) =>
  routeFetch({
    "POST /api/v1/users/profile": { user_data: me },
    "GET /api/v1/users/list": { users: [me, { ...me, user_id: "u2", username: "grace" }, { ...me, user_id: "u3", username: "noor" }] },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "S", max_message_length: 2000 } },
    "GET /api/v1/dms/conversations": { conversations: [talk("d1", "u9", KEPT, "reef.example"), talk("d2", "u2", "grace")] },
    "GET /api/v1/dms/messages": { conversation_id: "d1", messages: [{ message_id: "m1", conversation_id: "d1", sender_user_id: "u9", username: KEPT, message: "hello from the reef", sent_at: "2030-01-01T12:00:00Z" }] },
    "GET /api/v1/dms/conversations/d1/pins": { pins: [], limit: 50 },
    "GET /api/v1/dms/conversations/d1/settings": { settings: { disappear_after_seconds: 86_400 } },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
    "GET /api/v1/friends": { friends: [] },
    "GET /api/v1/friends/requests": { incoming: [], outgoing: [] },
    "GET /api/v1/friends/blocks": { blocks: [] },
    "POST /api/v1/channels/list/": { channels: [] },
    ...extra,
  });

const requestsTo = (fetchMock: ReturnType<typeof routeFetch>, path: string) => fetchMock.mock.calls.filter(([input]) => new URL(String(input)).pathname === path);

describe("a direct message", () => {
  const open = async () => {
    const view = renderWithProviders(<DirectMessageView />, { route: `/dashboard/dms/d1?peer=${KEPT}`, path: "/dashboard/dms/:conversationId" });
    await screen.findByText("hello from the reef");
    return view.user;
  };

  it("calls someone from another server by their own name everywhere, and says where they are from", async () => {
    const fetchMock = backend();
    await open();

    expect(await screen.findByRole("heading", { level: 1, name: /ada/ })).toHaveTextContent("@reef.example");
    await waitFor(() => expect(document.body.textContent).not.toContain("fedi_"));
    // The server still gets the name it keeps for them.
    expect(new URL(String(requestsTo(fetchMock, "/api/v1/dms/messages")[0]![0])).searchParams.get("peer")).toBe(KEPT);
  });

  it("shows how long messages stay, and changes it", async () => {
    const fetchMock = backend({ "PATCH /api/v1/dms/conversations/d1/settings": { settings: { disappear_after_seconds: null } } });
    const user = await open();

    await user.click(await screen.findByRole("button", { name: "Messages disappear after 1 day" }));
    expect(await screen.findByRole("radio", { name: "1 day" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Forever" }));

    await waitFor(() => expect(requestLog(fetchMock)).toContain("PATCH /api/v1/dms/conversations/d1/settings"));
    expect(await screen.findByRole("button", { name: "Messages are kept forever", hidden: true })).toBeInTheDocument();
  });
});

describe("tagging in a direct message", () => {
  const CHANNEL = { channel_name: "general", channel_type: "text", is_private: false };
  const open = async (message: string) => {
    const fetchMock = backend({
      "GET /api/v1/dms/messages": { conversation_id: "d1", messages: [{ message_id: "m1", conversation_id: "d1", sender_user_id: "u9", username: KEPT, message, sent_at: "2030-01-01T12:00:00Z" }] },
      "POST /api/v1/channels/list/": { channels: [{ ...CHANNEL, channel_id: "c1" }, { ...CHANNEL, channel_id: "c2", channel_name: "staff", is_private: true }] },
      "GET /api/v1/channels/shared": { channels: [{ ...CHANNEL, channel_id: "c1" }] },
      "POST /api/v1/dms/send": { result: { conversation_id: "d1", message_id: "m2" } },
    });
    const { user } = renderWithProviders(
      <ChannelTagsProvider>
        <DirectMessageView />
      </ChannelTagsProvider>,
      { route: `/dashboard/dms/d1?peer=${KEPT}`, path: "/dashboard/dms/:conversationId" },
    );
    return { user, fetchMock, field: await screen.findByLabelText<HTMLTextAreaElement>("Message @ada") };
  };

  it("offers the channels you can both see, and sends which server they are on but not their name", async () => {
    const { user, fetchMock, field } = await open("hi");
    await screen.findByText("hi");
    // Whom you are writing to is nobody's business until you tag something.
    expect(requestsTo(fetchMock, "/api/v1/channels/shared")).toHaveLength(0);

    await user.type(field, "see #");
    expect((await screen.findAllByRole("option")).map((o) => o.getAttribute("aria-label"))).toEqual(["#general@x"]);
    expect(new URL(String(requestsTo(fetchMock, "/api/v1/channels/shared")[0]![0])).searchParams.get("person")).toBe("ada@reef.example");
    await user.keyboard("{Enter}{Enter}");

    await waitFor(() => expect(requestsTo(fetchMock, "/api/v1/dms/send")).toHaveLength(1));
    expect(String(requestsTo(fetchMock, "/api/v1/dms/send")[0]![1]?.body)).toContain("see <#c1@x>");
  });

  it("names a tagged channel only when the reader can see it", async () => {
    await open("<#c1@x> <#gone@x> <#c1@else.example>");
    expect(await screen.findByRole("button", { name: "Go to #general on S" })).toBeInTheDocument();
    expect(await screen.findAllByText(/No access/)).toHaveLength(2);
    expect(screen.getByText(/else\.example/)).toBeInTheDocument();
  });
});

describe("a conversation with someone you blocked", () => {
  it("says so where you would write, and unblocks them", async () => {
    const blocked = { blocks: [{ blocked_id: "u9", blocked_username: KEPT, blocked_origin_server: "reef.example" }] };
    const fetchMock = backend({ "GET /api/v1/friends/blocks": blocked, "DELETE /api/v1/friends/blocks/u9": { removed: true } });
    const { user } = renderWithProviders(<DirectMessageView />, { route: `/dashboard/dms/d1?peer=${KEPT}`, path: "/dashboard/dms/:conversationId" });

    expect(await screen.findByText("You blocked ada, so neither of you can write here.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Message/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Call ada" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Unblock" }));
    await waitFor(() => expect(requestLog(fetchMock)).toContain("DELETE /api/v1/friends/blocks/u9"));
  });
});

describe("the conversation list", () => {
  it("closes a conversation and pins another from its menu", async () => {
    backend();
    const { user } = renderWithProviders(<HomeSidebar />, { route: "/dashboard/friends" });

    await user.pointer({ keys: "[MouseRight]", target: await screen.findByText("grace") });
    await user.click(await screen.findByRole("menuitem", { name: "Pin to the top" }));
    expect(await screen.findByText("Pinned")).toBeInTheDocument();

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("ada") });
    await user.click(await screen.findByRole("menuitem", { name: "Close conversation" }));
    await waitFor(() => expect(screen.queryByText("ada")).not.toBeInTheDocument());
    expect(screen.getByText("grace")).toBeInTheDocument();
  });

  it("finds anyone to write to: people you talk to, people here, and an address elsewhere", async () => {
    const fetchMock = backend({ "GET /api/v1/dms/messages": { conversation_id: "d3", messages: [] } });
    const { user } = renderWithProviders(<HomeSidebar />, { route: "/dashboard/friends" });
    await screen.findByText("grace");

    await user.click(screen.getByRole("button", { name: /Find or start a conversation/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Find or start a conversation" }));
    expect(within(dialog.getByRole("group", { name: "Recent" })).getByText("ada")).toBeInTheDocument();
    expect(within(dialog.getByRole("group", { name: "On this server" })).getByText("noor")).toBeInTheDocument();

    await user.type(dialog.getByRole("combobox"), "zed@kiln.social");
    await user.click(await dialog.findByText(/on their server/));
    await waitFor(() => expect(requestsTo(fetchMock, "/api/v1/dms/messages").map(([input]) => new URL(String(input)).searchParams.get("peer"))).toContain("zed@kiln.social"));
  });
});
