import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logRenderError, logUncaughtErrors } from "./errorLogging";

const write = vi.fn();
let stop: () => void;
beforeEach(() => {
  write.mockReset();
  window.electron = { logs: { write } } as never;
  stop = logUncaughtErrors();
});
afterEach(() => {
  stop();
  delete window.electron;
});

describe("errors nothing caught", () => {
  it("are logged with where they came from", () => {
    window.dispatchEvent(new ErrorEvent("error", { message: "x", error: new TypeError("no such thing") }));
    expect(write).toHaveBeenCalledWith("error", "app", expect.stringMatching(/^uncaught error \| TypeError: no such thing\nat /));
  });

  it("include rejections, but not the harmless resize notice", () => {
    window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: "gone" }));
    window.dispatchEvent(new ErrorEvent("error", { message: "ResizeObserver loop completed with undelivered notifications." }));
    expect(write.mock.calls).toEqual([["error", "app", 'unhandled rejection {"reason":"gone"}']]);
  });

  it("name the components a screen broke in", () => {
    logRenderError("a screen broke", new Error("x"), { componentStack: "\n    at MessageItem (http://h/a.js:1:2)\n    at MessageLog (http://h/a.js:3:4)" });
    expect(write.mock.calls[0]?.[2]).toContain('{"in":["MessageItem","MessageLog"]}');
  });
});
