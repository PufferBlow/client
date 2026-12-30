import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { QuickSwitcher } from "./QuickSwitcher";
import { setSwitcherOpen } from "./switcherStore";
import { useShortcuts } from "./useShortcuts";

function Harness() {
  useShortcuts();
  return <QuickSwitcher />;
}

const channel = (id: string, name: string) => ({ channel_id: id, channel_name: name, channel_type: "text", is_private: false, created_at: "" });

beforeEach(() => {
  signIn("tok");
  routeFetch({
    "POST /api/v1/users/profile": { user_data: { user_id: "me", username: "ada", status: "online", roles_ids: [] } },
    "POST /api/v1/channels/list/": { channels: [channel("c1", "general"), channel("c2", "random")] },
  });
});

afterEach(() => setSwitcherOpen(false));

describe("global shortcuts", () => {
  it("opens the quick switcher with Ctrl+K and goes where you type", async () => {
    const { user } = renderWithProviders(<Harness />, { route: "/dashboard/friends", path: "*" });
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "rand");
    expect(await screen.findByRole("option", { name: /random/ })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the switcher with Escape", async () => {
    const { user } = renderWithProviders(<Harness />, { route: "/dashboard/friends", path: "*" });
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens settings with Ctrl+comma", async () => {
    const { user } = renderWithProviders(<Harness />, { route: "/dashboard/friends", path: "/dashboard/*" });
    await user.keyboard("{Control>},{/Control}");
    expect(screen.getByTestId("elsewhere")).toHaveTextContent("/settings");
  });
});
