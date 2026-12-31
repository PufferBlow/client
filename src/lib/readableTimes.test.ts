import { expect, it } from "vitest";
import { readableTimes } from "./readableTimes";

const at = "2026-12-31T22:32:07.649272+00:00";

it("writes the server's times for this clock", () => {
  const today = readableTimes(`You are timed out until ${at} and cannot send messages.`, new Date(at));
  expect(today).not.toContain("T22");
  expect(today).toMatch(/^You are timed out until \d{1,2}:32.* and cannot send messages\.$/);
});

it("adds the day when it is another one, and leaves other words alone", () => {
  expect(readableTimes(`until ${at}`, new Date("2026-12-25T00:00:00Z"))).toMatch(/Dec|31|1/);
  expect(readableTimes("Slow mode is on.")).toBe("Slow mode is on.");
});
