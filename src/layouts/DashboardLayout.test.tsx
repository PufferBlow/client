import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { RealtimeSession } from "../features/realtime/session";
import type { Account } from "../services/accounts";
import { jsonResponse, routeFetch, signIn } from "../test/helpers";
import { renderWithProviders } from "../test/render";
import { DashboardLayout } from "./DashboardLayout";
import {
  getInstanceStatus,
  resetInstanceStatus,
  setInstanceStatus,
} from "../features/instance/status";

beforeEach(() => {
  signIn("tok");
  routeFetch({
    "POST /api/v1/users/profile": {
      user_data: { user_id: "me", username: "ada", status: "online", roles_ids: ["owner"] },
    },
    "GET /api/v1/system/server-info": {
      server_info: { server_id: "x", server_name: "Test Server" },
    },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
  });
});

describe("DashboardLayout", () => {
  it("shows the server rail on chat views", async () => {
    renderWithProviders(<DashboardLayout />, { route: "/dashboard/channels", path: "*" });
    expect(await screen.findByRole("navigation", { name: "Servers" })).toBeInTheDocument();
  });

  it.each(["/settings", "/settings/account", "/control-panel", "/control-panel/channels"])(
    "hides it on %s",
    (route) => {
      renderWithProviders(<DashboardLayout />, { route, path: "*" });
      expect(screen.queryByRole("navigation", { name: "Servers" })).not.toBeInTheDocument();
    },
  );
});

describe("DashboardLayout when the instance is slow", () => {
  afterEach(() => resetInstanceStatus());

  it("only adds a small note, and the app stays usable underneath", async () => {
    setInstanceStatus("slow");
    renderWithProviders(<DashboardLayout />, { route: "/dashboard/channels", path: "*" });

    expect(await screen.findByText(/slow to answer/i)).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    const rail = await screen.findByRole("navigation", { name: "Servers" });
    expect(rail.closest("[inert]")).toBeNull();
  });

  it("takes the note away when the instance answers again", async () => {
    setInstanceStatus("slow");
    renderWithProviders(<DashboardLayout />, { route: "/dashboard/channels", path: "*" });
    await screen.findByText(/slow to answer/i);

    setInstanceStatus("ok");
    await waitFor(() => expect(screen.queryByText(/slow to answer/i)).not.toBeInTheDocument());
  });
});

