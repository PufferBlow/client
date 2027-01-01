import { beforeEach, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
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

const roll = { name: "roll", description: "Roll dice", options: [{ name: "sides", type: "integer", description: "", required: false }], enabled: true };
const running = { ...bot, online: true, commands: [{ name: "ping", description: "", options: [], enabled: false }, roll] };

it("puts the token in the starter code it copies, and counts that as having copied the token", async () => {
  routeFetch({ "GET /api/v1/bots": { bots: [] }, "POST /api/v1/bots": jsonResponse({ bot, token: "pbb_abc.secret" }, 201) });
  const { user } = renderWithProviders(<BotsSection />);
  await user.click(await screen.findByRole("button", { name: "New bot" }));
  await user.type(screen.getByLabelText("Name"), "Dice");
  await user.click(screen.getByRole("button", { name: "Make bot" }));
  expect(await screen.findByLabelText("Starter code")).toHaveTextContent('instance="http://localhost:7575"');
  await user.click(screen.getByRole("button", { name: "Copy the code with the token in it" }));
  expect(await navigator.clipboard.readText()).toContain('token="pbb_abc.secret"');
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("changes a bot's name and permissions and switches one command, leaving the others alone", async () => {
  const fetchMock = routeFetch({ "GET /api/v1/bots": { bots: [running] }, "PATCH /api/v1/bots/b1": { bot: running } });
  const { user } = renderWithProviders(<BotsSection />);
  expect((await screen.findByRole("cell", { name: "Dice" })).closest("tr")).toHaveTextContent("2, 1 off");
  await user.click(screen.getByRole("button", { name: "Manage Dice" }));
  expect(screen.getByRole("switch", { name: "/ping" })).not.toBeChecked();
  await user.click(screen.getByRole("switch", { name: "/roll [sides]" }));
  await user.click(screen.getByRole("switch", { name: "See private channels" }));
  await user.type(screen.getByLabelText("Name"), "y");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(bodyOf(fetchMock, "PATCH")?.body).toMatchObject({ name: "Dicey", scopes: ["send_messages", "view_private_channels"], commands: { roll: false } });
});

it("says how to add commands to a bot without any, and that it needs to send messages first", async () => {
  routeFetch({ "GET /api/v1/bots": { bots: [{ ...running, commands: [] }] } });
  const { user } = renderWithProviders(<BotsSection />);
  await user.click(await screen.findByRole("button", { name: "Manage Dice" }));
  expect(screen.getByLabelText("Starter code")).toHaveTextContent('@bot.slash("roll"');
  await user.click(screen.getByRole("switch", { name: "Send messages" }));
  expect(screen.getByText(/needs to be allowed to send messages/)).toBeInTheDocument();
});

it("asks before replacing a token, then shows the new one", async () => {
  const fetchMock = routeFetch({ "GET /api/v1/bots": { bots: [running] }, "POST /api/v1/bots/b1/token": { token: "pbb_new.secret" } });
  const { user } = renderWithProviders(<BotsSection />);
  await user.click(await screen.findByRole("button", { name: "Manage Dice" }));
  await user.click(screen.getByRole("button", { name: "New token" }));
  expect(bodyOf(fetchMock, "POST")).toBeUndefined();
  await user.click(screen.getByRole("button", { name: "Replace token" }));
  expect(await screen.findByText("pbb_new.secret")).toBeInTheDocument();
});

it("offers no changes on a server that can't make them", async () => {
  routeFetch({ "GET /api/v1/bots": { bots: [bot] } });
  renderWithProviders(<BotsSection />);
  expect(await screen.findByRole("button", { name: "Revoke Dice" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Manage Dice" })).not.toBeInTheDocument();
});
