import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { readOutgoing } from "../../features/dms/outgoing";
import type { Message } from "../../features/messages/types";
import { jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { ForwardDialog, MAX_DESTINATIONS } from "./ForwardDialog";

const user = (id: string, username: string, origin_server = "home.example") => ({ user_id: id, username, origin_server, avatar_url: null, status: "online", about: null, accent_color: null });
const channel = (id: string, name: string, extra = {}) => ({ channel_id: id, channel_name: name, channel_type: "text", is_private: false, created_at: "t", ...extra });
const message: Message = {
  id: "m1", channelId: "c1", authorId: "u9", authorName: "grace", authorAvatarUrl: null, text: "worth passing on",
  sentAt: "2030-01-01T12:00:00Z", attachments: [], reactions: [], editCount: 0, editedAt: null,
};

type Body = Record<string, unknown>;
/** What was posted, in order: `[path, body]`. */
let posted: [string, Body][];

function setup(source: Partial<Message> = {}, extra: Record<string, unknown> = {}) {
  const fetchMock = routeFetch({
    "POST /api/v1/users/profile": { user_data: user("me", "ada") },
    "GET /api/v1/users/list": { users: [user("me", "ada"), user("u1", "ann"), user("u3", "zed")] },
    "POST /api/v1/channels/list/": { channels: [channel("c1", "general"), channel("c2", "builds"), channel("c3", "staff", { is_private: true }), channel("c4", "lounge", { channel_type: "voice" })] },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "S", max_message_length: 2000 } },
    "GET /api/v1/dms/conversations": {
      conversations: [
        { conversation_id: "d1", peer_user_id: "u1", peer_username: "ann", peer_origin_server: "home.example" },
        { conversation_id: "d2", peer_user_id: "u2", peer_username: "bob", peer_origin_server: "far.example" },
      ],
    },
    "POST /api/v1/messages/m1/forward": { status_code: 201, result: { conversation_id: "d-new" } },
    "POST /api/v1/dms/send": { result: { conversation_id: "d1", message_id: "n1" } },
    "POST /api/v1/channels/c2/send_message": { message_data: { message_id: "n2", sent_at: "2030-01-01T12:00:01Z", message: "note" } },
    ...extra,
  });
  const onClose = vi.fn();
  const view = renderWithProviders(<ForwardDialog message={{ ...message, ...source }} onClose={onClose} />);
  const sent = () => {
    posted = fetchMock.mock.calls
      .filter(([input, init]) => (init?.method ?? "GET") === "POST" && !/users\/profile|channels\/list/.test(String(input)))
      .map(([input, init]) => [new URL(String(input)).pathname, init!.body instanceof FormData ? Object.fromEntries(init!.body as never) : JSON.parse(String(init!.body))]);
    return posted;
  };
  return { ...view, onClose, sent, fetchMock };
}
const row = (name: string | RegExp) => screen.findByRole("option", { name });
const send = () => screen.getByRole("button", { name: /^Forward/ });
const search = () => screen.getByRole("combobox");

beforeEach(() => signIn("tok"));

describe("forwarding a message", () => {
  it("lists text channels, conversations and other members once each, never yourself or voice channels", async () => {
    setup();
    await row("builds");
    await row("zed");
    await row(/bob/);
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names).toEqual(["general", "builds", "staff", "ann", "bob@far.example", "zed"]);
    expect(send()).toBeDisabled();
  });

  it("goes to several places at once, with the note posted after it", async () => {
    const { user: u, onClose, sent } = setup();
    await u.click(await row("builds"));
    await u.click(await row("ann"));
    await u.type(screen.getByLabelText("Add a note"), "note");
    await u.click(screen.getByRole("button", { name: "Forward (2)" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent()).toMatchObject([
      ["/api/v1/messages/m1/forward", { channel_id: "c2" }],
      ["/api/v1/channels/c2/send_message", { message: "note" }],
      ["/api/v1/messages/m1/forward", { peer: "ann" }],
      ["/api/v1/dms/send", { peer: "ann", message: "note" }],
    ]);
    expect(await screen.findByText("Forwarded to 2 places.")).toBeInTheDocument();
  });

  it("finds places by name and is worked by keyboard, with Backspace taking back the last one", async () => {
    const { user: u } = setup();
    await row("builds");
    await u.type(search(), "bui{Enter}");
    expect(screen.getByRole("button", { name: "Remove #builds" })).toBeInTheDocument();
    await u.clear(search());
    await u.type(search(), "{Backspace}");
    expect(screen.queryByRole("button", { name: "Remove #builds" })).not.toBeInTheDocument();
  });

  it("reaches someone on another server by their address, and keeps the conversation", async () => {
    const { user: u, onClose, sent } = setup();
    await row("builds");
    await u.type(search(), "carol");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    await u.type(search(), "@elsewhere.example");
    await u.click(await row(/carol@elsewhere\.example/));
    await u.click(send());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent()).toMatchObject([["/api/v1/messages/m1/forward", { peer: "carol@elsewhere.example" }]]);
    // The server won't list a first message to someone new until they answer, so it is kept locally.
    expect(readOutgoing("me")).toMatchObject([{ id: "d-new", peerUsername: "carol", peerHost: "elsewhere.example" }]);
  });

  it("warns before something private goes where everyone can read it", async () => {
    const { user: u } = setup({ channelId: "some-dm" });
    await u.click(await row("staff"));
    await u.click(await row("ann"));
    expect(screen.queryByText(/private conversation/)).not.toBeInTheDocument();
    await u.click(await row("general"));
    expect(screen.getByText(/private conversation\. Everyone in #general will see it/)).toBeInTheDocument();
  });

  it("does not warn about a message anyone could already read", async () => {
    const { user: u } = setup();
    await u.click(await row("builds"));
    expect(screen.queryByText(/private conversation/)).not.toBeInTheDocument();
  });

  it("keeps only what failed chosen, and never sends again what arrived", async () => {
    let refuse = true;
    const { user: u, onClose, sent, fetchMock } = setup();
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      refuse && String(input).includes("/dms/send") ? jsonResponse({ message: "no" }, 500) : original(input, init),
    );
    await u.click(await row("builds"));
    await u.click(await row("ann"));
    await u.type(screen.getByLabelText("Add a note"), "note");
    await u.click(send());

    expect(await screen.findByRole("alert")).toHaveTextContent("The message arrived, but your note didn't reach ann.");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Remove #builds" })).not.toBeInTheDocument();

    refuse = false;
    await u.click(send());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent().filter(([path]) => path.endsWith("/forward"))).toHaveLength(2);
    expect(sent().filter(([path]) => path.endsWith("/c2/send_message"))).toHaveLength(1);
  });

  it(`stops at ${MAX_DESTINATIONS} places`, async () => {
    const { user: u } = setup();
    for (const name of ["general", "builds", "staff", "ann", /bob/]) await u.click(await row(name));
    expect(await row("zed")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/at a time/)).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Forward (5)" })).toBeEnabled();
  });
});
