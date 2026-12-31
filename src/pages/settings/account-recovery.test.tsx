import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { jsonResponse, requestLog, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { SettingsPage } from "./SettingsPage";

const me = { user_id: "me", username: "ada", about: "", status: "online", accent_color: "#ffffff", avatar_url: null, origin_server: "localhost:7575" };
const open = (section: string, routes: Record<string, unknown>) => {
  const fetchMock = routeFetch({ "POST /api/v1/users/profile": { user_data: me }, "GET /api/v1/identity-keys/me": { keys: [] }, ...routes });
  return { fetchMock, ...renderWithProviders(<SettingsPage />, { route: `/settings/${section}`, path: "/settings/:section?" }) };
};
const bodyOf = (fetchMock: ReturnType<typeof routeFetch>, path: string) =>
  JSON.parse(String(fetchMock.mock.calls.find(([input]) => new URL(String(input)).pathname === path)![1]!.body)) as Record<string, unknown>;

beforeEach(() => signIn("tok"));

describe("recovery codes", () => {
  it("says how many are left and shows a new set after the password", async () => {
    const { user, fetchMock } = open("security", {
      "GET /api/v1/users/recovery-codes": { recovery_codes_left: 1, created_at: null },
      "POST /api/v1/users/recovery-codes": jsonResponse({ recovery_codes: ["AAAA-1111", "BBBB-2222"] }, 201),
    });
    expect(await screen.findByText("1 code left.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make new codes…" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Confirm with your password"), "secret-1");
    await user.click(dialog.getByRole("button", { name: "Make new codes" }));
    expect(await screen.findByText("BBBB-2222")).toBeInTheDocument();
    const made = fetchMock.mock.calls.find(([, init]) => String(init?.body).includes("secret-1"))!;
    expect(new URL(String(made[0])).pathname).toBe("/api/v1/users/recovery-codes");
  });

  it("stays away on a server that has none", async () => {
    const { fetchMock } = open("security", { "GET /api/v1/users/recovery-codes": jsonResponse({ detail: "Not Found" }, 404) });
    await screen.findByRole("heading", { name: "Sign out" });
    expect(requestLog(fetchMock)).toContain("GET /api/v1/users/recovery-codes");
    expect(screen.queryByRole("heading", { name: "Recovery codes" })).not.toBeInTheDocument();
  });
});

describe("email address", () => {
  it("asks for the password, sends the code and verifies it", async () => {
    let state = { email: null as string | null, pending_email: null as string | null, available: true };
    const { user, fetchMock } = open("account", {
      "GET /api/v1/users/email": () => jsonResponse(state),
      "POST /api/v1/users/email": () => ((state = { ...state, pending_email: "ada@mail.example" }), jsonResponse({}, 202)),
      "POST /api/v1/users/email/verify": () => ((state = { email: "ada@mail.example", pending_email: null, available: true }), jsonResponse({})),
    });
    await user.type(await screen.findByLabelText("Address"), "ada@mail.example");
    await user.type(screen.getByLabelText("Confirm with your password"), "secret-1");
    await user.click(screen.getByRole("button", { name: "Send code" }));
    await user.type(await screen.findByLabelText("Code"), "ABCD");
    await user.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText("Your email address is verified.")).toBeInTheDocument();
    expect(await screen.findByText("ada@mail.example")).toBeInTheDocument();
    expect(bodyOf(fetchMock, "/api/v1/users/email/verify")).toEqual({ username: "ada", verification_code: "ABCD" });
  });

  it("is not offered where the server sends no email", async () => {
    open("account", { "GET /api/v1/users/email": { email: null, pending_email: null, available: false } });
    await screen.findByRole("heading", { name: "Password" });
    expect(screen.queryByRole("heading", { name: "Email address" })).not.toBeInTheDocument();
  });
});
