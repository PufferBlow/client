import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import type { AppNotification } from "../../features/notifications/api";
import { resetInboxOptions } from "../../features/notifications/inboxOptions";
import type { Friend } from "../../features/friends/types";
import { InboxButton } from "./Inbox";

const state = {
  unread: { c1: 3, c2: 0, c3: 5 } as Record<string, number>,
  muted: new Set<string>(["c3"]),
  notifications: [] as AppNotification[],
  unreadDms: 0,
  conversations: [] as { id: string; peerUserId: string; peerUsername: string; peerHost: string; peerAvatarUrl: string | null; lastMessageAt: string | null; lastMessagePreview: string }[],
  recent: {} as Record<string, unknown[]>,
  requests: [] as Friend[],
};
const acceptRequest = vi.fn();
const declineRequest = vi.fn();
const refetchRequests = vi.fn();
const markDm = vi.fn();
const markChannelRead = vi.fn();
const markAllChannelsRead = vi.fn();
const markNotificationRead = vi.fn();
const markAllNotificationsRead = vi.fn();
const muteChannel = vi.fn();

vi.mock("../../features/channels/hooks", () => ({
  useUnreadCounts: () => ({ data: state.unread, isPending: false }),
  useChannels: () => ({
    data: [
      { channel_id: "c1", channel_name: "general", channel_type: "text", is_private: false, created_at: "", category_id: "cat1" },
      { channel_id: "c2", channel_name: "random", channel_type: "text", is_private: false, created_at: "" },
      { channel_id: "c3", channel_name: "muted-room", channel_type: "text", is_private: false, created_at: "" },
    ],
  }),
  useMarkChannelRead: () => ({ mutate: markChannelRead }),
  useMarkAllChannelsRead: () => ({ mutate: markAllChannelsRead }),
}));
vi.mock("../../features/channels/categories", () => ({ useCategories: () => ({ data: [{ category_id: "cat1", name: "Text Channels", position: 0 }] }) }));
vi.mock("../../features/friends/hooks", () => ({
  useFriendRequests: () => ({ data: { incoming: state.requests, outgoing: [] }, refetch: refetchRequests }),
  useAcceptFriendRequest: () => ({ mutate: acceptRequest, isPending: false }),
  useRemoveFriendRequest: () => ({ mutate: declineRequest, isPending: false }),
}));
vi.mock("../../features/messages/hooks", () => ({
  useRecentMessages: (channelId: string) => ({ data: state.recent[channelId] ?? [], isPending: false, error: null }),
}));
vi.mock("../../features/dms/hooks", () => ({ useConversations: () => ({ data: state.conversations }) }));
vi.mock("../../features/dms/unread", () => ({
  useDmUnread: () => ({ total: state.unreadDms, countFor: (c: { id: string }) => (c.id === "dm1" ? state.unreadDms : 0) }),
  markDmRead: (...args: unknown[]) => markDm(...args),
}));
vi.mock("../../features/notifications/hooks", () => ({
  PING_TYPES: new Set(["mention", "reply"]),
  useMutedChannels: () => state.muted,
  useMuteChannel: () => ({ mutate: muteChannel }),
  useNotifications: () => ({ data: state.notifications, isPending: false, error: null }),
  useUnreadNotificationCount: () => state.notifications.filter((n) => !n.read).length,
  useMarkNotificationRead: () => ({ mutate: markNotificationRead }),
  useMarkAllNotificationsRead: () => ({ mutate: markAllNotificationsRead }),
}));
vi.mock("../../features/users/hooks", () => ({
  useUsers: () => ({ data: [{ user_id: "u1", username: "grace", origin_server: "reef.example", avatar_url: null }] }),
  useMyProfile: () => ({ data: { user_id: "me", username: "ada", origin_server: "home.example" } }),
}));

const mention = (overrides: Partial<AppNotification> = {}): AppNotification => ({
  id: "n1",
  type: "mention",
  actorUserId: "u1",
  channelId: "c1",
  messageId: "m1",
  createdAt: new Date().toISOString(),
  read: false,
  ...overrides,
});

