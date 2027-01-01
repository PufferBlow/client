import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_SETTINGS, type DesktopSettings } from "../../../electron/desktopSettings";
import type { ShortcutSetting } from "../../../electron/overlayWindow";
import type { UpdateState } from "../../../electron/updates";
import { UpdateButton } from "../../features/desktop/UpdateButton";
import { DesktopSection } from "./DesktopSection";

function bridge(initial: UpdateState, refused: ShortcutSetting[] = []) {
  let push: (s: UpdateState) => void = () => {};
  const api = {
    platform: "win32",
    desktop: {
      get: vi.fn(async () => ({ ...DEFAULT_SETTINGS, version: "1.0.0" })),
      set: vi.fn(async (patch: Partial<DesktopSettings>) => patch),
      onChange: vi.fn(() => () => {}),
    },
    voice: { report: vi.fn(), onCommand: vi.fn(() => () => {}), pauseShortcuts: vi.fn(), refusedShortcuts: vi.fn(async () => refused) },
    logs: { write: vi.fn(), openFolder: vi.fn(async () => {}), save: vi.fn(async () => true) },
    updates: {
      state: vi.fn(async () => initial),
      check: vi.fn(async () => {}),
      install: vi.fn(async () => true),
      onState: vi.fn((cb: (s: UpdateState) => void) => {
        push = cb;
        return () => {};
      }),
    },
  };
  Object.defineProperty(window, "electron", { value: api, configurable: true });
  return { api, push: (s: UpdateState) => act(() => push(s)) };
}

afterEach(() => Reflect.deleteProperty(window, "electron"));

describe("the desktop app's settings", () => {
  it("turns hiding to the tray off and on", async () => {
    const { api } = bridge({ status: "idle" });
    render(<DesktopSection />);
    const toggle = await screen.findByRole("switch", { name: "Keep running when closed" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await userEvent.click(toggle);
    expect(api.desktop.set).toHaveBeenCalledWith({ closeToTray: false });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
  });

  it("shows the version, checks on request, and restarts into a downloaded update", async () => {
    const { api, push } = bridge({ status: "idle" });
    render(<DesktopSection />);
    expect(await screen.findByText(/Pufferblow 1\.0\.0/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(api.updates.check).toHaveBeenCalled();

    push({ status: "downloading", version: "1.1.0", percent: 40 });
    expect(await screen.findByText(/Downloading 1\.1\.0… 40%/)).toBeInTheDocument();

    push({ status: "ready", version: "1.1.0" });
    await userEvent.click(await screen.findByRole("button", { name: "Restart to update" }));
    expect(api.updates.install).toHaveBeenCalled();
  });

  it("turns detailed logs on, opens the log folder, and says how saving a copy went", async () => {
    const { api } = bridge({ status: "idle" });
    render(<DesktopSection />);
    await userEvent.click(await screen.findByRole("switch", { name: "Detailed logs" }));
    expect(api.desktop.set).toHaveBeenCalledWith({ detailedLogs: true });
    await userEvent.click(screen.getByRole("button", { name: "Open log folder" }));
    expect(api.logs.openFolder).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Save a copy…" }));
    expect(await screen.findByText("Logs saved.")).toBeInTheDocument();
    api.logs.save.mockRejectedValueOnce(new Error("EACCES"));
    await userEvent.click(screen.getByRole("button", { name: "Save a copy…" }));
    expect(await screen.findByText(/Couldn't save the logs/)).toBeInTheDocument();
  });

  it("offers the title bar button only once an update is ready", async () => {
    const { push } = bridge({ status: "idle" });
    render(<UpdateButton />);
    await act(async () => {});
    expect(screen.queryByRole("button")).toBeNull();
    push({ status: "ready", version: "1.1.0" });
    expect(await screen.findByRole("button", { name: /Update ready/ })).toBeInTheDocument();
  });

  it("turns the overlay off, and puts away what only matters with it on", async () => {
    const { api } = bridge({ status: "idle" });
    render(<DesktopSection />);
    await userEvent.click(await screen.findByRole("switch", { name: "Show the overlay" }));
    expect(api.desktop.set).toHaveBeenCalledWith({ overlay: false });
    await waitFor(() => expect(screen.queryByRole("switch", { name: "Only show who is talking" })).toBeNull());
    expect(screen.queryByRole("group", { name: "Overlay controls" })).toBeNull();
    expect(screen.getByRole("group", { name: "Mute or unmute" })).toBeInTheDocument();
  });

  it("records a new shortcut, holding the old ones back meanwhile", async () => {
    const { api } = bridge({ status: "idle" });
    render(<DesktopSection />);
    const mute = within(await screen.findByRole("group", { name: "Mute or unmute" }));
    expect(mute.getByRole("status")).toHaveTextContent("Ctrl+Shift+M");

    await userEvent.click(mute.getByRole("button", { name: "Change" }));
    expect(api.voice.pauseShortcuts).toHaveBeenLastCalledWith(true);
    await userEvent.keyboard("k");
    expect(mute.getByRole("alert")).toHaveTextContent("Hold Ctrl or Alt");
    await userEvent.keyboard("{Control>}{Alt>}k{/Alt}{/Control}");
    expect(api.desktop.set).toHaveBeenCalledWith({ shortcutMute: "CommandOrControl+Alt+K" });
    expect(api.voice.pauseShortcuts).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(mute.getByRole("status")).toHaveTextContent("Ctrl+Alt+K"));

    await userEvent.click(mute.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(mute.getByRole("status")).toHaveTextContent("Off"));
  });

  it("refuses keys another shortcut has, and says when another program holds them", async () => {
    const { api } = bridge({ status: "idle" }, ["shortcutDeafen"]);
    render(<DesktopSection />);
    const mute = within(await screen.findByRole("group", { name: "Mute or unmute" }));
    expect(await within(screen.getByRole("group", { name: "Deafen or undeafen" })).findByRole("alert")).toHaveTextContent("Another program uses these keys");
    await userEvent.click(mute.getByRole("button", { name: "Change" }));
    await userEvent.keyboard("{Control>}{Shift>}d{/Shift}{/Control}");
    expect(mute.getByRole("alert")).toHaveTextContent("Deafen or undeafen");
    expect(api.desktop.set).not.toHaveBeenCalled();
  });
});
