import { describe, expect, it } from "vitest";
import { linkInArguments, routeForLink } from "./deepLink";

describe("routeForLink", () => {
  it("opens channels, conversations and pages", () => {
    expect(routeForLink("pufferblow://channels/abc-1")).toBe("/dashboard/channels/abc-1");
    expect(routeForLink("pufferblow://dms/c1?peer=ada%40other.host&x=1")).toBe("/dashboard/dms/c1?peer=ada%40other.host");
    expect(routeForLink("pufferblow://friends/")).toBe("/dashboard/friends");
    expect(routeForLink("pufferblow://settings/desktop")).toBe("/settings/desktop");
  });

  it.each(["https://channels/a", "pufferblow://control-panel", "pufferblow://channels/../settings/x", "pufferblow://channels/a/b", "nonsense"])(
    "refuses %s",
    (link) => expect(routeForLink(link)).toBeNull(),
  );

  it("finds the link among launch arguments", () => {
    expect(linkInArguments(["electron.exe", ".", "pufferblow://friends"])).toBe("pufferblow://friends");
    expect(linkInArguments(["electron.exe"])).toBeUndefined();
  });
});