const dm = () => ({ id: "dm1", peerUserId: "u1", peerUsername: "grace", peerHost: "reef.example", peerAvatarUrl: null, lastMessageAt: new Date().toISOString(), lastMessagePreview: "are you coming tonight?" });

function Where() {
  const { pathname, search, state: carried } = useLocation();
  return (
    <p data-testid="where" data-search={search} data-message={(carried as { messageId?: string } | null)?.messageId}>
      {pathname}
    </p>
  );
}

const renderInbox = () =>
  render(
    <MemoryRouter>
      <InboxButton />
      <Where />
    </MemoryRouter>,
  );

beforeEach(() => {
  state.unread = { c1: 3, c2: 0, c3: 5 };
  state.muted = new Set(["c3"]);
  state.notifications = [];
  state.unreadDms = 0;
  state.conversations = [];
  state.recent = {};
  state.requests = [];
  localStorage.clear();
  resetInboxOptions();
  for (const spy of [acceptRequest, declineRequest, refetchRequests, markChannelRead, markAllChannelsRead, markNotificationRead, markAllNotificationsRead, muteChannel, markDm]) spy.mockReset();
});

describe("notices about your account", () => {
  it("says who made a reset code and opens the security settings", async () => {
    state.notifications = [mention({ id: "n5", type: "password_reset_issued", channelId: null, messageId: null })];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: "Inbox, 1 unread" }));
    await user.click(screen.getByRole("button", { name: /grace made a password reset code for you/ }));
    expect(markNotificationRead).toHaveBeenCalledWith("n5");
    expect(screen.getByTestId("where")).toHaveTextContent("/settings/security");
  });
});

describe("inbox button", () => {
  it("counts unread replies, pings and DMs in the red badge, but not channels that only have new messages", () => {
    state.notifications = [mention(), mention({ id: "n2", type: "reply" }), mention({ id: "n3", read: true })];
    state.unreadDms = 3;
    renderInbox();
    // 2 unread pings + 3 unread DMs. The unread channel (general, 3 messages) adds nothing.
    expect(screen.getByRole("button", { name: "Inbox, 5 unread" })).toBeInTheDocument();
  });

  it("has no red badge when channels merely have new messages", () => {
    renderInbox(); // general has 3 unread messages, nothing else
    expect(screen.getByRole("button", { name: "Inbox" })).toBeInTheDocument();
  });

  it("has no badge when everything is read", () => {
    state.unread = {};
    renderInbox();
    expect(screen.getByRole("button", { name: "Inbox" })).toBeInTheDocument();
  });

  it("opens and closes with the button, Escape and an outside click", async () => {
    const user = userEvent.setup();
    renderInbox();
    const button = screen.getByRole("button", { name: /^Inbox/ });

    await user.click(button);
    expect(screen.getByRole("dialog", { name: "Inbox" })).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "true");
    await user.click(button);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(button);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(button);
    await user.click(screen.getByTestId("where"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("channels tab", () => {
  it("lists unread channels, leaving out muted and read ones", async () => {
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));

    const panel = screen.getByRole("dialog", { name: "Inbox" });
    expect(within(panel).getByText("general")).toBeInTheDocument();
    expect(within(panel).getByText("3 new")).toBeInTheDocument(); // plain text, not a red badge
    expect(within(panel).queryByText("random")).not.toBeInTheDocument();
    expect(within(panel).queryByText("muted-room")).not.toBeInTheDocument();
  });

  it("jumps to a channel, marks it read, or mutes it", async () => {
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));

    await user.click(screen.getByRole("button", { name: "Mark general as read" }));
    expect(markChannelRead).toHaveBeenCalledWith("c1");
    await user.click(screen.getByRole("button", { name: "Mute general" }));
    expect(muteChannel).toHaveBeenCalledWith({ channelId: "c1", muted: true });

    await user.click(screen.getByText("general"));
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard/channels/c1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when you are all caught up", async () => {
    state.unread = {};
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /Channels/ }));
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument();
  });

  it("marks everything read from the header, direct messages too", async () => {
    state.unreadDms = 1;
    state.conversations = [dm()];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("button", { name: "Mark everything as read" }));
    expect(markDm).toHaveBeenCalledWith("me", "dm1");
    expect(markAllChannelsRead).toHaveBeenCalled();
    expect(markAllNotificationsRead).toHaveBeenCalled();
  });
});

