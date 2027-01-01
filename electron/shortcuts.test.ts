import { describe, expect, it } from "vitest";
import { isShortcut, shortcutFrom, shortcutText, type KeyPress } from "./shortcuts";

const press = (key: string, code: string, held: Partial<KeyPress> = {}): KeyPress => ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });

describe("shortcuts that work in every program", () => {
  it("refuses keys that would stop someone from typing", () => {
    expect(["", "F8", "CommandOrControl+Shift+M", "Alt+num1", "Shift+F1"].map(isShortcut)).toEqual([true, true, true, true, true]);
    expect(["M", "Shift+M", "Space", "Alt+", "Alt", "Alt+Alt+M", "Hyper+M", "Alt+Enter"].map(isShortcut)).toEqual(Array(8).fill(false));
  });

  it("reads a key press", () => {
    expect(shortcutFrom(press("M", "KeyM", { ctrlKey: true, shiftKey: true }), "win32")).toBe("CommandOrControl+Shift+M");
    expect(shortcutFrom(press("!", "Digit1", { ctrlKey: true, shiftKey: true }), "win32")).toBe("CommandOrControl+Shift+1");
    expect(shortcutFrom(press("F9", "F9"), "win32")).toBe("F9");
    expect(shortcutFrom(press("ArrowUp", "ArrowUp", { altKey: true }), "win32")).toBe("Alt+Up");
    expect(shortcutFrom(press("µ", "KeyM", { altKey: true, metaKey: true }), "darwin")).toBe("CommandOrControl+Alt+M");
  });

  it("goes by the letter on the key, not its place, on keyboards laid out differently", () => {
    expect(shortcutFrom(press("a", "KeyQ", { ctrlKey: true }), "win32")).toBe("CommandOrControl+A");
    expect(shortcutFrom(press("ь", "KeyM", { ctrlKey: true }), "win32")).toBe("CommandOrControl+M");
  });

  it("waits while only modifiers are held, and leaves the Windows key alone", () => {
    expect(shortcutFrom(press("Control", "ControlLeft", { ctrlKey: true }), "win32")).toBeNull();
    expect(shortcutFrom(press("m", "KeyM"), "win32")).toBeNull();
    expect(shortcutFrom(press("m", "KeyM", { metaKey: true, ctrlKey: true }), "win32")).toBeNull();
  });

  it("is written the way the system writes it", () => {
    expect(shortcutText("CommandOrControl+Shift+M", "win32")).toBe("Ctrl+Shift+M");
    expect(shortcutText("CommandOrControl+Shift+M", "darwin")).toBe("⇧⌘M");
    expect(shortcutText("Alt+num1", "linux")).toBe("Alt+Num 1");
  });
});