describe("DashboardLayout when the instance can't be used", () => {
  afterEach(() => {
    resetInstanceStatus();
    vi.unstubAllGlobals();
  });

  it("covers the app with a reconnecting screen while the instance is unreachable", async () => {
    setInstanceStatus("unreachable");
    renderWithProviders(<DashboardLayout />, { route: "/dashboard/channels", path: "*" });

    const screenDialog = screen.getByRole("alertdialog", { name: "Can't reach localhost:7575" });
    expect(screenDialog).toHaveTextContent(/Trying again in \ds/);
    // The app underneath is kept but out of reach.
    expect(screen.queryByRole("navigation", { name: "Servers" })).not.toBeInTheDocument();
  });

  it("goes back to the app once a retry gets an answer", async () => {
    setInstanceStatus("unreachable");
    const { user } = renderWithProviders(<DashboardLayout />, {
      route: "/dashboard/channels",
      path: "*",
    });

    await user.click(screen.getByRole("button", { name: "Retry now" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(getInstanceStatus()).toBe("ok");
    expect(await screen.findByRole("navigation", { name: "Servers" })).toBeInTheDocument();
  });

  it("keeps waiting when a retry still gets no answer", async () => {
    setInstanceStatus("unreachable");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { user } = renderWithProviders(<DashboardLayout />, {
      route: "/dashboard/channels",
      path: "*",
    });

    await user.click(screen.getByRole("button", { name: "Retry now" }));
    // Backed off to the next step (4s, or 3s if a second has already ticked by).
    expect(
      await screen.findByText(/Trying again in [34]s/, undefined, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(getInstanceStatus()).toBe("unreachable");
  });

  it("says so when the device is offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    setInstanceStatus("unreachable");
    renderWithProviders(<DashboardLayout />, { route: "/dashboard/channels", path: "*" });
    expect(screen.getByRole("alertdialog", { name: "You're offline" })).toBeInTheDocument();
  });

  it("sends you to the sign-in form when it doesn't know whose session ended, and back to the same place", async () => {
    setInstanceStatus("signed_out");
    const { user } = renderWithProviders(<DashboardLayout />, {
      route: "/dashboard/channels/c1",
      path: "/dashboard/*",
    });

    expect(screen.getByRole("alertdialog", { name: "You've been signed out" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in again" }));

    expect(screen.getByTestId("elsewhere")).toHaveTextContent(
      "/login?redirect=%2Fdashboard%2Fchannels%2Fc1",
    );
    expect(document.cookie).not.toContain("auth_token=tok");
    expect(getInstanceStatus()).toBe("ok");
  });
});

describe("DashboardLayout when the session ended", () => {
  const instance = { raw: "localhost:7575", host: "localhost", port: 7575, protocol: "http" as const, origin: "http://localhost:7575" };
  const ada: Account = { id: "ada@localhost:7575", username: "ada", avatarUrl: null, instance, snapshot: null };
  const keep = (active: Account, ...others: Account[]) => {
    localStorage.setItem("pb_accounts", JSON.stringify([active, ...others]));
    localStorage.setItem("pb_active_account", active.id);
  };
  const open = () => {
    setInstanceStatus("signed_out");
    return renderWithProviders(<DashboardLayout />, { route: "/dashboard/channels/c1", path: "/dashboard/*" });
  };
  const answer = (response: () => Response) => {
    const answers = vi.fn(response);
    const rest = fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/users/signin") ? Promise.resolve(answers()) : rest(input, init),
    );
    return answers;
  };

  afterEach(() => {
    resetInstanceStatus();
    localStorage.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("signs the same person back in with only their password, without leaving the page", async () => {
    keep(ada);
    answer(() => jsonResponse({ auth_token: "fresh", refresh_token: "r2" }));
    const { user } = open();

    const page = screen.getByRole("alertdialog", { name: "You've been signed out" });
    expect(page).toHaveTextContent("ada");
    expect(page).toHaveTextContent("localhost:7575");
    expect(screen.getByLabelText("Password")).toHaveFocus();
    await user.type(screen.getByLabelText("Password"), "correct horse{Enter}");

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(document.cookie).toContain("auth_token=fresh");
    expect(screen.queryByTestId("elsewhere")).not.toBeInTheDocument();
    expect(await screen.findByRole("navigation", { name: "Servers" })).toBeInTheDocument();
  });

  it("says when the password is wrong and stays", async () => {
    keep(ada);
    answer(() => jsonResponse({ error_code: "auth.invalid_credentials" }, 401));
    const { user } = open();

    await user.type(screen.getByLabelText("Password"), "nope{Enter}");
    expect(await screen.findByText("That password isn't right.")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(getInstanceStatus()).toBe("signed_out");
  });

  it("asks for a password before sending anything", async () => {
    keep(ada);
    const answers = answer(() => jsonResponse({}, 500));
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(answers).not.toHaveBeenCalled();
  });

  it("lets someone else sign in instead", async () => {
    keep(ada, { ...ada, id: "bo@reef.example", username: "bo" });
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Use another account" }));
    expect(screen.getByTestId("elsewhere")).toHaveTextContent("/accounts");
    expect(document.cookie).not.toContain("auth_token=tok");
  });

  it("never asks for a password on a server joined with an account from elsewhere", async () => {
    const membership = { homeId: "ada@home.example", handle: "ada@home.example", status: "joined" as const };
    const home = { ...ada, id: "ada@home.example", instance: { ...instance, raw: "home.example" } };
    keep({ ...ada, membership }, home);
    const { user } = open();

    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    // The account it was joined with has no sign-in left on this device either, so that one comes first.
    await user.click(screen.getByRole("button", { name: "Sign in as ada@home.example" }));
    expect(await screen.findByText(/on your own server has run out too/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open home.example" })).toBeInTheDocument();
  });

  it("opens a fresh live connection once signed in again", async () => {
    keep(ada);
    answer(() => jsonResponse({ auth_token: "fresh", refresh_token: "r2" }));
    const start = vi.spyOn(RealtimeSession.prototype, "start");
    const { user } = open();
    expect(start).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Password"), "correct horse{Enter}");
    await waitFor(() => expect(start).toHaveBeenCalled());
    start.mockRestore();
  });
});
