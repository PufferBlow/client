import { afterEach, describe, expect, it } from "vitest";
import type { Conversation } from "./api";
import { keepForLabel } from "./disappearing";
import { arrange, closeConversation, pinConversation, readShelf, reopenConversation } from "./shelf";

const conversation = (id: string, lastMessageAt = "2030-01-01T10:00:00Z"): Conversation => ({
  id,
  peerUserId: `u-${id}`,
  peerUsername: id,
  peerHost: "",
  peerAvatarUrl: null,
  peerStatus: "online",
  lastMessageAt,
  lastMessagePreview: "",
  lastMessageSenderIsMe: false,
});
const [a, b, c] = [conversation("a"), conversation("b"), conversation("c")];
const shown = (list = [a, b, c], me = "me") => {
  const { pinned, others } = arrange(list, readShelf(me));
  return [pinned.map((x) => x.id), others.map((x) => x.id)];
};

afterEach(() => localStorage.clear());

describe("the conversation list", () => {
  it("keeps pinned conversations on top, in the order they were pinned", () => {
    pinConversation("me", "c", true);
    pinConversation("me", "b", true);
    expect(shown()).toEqual([["c", "b"], ["a"]]);
    pinConversation("me", "c", false);
    expect(shown()).toEqual([["b"], ["a", "c"]]);
  });

  it("leaves out a closed conversation until something new is said in it", () => {
    pinConversation("me", "a", true);
    closeConversation("me", a);
    expect(shown()).toEqual([[], ["b", "c"]]);
    expect(shown([conversation("a", "2030-01-01T10:00:01Z"), b])).toEqual([[], ["a", "b"]]);
  });

  it("puts a closed conversation back when it is opened", () => {
    closeConversation("me", a);
    reopenConversation("me", "a");
    expect(shown()).toEqual([[], ["a", "b", "c"]]);
  });

  it("is kept per account, and survives an unreadable save", () => {
    closeConversation("me", a);
    expect(shown(undefined, "other")).toEqual([[], ["a", "b", "c"]]);
    localStorage.setItem("pb_dm_shelf:me", "{nope");
    expect(shown()).toEqual([[], ["a", "b", "c"]]);
  });
});

it("says how long messages stay", () => {
  expect([null, 3_600, 86_400, 172_800, 7_200, 60].map(keepForLabel)).toEqual(["Forever", "1 hour", "1 day", "2 days", "2 hours", "1 minute"]);
});
