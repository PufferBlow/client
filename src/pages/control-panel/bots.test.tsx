import { beforeEach, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { BotsSection } from "./BotsSection";

beforeEach(() => signIn("tok"));

const bot = { bot_id: "b1", name: "Dice", owner_user_id: "me", scopes: ["send_messages"], enabled: true, revoked: false, created_at: "2026-12-30T12:00:00Z" };

const bodyOf = (fetchMock: ReturnType<typeof routeFetch>, method: string) => {
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === method);
  return call ? { url: String(call[0]), body: call[1]?.body ? JSON.parse(String(call[1].body)) : undefined } : undefined;
};

it("makes a bot and shows its token once, held until it is copied or let go", async () => {
  const fetchMock = routeFetch({ "GET /api/v1/bots": { bots: [] }, "POST /api/v1/bots": jsonResponse({ bot, token: "pbb_abc.secret" }, 201) });
  const { user } = renderWithProviders(<BotsSection />);
  expect(await screen.findByText("No bots yet.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "New bot" }));
  await user.type(screen.getByLabelText("Name"), "Dice");
  await user.click(screen.getByRole("switch", { name: "See private channels" }));
  await user.click(screen.getByRole("button", { name: "Make bot" }));

  expect(await screen.findByText("pbb_abc.secret")).toBeInTheDocument();
  expect(bodyOf(fetchMock, "POST")?.body).toMatchObject({ name: "Dice", scopes: ["send_messages", "view_private_channels"] });
  await user.keyboard("{Escape}");
  expect(screen.getByRole("alert")).toHaveTextContent("Copy the token first");
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByText("pbb_abc.secret")).not.toBeInTheDocument();
});

it("asks before revoking, and leaves nothing to do on a revoked one", async () => {
  const fetchMock = routeFetch({ "GET /api/v1/bots": { bots: [bot, { ...bot, bot_id: "b2", name: "Old", scopes: [], revoked: true }] }, "DELETE /api/v1/bots/b1": { revoked: true } });
  const { user } = renderWithProviders(<BotsSection />);
  const old = (await screen.findByRole("cell", { name: "Old" })).closest("tr")!;
  expect(old).toHaveTextContent("Read public channels only");
  expect(within(old).queryByRole("button")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Revoke Dice" }));
  expect(bodyOf(fetchMock, "DELETE")).toBeUndefined();
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke" }));
  expect(bodyOf(fetchMock, "DELETE")?.url).toContain("/api/v1/bots/b1");
});
