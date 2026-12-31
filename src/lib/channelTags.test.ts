import { describe, expect, it } from "vitest";
import { channelTagAt, decodeTags, encodeTags, findTagQuery, matchTaggables, taggable, type ChannelTags } from "./channelTags";
import { parseInline, toPlainText } from "./markdown";

const channel = (id: string, name: string) => ({ channel_id: id, channel_name: name, channel_type: "text" as const, is_private: false });
const here = [taggable(channel("c1", "general")), taggable(channel("c2", "general-chat")), taggable(channel("c3", "Off topic"))];
const reef = { host: "reef.example:7575", name: "Reef" };
const there = [taggable(channel("c1", "general"), reef)];

const read: ChannelTags["read"] = ({ id, host }) => {
  if (host && host !== reef.host) return { status: "hidden" };
  const found = here.find((c) => c.id === id);
  return found ? { status: "seen", channel: found } : { status: "hidden" };
};

describe("encodeTags", () => {
  it("sends the id of the channel named, taking the longest name that fits", () => {
    expect(encodeTags("see #general, #general-chat and #off topic.", here)).toBe("see <#c1>, <#c2> and <#c3>.");
    expect(encodeTags("**#general** (#General)", here)).toBe("**<#c1>** (<#c1>)");
  });

  it("leaves everything else as typed", () => {
    for (const text of ["#generally", "a#general", "##general", "# general", "#general@else.example", "#nope", "`#general`", "```\n#general\n```", "https://x.test/#general"]) {
      expect(encodeTags(text, here)).toBe(text);
    }
  });

  it("says which server in a direct message", () => {
    expect(encodeTags("#general@reef.example:7575!", there)).toBe("<#c1@reef.example:7575>!");
    expect(encodeTags("#general", there)).toBe("#general");
  });
});

describe("decodeTags", () => {
  it("turns into names what the reader can see, and back again", () => {
    const sent = "<#c1> and <#c2@reef.example:7575> but not <#zz>";
    const { text, written } = decodeTags(sent, read);
    expect(text).toBe("#general and #general-chat@reef.example:7575 but not <#zz>");
    expect(encodeTags(text, written)).toBe(sent);
  });
});

describe("tags in the markdown parser", () => {
  it("makes a channel node, but not in code or inside a link", () => {
    expect(parseInline("go to <#c1@Reef.example>.")).toEqual([
      { type: "text", value: "go to " },
      { type: "channel", tag: { id: "c1", host: "reef.example" } },
      { type: "text", value: "." },
    ]);
    expect(parseInline("`<#c1>`")).toEqual([{ type: "code", value: "<#c1>" }]);
    expect(parseInline("[<#c1>](https://x.test)")[0]).toMatchObject({ type: "link", children: [{ type: "text", value: "<#c1>" }] });
    expect(channelTagAt("<#>", 0)).toBeNull();
  });

  it("reads as a name in previews only where the reader may know it", () => {
    expect(toPlainText("in <#c1>, <#zz>", read)).toBe("in #general, #no-access");
    expect(toPlainText("in <#c1>")).toBe("in #channel");
    expect(toPlainText("cut off <#3f2a-11…", read)).toBe("cut off #…");
  });
});

describe("the channel being typed", () => {
  it("starts at a # that begins a word", () => {
    expect(findTagQuery("go #gen", 7)).toEqual({ start: 3, query: "gen" });
    expect(findTagQuery("#", 1)).toEqual({ start: 0, query: "" });
    expect(findTagQuery("a#gen", 5)).toBeNull();
    expect(findTagQuery("# gen", 5)).toBeNull();
  });

  it("matches by name, those starting with it first, and by server", () => {
    expect(matchTaggables(here, "top").map((c) => c.name)).toEqual(["Off topic"]);
    expect(matchTaggables([...here, ...there], "reef").map((c) => c.server)).toEqual(["Reef"]);
  });
});
