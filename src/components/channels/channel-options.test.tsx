import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Channel } from "../../features/channels/types";
import { jsonResponse, requestLog, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { ChannelSidebar } from "../dashboard/ChannelSidebar";

beforeEach(() => signIn("tok"));

const rules = { slow_mode_seconds: 0, user_limit: 0, audio_quality: null, allowed_users: [] };
const channels: Channel[] = [
  { channel_id: "t", channel_name: "general", channel_type: "text", is_private: false, created_at: "t", ...rules },
  { channel_id: "v", channel_name: "Lounge", channel_type: "voice", is_private: false, created_at: "t", ...rules, user_limit: 2 },
  { channel_id: "m", channel_name: "studio", channel_type: "mixed", is_private: false, created_at: "t", ...rules },
  { channel_id: "p", channel_name: "staff", channel_type: "text", is_private: true, created_at: "t", ...rules, allowed_users: ["u2"] },
];

const person = (id: string, username: string, resolved_privileges: string[] = []) => ({ user_id: id, username, status: "online", avatar_url: null, roles_ids: [], resolved_privileges });
const ADMIN = ["create_channels", "edit_channels", "delete_channels", "manage_channel_users", "view_private_channels"];

async function open(privileges: string[] = [], extra: Record<string, unknown> = {}, list = channels) {
  const me = person("me", "ada", privileges);
  const fetchMock = routeFetch({
    "POST /api/v1/users/profile": { user_data: me },
    "POST /api/v1/channels/list/": { channels: list },
    "GET /api/v1/channels/read-history": { unread_counts: { t: 2 } },
    "GET /api/v1/channels/categories": { categories: [] },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "Test" } },
    "GET /api/v1/notifications/preferences": { preferences: [] },
    "GET /api/v1/notifications/": { notifications: [] },
    "GET /api/v1/users/list": { users: [me, person("u2", "grace"), person("u3", "linus")] },
    "GET /api/v1/voice/channels/v/participants": { participants: [] },
    "GET /api/v1/voice/channels/m/participants": { participants: [] },
    ...extra,
  });
  const view = renderWithProviders(<ChannelSidebar />, { route: "/dashboard/channels/t", path: "/dashboard/channels/:channelId" });
  await screen.findByRole("link", { name: /general/ });
  await waitFor(() => expect(requestLog(fetchMock)).toContain("POST /api/v1/users/profile"));
  await act(async () => {});
  return { fetchMock, ...view };
}

const rightClick = (name: string) => fireEvent.contextMenu(screen.getByText(name), { clientX: 10, clientY: 10 });
const labels = () => within(screen.getByRole("menu")).getAllByRole("menuitem").map((e) => e.textContent);
const pick = (name: string) => fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name }));
const bodyOf = (fetchMock: ReturnType<typeof routeFetch>, route: string) => {
  const call = fetchMock.mock.calls.find(([input, init]) => `${init?.method} ${new URL(String(input)).pathname}` === route)!;
  return JSON.parse(String(call[1]!.body));
};

describe("the menu follows the channel's type", () => {
  it("text: reading, muting and a link", async () => {
    await open();
    rightClick("general");
    expect(labels()).toEqual(["Mark as read", "Mute channel", "Copy channel link", "Copy channel ID"]);
  });

  it("voice: the call, and nothing about messages or links", async () => {
    await open();
    rightClick("Lounge");
    expect(labels()).toEqual(["Join call", "Copy channel ID"]);
  });

  it("text and voice: both", async () => {
    await open();
    rightClick("studio");
    expect(labels()).toEqual(["Join call", "Mark as read", "Mute channel", "Copy channel link", "Copy channel ID"]);
  });

  it("says when a call is full, and offers no way in", async () => {
    const full = { participants: ["a", "b"].map((id) => ({ user_id: id, username: id, is_connected: true })) };
    await open([], { "GET /api/v1/voice/channels/v/participants": full });
    expect(await screen.findByRole("button", { name: "Join voice channel Lounge, 2 people in the call, full" })).toBeDisabled();
    rightClick("Lounge");
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Call is full" })).toHaveAttribute("aria-disabled", "true");
  });

  it("offers adding people only on a private channel, and only to those who may", async () => {
    await open(ADMIN);
    rightClick("staff");
    expect(labels()).toContain("Add people");
    rightClick("general");
    expect(labels()).not.toContain("Add people");
  });
});

