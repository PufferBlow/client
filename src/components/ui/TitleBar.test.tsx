import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { setSwitcherOpen } from "../../features/desktop/switcherStore";
import { resetInstanceStatus, setInstanceStatus } from "../../features/instance/status";
import { TitleBar } from "./TitleBar";

const desktop = (platform: string) => {
  window.electron = {
    platform,
    onMaximizeChange: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn(),
    updates: { state: vi.fn().mockResolvedValue({ status: "idle" }), onState: () => () => undefined },
  } as never;
};

beforeEach(() => {
  signIn("tok");
  routeFetch({ "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "Reef" } } });
});

afterEach(() => {
  delete window.electron;
  setSwitcherOpen(false);
  resetInstanceStatus();
});

describe("TitleBar", () => {
  it.each(["win32", "darwin"])("leaves the window buttons to the system on %s", (platform) => {
    desktop(platform);
    renderWithProviders(<TitleBar />, { route: "/login", path: "*" });
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });

  it("draws its own window buttons on Linux", () => {
    desktop("linux");
    renderWithProviders(<TitleBar />, { route: "/login", path: "*" });
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("puts search, history and the inbox away once the session has ended", () => {
    desktop("win32");
    setInstanceStatus("signed_out");
    renderWithProviders(<TitleBar />, { route: "/dashboard/friends", path: "*" });
    expect(screen.queryByRole("button", { name: /Jump to/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("names the server and offers history and the quick switcher when signed in", async () => {
    desktop("win32");
    renderWithProviders(<TitleBar />, { route: "/dashboard/friends", path: "*" });
    expect(await screen.findByText("Reef")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Jump to/ })).toBeInTheDocument();
  });
});
