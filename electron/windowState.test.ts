import { describe, expect, it } from "vitest";
import { DEFAULT_WINDOW, parseWindowState } from "./windowState";

const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];
const saved = (state: object) => JSON.stringify(state);

describe("parseWindowState", () => {
  it("opens with the default size when nothing usable is saved", () => {
    expect(parseWindowState(null, screens)).toEqual(DEFAULT_WINDOW);
    expect(parseWindowState("not json", screens)).toEqual(DEFAULT_WINDOW);
    expect(parseWindowState("null", screens)).toEqual(DEFAULT_WINDOW);
  });

  it("restores the size, position and maximized state", () => {
    const state = { x: 100, y: 50, width: 1100, height: 700, maximized: true };
    expect(parseWindowState(saved(state), screens)).toEqual(state);
  });

  it("drops the position of a window left on a screen that is gone", () => {
    const state = parseWindowState(saved({ x: 2500, y: 100, width: 1100, height: 700 }), screens);
    expect(state).toEqual({ width: 1100, height: 700, maximized: false });
  });

  it("drops a position whose title bar is above the screen", () => {
    expect(parseWindowState(saved({ x: 100, y: -200, width: 1100, height: 700 }), screens).x).toBeUndefined();
  });

  it("keeps a window placed on a second screen", () => {
    const two = [...screens, { x: -1280, y: 0, width: 1280, height: 984 }];
    expect(parseWindowState(saved({ x: -1200, y: 20, width: 1000, height: 700 }), two).x).toBe(-1200);
  });

  it("never restores a window smaller than the minimum", () => {
    const state = parseWindowState(saved({ width: 10, height: 10 }), screens);
    expect(state).toMatchObject({ width: 900, height: 600 });
  });
});