describe("the settings follow the channel's type", () => {
  const field = (name: string) => screen.queryByRole("textbox", { name });

  it("text has a topic and slow mode; voice has a people limit and sound quality; both has all of them", async () => {
    await open(ADMIN);
    const shown = (name: string) => {
      rightClick(name);
      pick("Channel settings");
      const found = {
        topic: field("Channel topic") !== null,
        slow: screen.queryByRole("combobox", { name: "Slow mode" }) !== null,
        limit: field("People limit") !== null,
        quality: screen.queryByRole("radiogroup", { name: "Sound quality" }) !== null,
      };
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      return found;
    };
    expect(shown("general")).toEqual({ topic: true, slow: true, limit: false, quality: false });
    expect(shown("Lounge")).toEqual({ topic: false, slow: false, limit: true, quality: true });
    expect(shown("studio")).toEqual({ topic: true, slow: true, limit: true, quality: true });
  });

  it("saves only what changed", async () => {
    const { user, fetchMock } = await open(ADMIN, { "PUT /api/v1/channels/v/update": { channel_data: channels[1] } });
    rightClick("Lounge");
    pick("Channel settings");
    const limit = screen.getByRole("textbox", { name: "People limit" });
    expect(limit).toHaveValue("2");
    await user.clear(limit);
    await user.type(limit, "8");
    await user.click(screen.getByText("High"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bodyOf(fetchMock, "PUT /api/v1/channels/v/update")).toEqual({ user_limit: 8, audio_quality: "high", auth_token: "tok" });
  });

  it("refuses a limit past the most the server takes", async () => {
    const { user, fetchMock } = await open(ADMIN);
    rightClick("Lounge");
    pick("Channel settings");
    await user.type(screen.getByRole("textbox", { name: "People limit" }), "00");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Use a number from 1 to 99.")).toBeInTheDocument();
    expect(requestLog(fetchMock)).not.toContain("PUT /api/v1/channels/v/update");
  });

  it("changes the fields as the type is picked for a new channel, and sends only that type's", async () => {
    const made = { ...channels[1], channel_id: "n", channel_name: "Den" };
    const { user, fetchMock } = await open(ADMIN, { "POST /api/v1/channels/create/": { channel_data: made }, "PUT /api/v1/channels/n/update": { channel_data: made } });
    rightClick("general");
    pick("Create channel");
    await user.type(screen.getByRole("textbox", { name: "Channel topic" }), "gone once it is voice");
    await user.click(screen.getByLabelText("Voice"));
    expect(field("Channel topic")).toBeNull();
    await user.type(screen.getByRole("textbox", { name: "Channel name" }), "Den");
    await user.type(screen.getByRole("textbox", { name: "People limit" }), "5");
    await user.click(screen.getByRole("button", { name: "Create channel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bodyOf(fetchMock, "POST /api/v1/channels/create/")).toEqual({ channel_name: "Den", channel_type: "voice", is_private: false, auth_token: "tok" });
    expect(bodyOf(fetchMock, "PUT /api/v1/channels/n/update")).toEqual({ user_limit: 5, auth_token: "tok" });
    expect(await screen.findByText("Created Den.")).toBeInTheDocument();
  });

  it("can keep other servers' stickers out of a channel, on a server that takes them at all", async () => {
    const taking = channels.map((c) => ({ ...c, outside_stickers: true }));
    const { fetchMock, user } = await open(ADMIN, { "PUT /api/v1/channels/t/update": { channel_data: taking[0] } }, taking);
    rightClick("general");
    pick("Channel settings");
    await user.click(screen.getByRole("switch", { name: "Stickers from other servers" }));
    expect(screen.getByText("Only this server's own stickers can be sent here.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/channels/t/update")).toEqual({ outside_stickers: false, auth_token: "tok" }));
  });

  it("leaves the new settings out on a server that does not have them", async () => {
    const old = channels.map(({ slow_mode_seconds: _s, user_limit: _u, audio_quality: _q, ...rest }) => rest);
    await open(ADMIN, {}, old);
    rightClick("studio");
    pick("Channel settings");
    expect(field("Channel topic")).not.toBeNull();
    expect(field("People limit")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Slow mode" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Stickers from other servers" })).toBeNull();
  });

  it("goes from the settings to the delete question", async () => {
    await open(ADMIN);
    rightClick("Lounge");
    pick("Channel settings");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog", { name: "Delete Lounge?" })).toHaveTextContent("This removes the voice channel for everyone.");
  });
});

describe("who can see a private channel", () => {
  const people = { "PUT /api/v1/channels/p/add_user": { status_code: 200 }, "DELETE /api/v1/channels/p/remove_user": { status_code: 200 } };
  const calls = (fetchMock: ReturnType<typeof routeFetch>, path: string) =>
    fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((u) => u.pathname === path).map((u) => u.searchParams.get("to_add_user_id") ?? u.searchParams.get("to_remove_user_id"));

  it("adds and removes people when saved, not before", async () => {
    const { user, fetchMock } = await open(ADMIN, people);
    rightClick("staff");
    pick("Add people");
    const search = await screen.findByRole("searchbox", { name: "Add people" });
    expect(search).toHaveFocus();
    await user.type(search, "lin{Enter}");
    await user.click(screen.getByRole("button", { name: "Remove grace" }));
    expect(calls(fetchMock, "/api/v1/channels/p/add_user")).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls(fetchMock, "/api/v1/channels/p/add_user")).toEqual(["u3"]);
    expect(calls(fetchMock, "/api/v1/channels/p/remove_user")).toEqual(["u2"]);
    expect(requestLog(fetchMock)).not.toContain("PUT /api/v1/channels/p/update");
  });

  it("names those whose role lets them in anyway, and does not offer to add them", async () => {
    const { user } = await open(ADMIN);
    rightClick("staff");
    pick("Channel settings");
    expect(await screen.findByText("ada can always see it because of their role.")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Add people" }), "ada");
    expect(screen.getByText("Nobody to add by that name.")).toBeInTheDocument();
  });

  it("keeps the dialog open and says why when someone can't be added", async () => {
    const { user } = await open(ADMIN, { "PUT /api/v1/channels/p/add_user": jsonResponse({ message: "Not allowed." }, 403) });
    rightClick("staff");
    pick("Channel settings");
    await user.type(await screen.findByRole("searchbox", { name: "Add people" }), "lin{Enter}");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not allowed.");
  });
});
