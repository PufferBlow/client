import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OverlayCall, OverlayPerson, OverlayView } from "../../electron/overlay";
import { MOST_SHOWN, shownPeople } from "./people";
import { VoiceOverlay } from "./VoiceOverlay";

const person = (id: string, over: Partial<OverlayPerson> = {}): OverlayPerson => ({ id, name: id, picture: null, speaking: false, muted: false, deafened: false, self: false, ...over });
const call = (over: Partial<OverlayCall> = {}): OverlayCall => ({ channel: "Raid night", status: "connected", muted: false, deafened: false, people: [person("ada", { self: true }), person("grace", { speaking: true })], ...over });
const view = (over: Partial<OverlayView> = {}): OverlayView => ({ call: call(), controls: false, onlySpeaking: false, onRight: false, shortcut: "CommandOrControl+Shift+O", ...over });

describe("who the overlay shows", () => {
  const crowd = Array.from({ length: 12 }, (_, i) => person(`p${i}`, { speaking: i === 11 }));

  it("caps a full channel, but never drops who is talking, and keeps the order", () => {
    const shown = shownPeople(crowd, false).map((p) => p.id);
    expect(shown).toHaveLength(MOST_SHOWN);
    expect(shown).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p11"]);
  });

  it("can show only who is talking, and you while you are muted", () => {
    expect(shownPeople(crowd, true).map((p) => p.id)).toEqual(["p11"]);
    expect(shownPeople([person("ada", { self: true, muted: true }), person("grace", { muted: true })], true).map((p) => p.id)).toEqual(["ada"]);
  });
});

describe("the overlay over a game", () => {
  it("shows people and their state, and nothing to press", () => {
    render(<VoiceOverlay view={view({ call: call({ people: [person("ada", { muted: true }), person("grace", { speaking: true })] }) })} platform="win32" onRun={vi.fn()} />);
    const [ada, grace] = within(screen.getByRole("list", { name: "In Raid night" })).getAllByRole("listitem");
    expect(within(ada!).getByLabelText("Muted")).toBeInTheDocument();
    expect(grace).toHaveAttribute("data-speaking");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("has the call's buttons once its controls are open", async () => {
    const onRun = vi.fn();
    render(<VoiceOverlay view={view({ controls: true, call: call({ muted: true }) })} platform="win32" onRun={onRun} />);
    for (const name of ["Unmute", "Deafen", "Leave", "Hide the overlay"]) await userEvent.click(screen.getByRole("button", { name }));
    expect(onRun.mock.calls.flat()).toEqual(["mute", "deafen", "leave", "hide"]);
    expect(screen.getByText(/Ctrl\+Shift\+O or Esc goes back to your game/)).toBeInTheDocument();
  });

  it("says when the call dropped, and offers to rejoin", async () => {
    const onRun = vi.fn();
    const dropped = call({ status: "failed", people: [] });
    const { rerender } = render(<VoiceOverlay view={view({ call: dropped })} platform="win32" onRun={onRun} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Voice disconnected");
    rerender(<VoiceOverlay view={view({ call: dropped, controls: true })} platform="win32" onRun={onRun} />);
    await userEvent.click(screen.getByRole("button", { name: "Rejoin" }));
    expect(onRun).toHaveBeenCalledWith("rejoin");
  });
});