describe("for you", () => {
  it("shows who mentioned you and where, and opens it", async () => {
    state.notifications = [mention()];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /For you/ }));

    const row = screen.getByRole("button", { name: /grace mentioned you in #general/ });
    await user.click(row);

    expect(markNotificationRead).toHaveBeenCalledWith("n1");
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard/channels/c1");
    expect(screen.getByTestId("where")).toHaveAttribute("data-message", "m1");
  });

  it("lists replies to you next to mentions", async () => {
    state.notifications = [mention({ id: "n9", type: "reply" })];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /For you/ }));
    expect(screen.getByRole("button", { name: /grace replied to you in #general/ })).toBeInTheDocument();
  });

  it("does not mark an already-read mention again, and offers no check for it", async () => {
    state.notifications = [mention({ read: true })];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /For you/ }));

    expect(screen.queryByRole("button", { name: /Mark the mention/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /grace mentioned you/ }));
    expect(markNotificationRead).not.toHaveBeenCalled();
  });

  it("says so when nobody has mentioned you", async () => {
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /For you/ }));
    expect(screen.getByText("All quiet")).toBeInTheDocument();
  });
});


const message = (id: string, text: string, over: Record<string, unknown> = {}) => ({
  id,
  channelId: "c1",
  authorId: "u1",
  authorName: "grace",
  authorAvatarUrl: null,
  text,
  sentAt: new Date().toISOString(),
  attachments: [],
  ...over,
});

describe("unreads show what was said", () => {
  it("shows the category beside the channel, and the newest unread messages with who sent them", async () => {
    state.unread = { c1: 2 };
    state.recent = { c1: [message("m0", "older, already read"), message("m1", "the build is green"), message("m2", "deploying now")] };
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    const panel = within(screen.getByRole("dialog", { name: "Inbox" }));

    expect(panel.getByText("Text Channels")).toBeInTheDocument();
    const list = within(panel.getByRole("list", { name: "Unread messages" }));
    expect(list.getAllByText("grace")).toHaveLength(1); // two in a row share one name
    expect(list.getByText("the build is green")).toBeInTheDocument();
    expect(list.getByText("deploying now")).toBeInTheDocument();
    expect(list.queryByText("older, already read")).not.toBeInTheDocument();
  });

  it("folds a card up and opens it again, and opens the channel from a message", async () => {
    state.unread = { c1: 1 };
    state.recent = { c1: [message("m1", "the build is green")] };
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));

    expect(screen.getByText("the build is green")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide the unread messages in general" }));
    expect(screen.queryByText("the build is green")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show the unread messages in general" }));
    await user.click(screen.getByText("the build is green"));
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard/channels/c1");
  });

  it("opens only the first card to begin with", async () => {
    state.unread = { c1: 1, c2: 1 };
    state.recent = { c1: [message("m1", "first channel text")], c2: [message("m2", "second channel text", { channelId: "c2" })] };
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    expect(screen.getByText("first channel text")).toBeInTheDocument();
    expect(screen.queryByText("second channel text")).not.toBeInTheDocument();
  });

  it("counts what is not shown, and says an attachment was sent when there is no text", async () => {
    state.unread = { c1: 7 };
    state.recent = { c1: Array.from({ length: 7 }, (_, i) => message(`m${i}`, i === 6 ? "" : `line ${i}`, i === 6 ? { attachments: [{ url: "/a.png", filename: "a.png", type: "image/png" }] } : {})) };
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    expect(screen.getByRole("button", { name: "2 earlier" })).toBeInTheDocument();
    expect(screen.getByText("Sent an attachment")).toBeInTheDocument();
  });

  it("lists a conversation with unread messages: who, what they said, and marks it read", async () => {
    state.unread = {};
    state.unreadDms = 2;
    state.conversations = [dm()];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));

    expect(screen.getByText("are you coming tonight?")).toBeInTheDocument();
    expect(screen.getByText(/sent you 2 messages/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark the conversation with grace as read" }));
    expect(markDm).toHaveBeenCalledWith("me", "dm1");
    await user.click(screen.getByText("are you coming tonight?"));
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard/dms/dm1");
    // Someone from another server is addressed with it.
    expect(screen.getByTestId("where")).toHaveAttribute("data-search", "?peer=grace%40reef.example");
  });
});

