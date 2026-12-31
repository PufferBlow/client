import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Message } from "../../features/messages/types";
import { canMentionEveryone } from "../../features/users/roles";
import { ChannelTagsContext, taggable } from "../../lib/channelTags";
import { MentionDirectoryContext, type MentionDirectory } from "../../lib/mentions";
import { ProfileCardContext } from "../profile/profileCardContext";
import { MessageItem } from "./MessageItem";

const message = (text: string, authorId = "u-other"): Message => ({
  id: "m1",
  channelId: "c1",
  authorId,
  authorName: "grace",
  authorAvatarUrl: null,
  text,
  sentAt: "2030-01-01T12:30:00Z",
  attachments: [],
  reactions: [],
  editCount: 0,
  editedAt: null,
});

const directory: MentionDirectory = { me: new Set(["ada"]), known: new Map([["ada", { id: "me", name: "ada" }], ["linus", { id: "u-linus", name: "linus" }], ["fedi_lena_eed6e28d7e", { id: "u-lena", name: "lena" }], ["lena@reef.example", { id: "u-lena", name: "lena" }], ["far", { name: "far" }]]) };

const renderMessage = (text: string, authorId?: string) =>
  render(
    <MentionDirectoryContext.Provider value={directory}>
      <MessageItem message={message(text, authorId)} myUserId="me" onEdit={vi.fn()} onToggleReaction={vi.fn()} />
    </MentionDirectoryContext.Provider>,
  );

describe("mentions in a message", () => {
  it("highlight people who exist and leave other @words as text", () => {
    renderMessage("hey @linus and @nobody");
    expect(screen.getByText("@linus")).toHaveClass("bg-text/10");
    expect(screen.getByText(/@nobody/)).not.toHaveClass("bg-text/10");
  });

  it("call someone from another server by their name, however the mention was written", () => {
    renderMessage("@lena@reef.example and @fedi_lena_eed6e28d7e, not @lena@else.example");
    expect(screen.getAllByText("@lena")).toHaveLength(2);
    expect(screen.getByText(/@lena@else\.example/)).toBeInTheDocument();
  });

  it("highlight @everyone", () => {
    renderMessage("@everyone standup");
    expect(screen.getByText("@everyone")).toHaveClass("bg-text");
  });

  it("open the person's card when pressed, and can't be selected as text", async () => {
    const open = vi.fn();
    render(
      <ProfileCardContext.Provider value={{ open, openFull: vi.fn(), close: vi.fn() }}>
        <MentionDirectoryContext.Provider value={directory}>
          <MessageItem message={message("@everyone meet @lena@reef.example and @far")} myUserId="me" onEdit={vi.fn()} onToggleReaction={vi.fn()} />
        </MentionDirectoryContext.Provider>
      </ProfileCardContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "@lena" }));
    expect(open).toHaveBeenCalledWith("u-lena", expect.anything());
    // Nobody in particular, and someone without a profile here: nothing to open.
    for (const name of ["@everyone", "@far"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      await userEvent.click(screen.getByText(name));
    }
    expect(open).toHaveBeenCalledTimes(1);
    for (const name of ["@lena", "@everyone", "@far"]) expect(screen.getByText(name)).toHaveClass("select-none");
  });

  it("pick out the whole row when you are mentioned", () => {
    const { container } = renderMessage("hi @ada");
    expect(container.querySelector("article")).toHaveClass("shadow-[inset_3px_0_0_var(--color-text)]");
  });

  it("do not pick out the row for a mention of someone else, or your own mention of yourself", () => {
    const other = renderMessage("hi @linus");
    expect(other.container.querySelector("article")).not.toHaveClass("shadow-[inset_3px_0_0_var(--color-text)]");
    other.unmount();

    const self = renderMessage("note to @ada", "me");
    expect(self.container.querySelector("article")).not.toHaveClass("shadow-[inset_3px_0_0_var(--color-text)]");
  });
});

describe("who may use @everyone", () => {
  it("is the owner and anyone with the moderation privilege", () => {
    expect(canMentionEveryone({ roles_ids: ["owner"] })).toBe(true);
    expect(canMentionEveryone({ roles_ids: ["moderator"], resolved_privileges: ["send_messages", "moderate_content"] })).toBe(true);
    expect(canMentionEveryone({ roles_ids: ["user"], resolved_privileges: ["send_messages"] })).toBe(false);
    expect(canMentionEveryone(undefined)).toBe(false);
  });
});

describe("an author's picture in a message", () => {
  it("is their current one from the directory, not the one the message was sent with", () => {
    const { container } = render(
      <MentionDirectoryContext.Provider value={{ ...directory, avatars: new Map([["u1", "http://x.test/pb-avatar-wink-sky.svg"]]) }}>
        <MessageItem message={{ ...message("hi", "u1"), authorAvatarUrl: "/assets/avatars/old.svg" }} myUserId="me" onEdit={vi.fn()} onToggleReaction={vi.fn()} />
      </MentionDirectoryContext.Provider>,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toContain("pb-avatar-wink-sky.svg");
  });
});

describe("editing a message that tags a channel", () => {
  it("shows the name, and saves the id", async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined);
    const [general, staff] = ["general", "staff"].map((name) => taggable({ channel_id: `id-${name}`, channel_name: name, channel_type: "text", is_private: false }));
    render(
      <ChannelTagsContext.Provider value={{ read: ({ id }) => (id === general!.id ? { status: "seen", channel: general! } : { status: "hidden" }), want: vi.fn(), open: vi.fn() }}>
        <MentionDirectoryContext.Provider value={{ ...directory, taggable: [general!, staff!] }}>
          <MessageItem message={message("see <#id-general> and <#id-hidden>", "me")} myUserId="me" editing onEditingChange={vi.fn()} onEdit={onEdit} onToggleReaction={vi.fn()} />
        </MentionDirectoryContext.Provider>
      </ChannelTagsContext.Provider>,
    );
    const field = screen.getByLabelText("Edit message");
    expect(field).toHaveValue("see #general and <#id-hidden>");
    await userEvent.type(field, " #staff{Enter}");
    expect(onEdit).toHaveBeenCalledWith("m1", "see <#id-general> and <#id-hidden> <#id-staff>");
  });
});
