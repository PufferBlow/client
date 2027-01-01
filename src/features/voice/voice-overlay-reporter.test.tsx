import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { OverlayCommand } from "../../../electron/overlay";
import { VoiceContext, IDLE_VOICE, type VoiceControls } from "./voiceContext";
import { VoiceOverlayReporter } from "./VoiceOverlayReporter";

vi.mock("../channels/hooks", () => ({ useChannels: () => ({ data: [{ channel_id: "c1", channel_name: "Raid night" }] }) }));
vi.mock("../users/hooks", () => ({
  useMyProfile: () => ({ data: { user_id: "u1", origin_server: "reef.example" } }),
  useUsers: () => ({ data: [{ user_id: "u2", username: "fedi_grace_1a2b3c4d5e", origin_server: "kelp.example", avatar_url: "https://kelp.example/a.png" }] }),
}));

const controls = (over: Partial<VoiceControls> = {}): VoiceControls => ({
  ...IDLE_VOICE,
  pendingJoin: null,
  requestJoin: vi.fn(),
  confirmJoin: vi.fn(async () => undefined),
  cancelJoin: vi.fn(),
  join: vi.fn(async () => undefined),
  leave: vi.fn(async () => undefined),
  toggleMute: vi.fn(),
  toggleDeafen: vi.fn(),
  ...over,
});

afterEach(() => Reflect.deleteProperty(window, "electron"));

describe("telling the desktop app about the call", () => {
  it("reports who is in it, does what is asked, and says when it is over", () => {
    let ask: (command: OverlayCommand) => void = () => {};
    const report = vi.fn();
    const onCommand = vi.fn((cb: typeof ask) => {
      ask = cb;
      return () => {};
    });
    Object.defineProperty(window, "electron", { value: { voice: { report, onCommand } }, configurable: true });

    const quiet = { isMuted: false, isDeafened: false, isSpeaking: false };
    const voice = controls({
      status: "connected",
      channelId: "c1",
      isMuted: true,
      participants: [
        { ...quiet, userId: "u1", username: "ada", isMuted: true },
        { ...quiet, userId: "u2", username: "fedi_grace_1a2b3c4d5e", isSpeaking: true },
      ],
    });
    const tree = (value: VoiceControls) => (
      <VoiceContext.Provider value={value}>
        <VoiceOverlayReporter />
      </VoiceContext.Provider>
    );
    const { rerender, unmount } = render(tree(voice));
    expect(report).toHaveBeenLastCalledWith({
      channel: "Raid night",
      status: "connected",
      muted: true,
      deafened: false,
      people: [
        { id: "u1", name: "ada", picture: null, speaking: false, muted: true, deafened: false, self: true },
        { id: "u2", name: "grace", picture: "https://kelp.example/a.png", speaking: true, muted: false, deafened: false, self: false },
      ],
    });

    act(() => (["mute", "deafen", "leave", "rejoin"] as const).forEach((command) => ask(command)));
    expect(voice.toggleMute).toHaveBeenCalledOnce();
    expect(voice.toggleDeafen).toHaveBeenCalledOnce();
    expect(voice.leave).toHaveBeenCalledOnce();
    expect(voice.join).toHaveBeenCalledWith("c1");

    rerender(tree(controls()));
    expect(report).toHaveBeenLastCalledWith(null);
    report.mockClear();
    unmount();
    expect(report).toHaveBeenLastCalledWith(null);
  });

  it("does nothing in a browser", () => {
    expect(() => render(<VoiceOverlayReporter />)).not.toThrow();
  });
});
