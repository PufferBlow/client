import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Message } from "../../features/messages/types";
import type * as DmsApi from "../../features/dms/api";
import { galleryRows } from "../../lib/files";
import { MessageItem } from "./MessageItem";

const forwardMessage = vi.fn();
vi.mock("../../features/dms/api", async (importOriginal) => ({
  ...(await importOriginal<typeof DmsApi>()),
  forwardMessage: (...args: unknown[]) => forwardMessage(...args),
}));
vi.mock("../../features/dms/crypto/session", async (importOriginal) => ({ ...(await importOriginal<object>()), sealerFor: () => Promise.resolve(null) }));
vi.mock("../../features/dms/hooks", () => ({
  useConversations: () => ({
    isPending: false,
    error: null,
    data: [
      { id: "d1", peerUserId: "u1", peerUsername: "ann", peerHost: "home.example", peerAvatarUrl: null },
      { id: "d2", peerUserId: "u2", peerUsername: "bob", peerHost: "far.example", peerAvatarUrl: null },
    ],
  }),
}));
vi.mock("../../features/channels/hooks", () => ({
  useChannels: () => ({
    data: [
      { channel_id: "c1", channel_name: "general", channel_type: "text", is_private: false, created_at: "" },
      { channel_id: "c2", channel_name: "lounge", channel_type: "voice", is_private: false, created_at: "" },
    ],
  }),
}));
vi.mock("../../features/users/hooks", () => ({ useMyProfile: () => ({ data: { user_id: "me", origin_server: "home.example" } }), useUsers: () => ({ data: [] }), userKeys: { profile: ["profile"] } }));
vi.mock("../../features/server/hooks", () => ({ useServerInfo: () => ({ data: undefined }) }));

const image = (n: number) => ({ url: `https://cdn.example/${n}.png`, filename: `pic${n}.png`, type: "image/png" });
const video = { url: "https://cdn.example/clip.mp4", filename: "clip.mp4", type: "video/mp4" };

const message = (attachments: Message["attachments"]): Message => ({
  id: "m1",
  channelId: "c1",
  authorId: "u-other",
  authorName: "grace",
  authorAvatarUrl: null,
  text: "",
  sentAt: "2030-01-01T12:30:00Z",
  attachments,
  reactions: [],
  editCount: 0,
  editedAt: null,
});

const renderItem = (attachments: Message["attachments"]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MessageItem message={message(attachments)} myUserId="me" onEdit={vi.fn()} onToggleReaction={vi.fn()} />
    </QueryClientProvider>,
  );

afterEach(() => {
  vi.unstubAllGlobals();
  forwardMessage.mockReset();
});

describe("galleryRows", () => {
  it("splits tiles into Discord-style rows", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 10].map(galleryRows)).toEqual([[1], [2], [1, 2], [2, 2], [2, 3], [3, 3], [1, 3, 3], [1, 3, 3, 3]]);
    expect(galleryRows(0)).toEqual([]);
  });
});

