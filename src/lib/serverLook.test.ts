import { describe, expect, it } from "vitest";
import { serverPictures } from "../features/server/look";
import { identity, spaceIconStyle } from "@pufferblow/spines";
import { bannerBackground, lookChanges, memberLine, randomLook, serverLookOf } from "./serverLook";

describe("serverLookOf", () => {
  it("is what the address gives when the owner chose nothing", () => {
    const look = serverLookOf("lanes.gg");
    expect(look.tone).toBe(identity("lanes.gg").tone);
    expect(look.bannerPattern).toBe(identity("lanes.gg").pattern);
    expect(look.icon.iconStyle).toBe(spaceIconStyle("lanes.gg"));
  });

  it("takes each choice the owner made and leaves the rest derived", () => {
    const look = serverLookOf("lanes.gg", { icon_style: "bubble", tone: "violet", banner_pattern: null });
    expect(look.icon.iconStyle).toBe("bubble");
    expect(look.tone).toBe("violet");
    expect(look.bannerPattern).toBe(identity("lanes.gg").pattern);
  });

  it("draws two colours as a gradient, and the second colour never equals the first", () => {
    const look = serverLookOf("lanes.gg", { banner_pattern: "duo", tone: "sky" });
    expect(look.tone2).not.toBe(look.tone);
    expect(look.banner()).toContain("linear-gradient");
  });
});

describe("the whole look", () => {
  it("runs the colour into the second one under any pattern", () => {
    const banner = serverLookOf("lanes.gg", { tone: "rose", tone2: "sage", banner_pattern: "bubbles", banner_fill: "gradient" }).banner();
    expect(banner).toMatch(/bubbles/);
    expect(banner).toContain("linear-gradient(120deg, #e59ac0 0%, #9fcf8a 100%)");
  });

  it("never mixes more than a quarter or so of the colour into the channel list, so its text stays readable", () => {
    expect(serverLookOf("lanes.gg").sidebar).toEqual({});
    for (const theme of ["tinted", "duo"] as const) {
      const percents = [...JSON.stringify(serverLookOf("lanes.gg", { theme }).sidebar).matchAll(/ (\d+)%, #1/g)].map((m) => Number(m[1]));
      expect(percents.length).toBeGreaterThan(2);
      expect(Math.max(...percents)).toBeLessThanOrEqual(26);
    }
  });

  it("draws something for names from a newer server", () => {
    const look = serverLookOf("lanes.gg", { tone: "neon" as never, banner_pattern: "aurora" as never });
    expect(look.hex).toMatch(/^#/);
    expect(look.banner()).toBe(look.hex);
  });

  it("keeps the chosen part of an uploaded banner in view", () => {
    expect(bannerBackground(serverLookOf("lanes.gg", { banner_focus: "top" }), "http://x.test/b.png")).toBe('url("http://x.test/b.png") center top / cover');
  });

  it("sends only what differs, counting unset and null as the same", () => {
    expect(lookChanges({ tone: "sky", theme: null }, { tone: "rose", theme: undefined, banner_height: "tall" })).toEqual({ tone: "rose", banner_height: "tall" });
    expect(lookChanges({ tone: "sky" }, { tone: null })).toEqual({ tone: null });
  });

  it("surprises with two different colours and leaves the layout alone", () => {
    for (const n of [0, 0.3, 0.6, 0.999]) {
      const look = randomLook({ banner_height: "tall", name_font: "barlow" }, () => n);
      expect(look.tone).not.toBe(look.tone2);
      expect(look).toMatchObject({ banner_height: "tall", name_font: "barlow" });
    }
  });

  it("says who is there, leaving out what the server does not tell", () => {
    expect(memberLine({ online_members: 3, members_count: 1 })).toBe("3 online · 1 member");
    expect(memberLine({ online_members: null, members_count: 12 })).toBe("12 members");
    expect(memberLine(undefined)).toBe("");
  });
});

describe("serverPictures", () => {
  it("counts only uploads as pictures, not the default art the server also hosts", () => {
    const art = { avatar_url: "http://x.test/assets/avatars/a.svg", banner_url: "http://x.test/assets/banners/b.svg" };
    expect(serverPictures({ ...art, avatar_kind: "identicon", banner_kind: "default" })).toEqual({ avatar: null, banner: null });
    expect(serverPictures({ ...art, avatar_kind: "image", banner_kind: "solid" })).toEqual({ avatar: "http://x.test/assets/avatars/a.svg", banner: null });
  });

  it("takes an older instance, which does not say what kind it is, at its word", () => {
    expect(serverPictures({ avatar_url: "http://x.test/a.png", banner_url: null }).avatar).toBe("http://x.test/a.png");
  });
});
