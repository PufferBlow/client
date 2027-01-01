import { describe, expect, it } from "vitest";
import { boundsAt, clampSize, DEFAULT_SPOT, EDGE, parseSpot, spotOf } from "./overlay";

const area = { x: 1920, y: 0, width: 1920, height: 1040 };

describe("where the overlay sits", () => {
  it("keeps to the edge it was put against as people come and go", () => {
    const right = { x: 1, y: 1 };
    for (const size of [{ width: 200, height: 40 }, { width: 240, height: 300 }]) {
      const at = boundsAt(right, size, area);
      expect([at.x + at.width, at.y + at.height]).toEqual([3840 - EDGE, 1040 - EDGE]);
    }
  });

  it("finds the same spot again after a drag, and pulls one outside back in", () => {
    const dragged = { x: 2500, y: 400, width: 260, height: 200 };
    expect(boundsAt(spotOf(dragged, area), dragged, area)).toEqual(dragged);
    expect(spotOf({ ...dragged, x: 1700, y: 2000 }, area)).toEqual({ x: 0, y: 1 });
    expect(spotOf({ ...dragged, x: 3840 - EDGE - 260 - 10 }, area).x).toBe(1);
  });

  it("starts at the default for a missing or damaged file", () => {
    for (const raw of [null, "nope", "null", '{"x":3,"y":0}', '{"x":0.5}']) expect(parseSpot(raw)).toEqual(DEFAULT_SPOT);
    expect(parseSpot('{"x":1,"y":0.5,"display":7}')).toEqual({ x: 1, y: 0.5, display: 7 });
  });

  it("never grows past the screen or below a pixel", () => {
    expect(clampSize(99999, 99999, area)).toEqual({ width: 1920 - 2 * EDGE, height: 1040 - 2 * EDGE });
    expect(clampSize(0, "tall", area)).toEqual({ width: 1, height: 1 });
    expect(clampSize(200.2, 80, area)).toEqual({ width: 201, height: 80 });
  });
});