describe("mentions show what was said", () => {
  it("shows the message, who sent it and the channel", async () => {
    state.notifications = [mention({ preview: { text: "hey @ada, can you review this?", hasAttachments: false, deleted: false } })];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /For you/ }));

    const row = within(screen.getByRole("button", { name: /grace mentioned you in #general/ }));
    expect(row.getByText("hey @ada, can you review this?")).toBeInTheDocument();
    expect(row.getByText("grace")).toBeInTheDocument();
  });

  it("says when the message was deleted or was only a file", async () => {
    state.notifications = [
      mention({ id: "n1", preview: { text: "", hasAttachments: false, deleted: true } }),
      mention({ id: "n2", type: "reply", preview: { text: "", hasAttachments: true, deleted: false } }),
    ];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("tab", { name: /For you/ }));
    expect(screen.getByText("The message was deleted.")).toBeInTheDocument();
    expect(screen.getByText("Sent an attachment")).toBeInTheDocument();
  });
});

describe("friend requests", () => {
  const request: Friend = { friendshipId: "f1", userId: "u9", username: "linus", host: "reef.example", avatarUrl: null, status: "online", since: null };

  it("counts them, looks for new ones when opened, and answers them in place", async () => {
    state.requests = [request];
    const user = userEvent.setup();
    renderInbox();
    await user.click(screen.getByRole("button", { name: "Inbox, 1 unread" }));
    expect(refetchRequests).toHaveBeenCalled();
    expect(screen.getByText("@reef.example")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept linus" }));
    expect(acceptRequest).toHaveBeenCalledWith("f1", expect.anything());
    await user.click(screen.getByRole("button", { name: "Decline linus" }));
    expect(declineRequest).toHaveBeenCalledWith("f1", expect.anything());
  });
});

describe("inbox options", () => {
  const openOptions = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: /^Inbox/ }));
    await user.click(screen.getByRole("button", { name: "Inbox options" }));
  };

  it("leaves a kind out of the red badge, and remembers it", async () => {
    state.notifications = [mention()];
    const user = userEvent.setup();
    const { unmount } = renderInbox();
    await openOptions(user);
    await user.click(screen.getByRole("switch", { name: "Mentions and replies" }));
    unmount();
    resetInboxOptions();
    renderInbox();
    expect(screen.getByRole("button", { name: "Inbox" })).toBeInTheDocument();
  });

  it("hides previews and earlier mentions, and shows muted channels", async () => {
    state.notifications = [mention({ preview: { text: "secret plan", hasAttachments: false, deleted: false } }), mention({ id: "n2", type: "reply", read: true })];
    state.recent = { c1: [message("m1", "the build is green")] };
    const user = userEvent.setup();
    renderInbox();
    await openOptions(user);
    for (const name of ["Message previews", "Earlier mentions and replies", "Muted channels"]) await user.click(screen.getByRole("switch", { name }));
    await user.click(screen.getByRole("button", { name: "Back to the inbox" }));

    expect(screen.getByRole("button", { name: /grace mentioned you/ })).toBeInTheDocument();
    expect(screen.queryByText("secret plan")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /grace replied/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Channels/ }));
    expect(screen.getByText("muted-room")).toBeInTheDocument();
    expect(screen.queryByText("the build is green")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Unmute muted-room" }));
    expect(muteChannel).toHaveBeenCalledWith({ channelId: "c3", muted: false });
  });
});
