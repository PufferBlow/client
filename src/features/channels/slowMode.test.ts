import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { countdown, describeWait, useSlowMode } from "./slowMode";

describe("wording", () => {
  it.each([[1, "1 second"], [30, "30 seconds"], [60, "1 minute"], [90, "90 seconds"], [3600, "1 hour"], [21600, "6 hours"]])("%i is %s", (seconds, text) => {
    expect(describeWait(seconds)).toBe(text);
  });
  it.each([[9, "9s"], [65, "1:05"], [3609, "1:00:09"]])("%i counts down as %s", (seconds, text) => {
    expect(countdown(seconds)).toBe(text);
  });
});

describe("useSlowMode", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down after a message and then lets the next one go", () => {
    const { result } = renderHook(() => useSlowMode("a", 10));
    expect(result.current.left).toBe(0);
    act(() => result.current.sent());
    expect(result.current.left).toBe(10);
    act(() => void vi.advanceTimersByTime(6000));
    expect(result.current.left).toBe(5);
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current.left).toBe(0);
  });

  it("keeps each channel's wait while moving between them", () => {
    const { result, rerender } = renderHook(({ id }) => useSlowMode(id, 60), { initialProps: { id: "b" } });
    act(() => result.current.sent());
    rerender({ id: "c" });
    expect(result.current.left).toBe(0);
    rerender({ id: "b" });
    expect(result.current.left).toBe(60);
  });

  it("does nothing in a channel without slow mode, and ends when it is turned off", () => {
    const { result, rerender } = renderHook(({ wait }) => useSlowMode("d", wait), { initialProps: { wait: 30 } });
    act(() => result.current.sent());
    rerender({ wait: 0 });
    expect(result.current.left).toBe(0);
  });
});
