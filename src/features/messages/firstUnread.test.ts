import { describe, expect, it } from "vitest";
import { firstMessageAfter, firstUnreadOf } from "./firstUnread";
import type { Message } from "./types";

const msg = (id: string, authorId = "bob", sentAt = "2030-01-01T10:00:00Z"): Message => ({
  id,
  channelId: "c1",
  authorId,
  authorName: authorId,
  authorAvatarUrl: null,
  text: id,
  sentAt,
  attachments: [],
  reactions: [],
  editCount: 0,
  editedAt: null,
});

describe("firstUnreadOf", () => {
  it("counts back over other people's messages only", () => {
    expect(firstUnreadOf([msg("a"), msg("b"), msg("c", "me"), msg("d")], 2, "d", "me")).toBe("b");
  });

  it("stays put when messages arrive after the channel was opened, or older ones load", () => {
    const opened = [msg("b"), msg("c")];
    expect(firstUnreadOf(opened, 1, "c", "me")).toBe("c");
    expect(firstUnreadOf([msg("a"), ...opened, msg("d")], 1, "c", "me")).toBe("c");
  });

  it("is nothing when all is read, or the first unread message is not loaded yet", () => {
    expect(firstUnreadOf([msg("a")], 0, "a", "me")).toBeUndefined();
    expect(firstUnreadOf([msg("a"), msg("b")], 5, "b", "me")).toBeUndefined();
  });
});

describe("firstMessageAfter", () => {
  it("skips your own messages and what was sent before", () => {
    const list = [msg("a", "bob", "2030-01-01T09:00:00Z"), msg("b", "me", "2030-01-01T11:00:00Z"), msg("c", "bob", "2030-01-01T12:00:00Z")];
    expect(firstMessageAfter(list, "2030-01-01T10:00:00Z", "me")).toBe("c");
    expect(firstMessageAfter(list, "2030-01-01T13:00:00Z", "me")).toBeUndefined();
  });
});