describe("attachment viewer", () => {
  it("opens an image full screen and closes again", async () => {
    const user = userEvent.setup();
    renderItem([image(1)]);

    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    const viewer = screen.getByRole("dialog", { name: "Viewing pic1.png" });
    expect(within(viewer).getByRole("img", { name: "pic1.png" })).toBeInTheDocument();
    for (const name of ["Zoom in", "Zoom out", "Forward", "Download", "Close"]) {
      expect(within(viewer).getByRole("button", { name })).toBeInTheDocument();
    }

    await user.click(within(viewer).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("zooms an image within its limits", async () => {
    const user = userEvent.setup();
    renderItem([image(1)]);
    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    const viewer = screen.getByRole("dialog");

    expect(within(viewer).getByRole("button", { name: "Zoom out" })).toBeDisabled();
    await user.click(within(viewer).getByRole("button", { name: "Zoom in" }));
    expect(within(viewer).getByRole("img", { name: "pic1.png" }).style.transform).toContain("scale(1.5)");
    expect(within(viewer).getByRole("button", { name: "Zoom out" })).toBeEnabled();
  });

  it("opens a video with controls and no zoom", async () => {
    const user = userEvent.setup();
    renderItem([video]);
    await user.click(screen.getByRole("button", { name: "Open clip.mp4" }));

    const viewer = screen.getByRole("dialog", { name: "Viewing clip.mp4" });
    expect(viewer.querySelector("video")).not.toHaveAttribute("controls"); // the app's own, not the browser's
    for (const name of ["Play", "Mute", "Full screen"]) expect(within(viewer).getByRole("button", { name })).toBeInTheDocument();
    expect(within(viewer).getByRole("slider", { name: "Seek" })).toBeInTheDocument();
    expect(within(viewer).queryByRole("button", { name: "Zoom in" })).not.toBeInTheDocument();
    expect(within(viewer).getByRole("button", { name: "Download" })).toBeInTheDocument();
  });

  it("plays, mutes and changes speed from the player's own controls and keys", async () => {
    const user = userEvent.setup();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    renderItem([video]);
    await user.click(screen.getByRole("button", { name: "Open clip.mp4" }));
    const viewer = screen.getByRole("dialog", { name: "Viewing clip.mp4" });
    const player = viewer.querySelector("video")!;

    await user.click(within(viewer).getByRole("button", { name: "Play" }));
    expect(play).toHaveBeenCalledTimes(1);
    await user.keyboard("k");
    expect(play).toHaveBeenCalledTimes(2);
    await user.keyboard("m");
    expect(player.muted).toBe(true);
    await user.click(within(viewer).getByRole("button", { name: "Unmute" }));
    expect(player.muted).toBe(false);
    await user.click(within(viewer).getByRole("button", { name: /^Speed/ }));
    expect(player.playbackRate).toBe(1.25);
    play.mockRestore();
  });

  it("zooms on a click and back out on the next, but not after a drag", async () => {
    const user = userEvent.setup();
    renderItem([image(1)]);
    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    const picture = within(screen.getByRole("dialog")).getByRole("img", { name: "pic1.png" });

    fireEvent.pointerDown(picture, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(picture, { clientX: 10, clientY: 10 });
    expect(picture.style.transform).toContain("scale(2.5)");
    fireEvent.pointerDown(picture, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(picture, { clientX: 60, clientY: 10 });
    fireEvent.pointerUp(picture, { clientX: 60, clientY: 10 });
    expect(picture.style.transform).toContain("scale(2.5)");
    fireEvent.pointerDown(picture, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(picture, { clientX: 10, clientY: 10 });
    expect(picture.style.transform).toContain("scale(1)");
  });

  it("says when an image cannot be loaded", async () => {
    const user = userEvent.setup();
    renderItem([image(1)]);
    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    fireEvent.error(within(screen.getByRole("dialog")).getByRole("img", { name: "pic1.png" }));
    expect(screen.getByText("Couldn't load pic1.png.")).toBeInTheDocument();
  });

  it("steps through several attachments with the arrows and the keyboard", async () => {
    const user = userEvent.setup();
    renderItem([image(1), image(2), image(3)]);
    await user.click(screen.getByRole("button", { name: "Open pic2.png" }));

    const viewer = screen.getByRole("dialog", { name: "Viewing pic2.png" });
    await user.click(within(viewer).getByRole("button", { name: "Next" }));
    expect(screen.getByRole("dialog", { name: "Viewing pic3.png" })).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog", { name: "Viewing pic1.png" })).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Show pic2.png" }));
    expect(screen.getByRole("dialog", { name: "Viewing pic2.png" })).toBeInTheDocument();
  });

  it("reveals a spoiler before it can be opened", async () => {
    const user = userEvent.setup();
    renderItem([{ ...image(1), filename: "SPOILER_pic1.png" }]);

    await user.click(screen.getByRole("button", { name: "Spoiler attachment pic1.png, select to reveal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    expect(screen.getByRole("dialog", { name: "Viewing pic1.png" })).toBeInTheDocument();
  });

  it("forwards the message it belongs to", async () => {
    const user = userEvent.setup();
    forwardMessage.mockResolvedValue({ conversationId: "dm-9" });
    renderItem([image(1)]);
    await user.click(screen.getByRole("button", { name: "Open pic1.png" }));
    await user.click(screen.getByRole("button", { name: "Forward" }));

    const dialog = screen.getByRole("dialog", { name: "Forward message" });
    await user.click(within(dialog).getByRole("option", { name: /ann/ }));
    await user.click(within(dialog).getByRole("button", { name: "Forward" }));

    await waitFor(() => expect(forwardMessage).toHaveBeenCalledWith("m1", { peer: "ann" }));
    expect(await screen.findByText("Forwarded to ann.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Forward message" })).not.toBeInTheDocument();
  });
});

describe("forwarded messages", () => {
  it("are marked as forwarded without saying where from", () => {
    render(
      <MessageItem
        message={{ ...message([]), text: "look at this", forwarded: true }}
        myUserId="me"
        onEdit={vi.fn()}
        onToggleReaction={vi.fn()}
      />,
    );
    expect(screen.getByText("Forwarded")).toBeInTheDocument();
    expect(screen.getByText("look at this")).toBeInTheDocument();
  });

  it("have no label otherwise", () => {
    render(<MessageItem message={{ ...message([]), text: "plain" }} myUserId="me" onEdit={vi.fn()} onToggleReaction={vi.fn()} />);
    expect(screen.queryByText("Forwarded")).not.toBeInTheDocument();
  });
});
