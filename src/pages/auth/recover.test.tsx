import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { getAuthToken } from "../../services/auth";
import { jsonResponse, requestLog, routeFetch } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { LoginPage } from "./LoginPage";
import { RecoverPage } from "./RecoverPage";
import { SignupPage } from "./SignupPage";

let preview: Record<string, unknown> | null;
vi.mock("../../features/instance/useHandleInstance", () => ({ useHandleInstance: () => ({ instance: null, preview, probe: "found" }) }));

const field = (name: RegExp | string) => screen.getByLabelText(name);
const button = (name: RegExp | string) => screen.getByRole("button", { name });
const tokens = { auth_token: "a", refresh_token: "r", auth_token_expire_time: "2099-01-01T00:00:00Z", refresh_token_expire_time: "2099-02-01T00:00:00Z" };
const codes = Array.from({ length: 10 }, (_, i) => `CODE-000${i}`);
const refusal = (error_code: string, status: number, details = {}) => jsonResponse({ error_code, user_message: `refused: ${error_code}`, details }, status);
const bodyOf = (fetchMock: ReturnType<typeof routeFetch>, path: string, nth = 0) =>
  JSON.parse(String(fetchMock.mock.calls.filter(([input]) => new URL(String(input)).pathname === path)[nth]![1]!.body)) as Record<string, unknown>;

type User = ReturnType<typeof renderWithProviders>["user"];
async function fillAccount(user: User) {
  await user.type(field("Handle"), "ada@localhost:7575");
  await user.type(field("Password"), "longenough1");
  await user.type(field("Confirm password"), "longenough1");
}

beforeEach(() => {
  preview = { server_id: "x", server_name: "X", join_mode: "open", sends_email: false };
});

describe("signing up", () => {
  it("shows the recovery codes once and goes on only when they are kept", async () => {
    routeFetch({ "POST /api/v1/users/signup": jsonResponse({ ...tokens, recovery_codes: codes }, 201) });
    const { user } = renderWithProviders(<SignupPage />, { route: "/signup" });
    await fillAccount(user);
    await user.click(button("Create account"));

    expect(within(await screen.findByRole("list", { name: "Recovery codes" })).getAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByTestId("elsewhere")).not.toBeInTheDocument();
    await user.click(button("I've saved them"));
    expect(await screen.findByTestId("elsewhere")).toHaveTextContent("/dashboard");
  });

  it("asks for an address, then its code, and signs in", async () => {
    preview!.sends_email = true;
    const fetchMock = routeFetch({
      "POST /api/v1/users/signup": jsonResponse({ status: "verify_email", message: "", recovery_codes: codes }, 202),
      "POST /api/v1/users/email/verify": { status_code: 200 },
      "POST /api/v1/users/signin": tokens,
    });
    const { user } = renderWithProviders(<SignupPage />, { route: "/signup" });
    await fillAccount(user);
    await user.click(button("Continue"));
    expect(screen.queryByLabelText(/Invitation code/)).not.toBeInTheDocument();
    await user.click(button("Create account"));
    expect(screen.getByText(/Enter an email address/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(field("Email address"), "ada@mail.example");
    await user.click(button("Create account"));
    await user.click(await screen.findByRole("button", { name: "I've saved them" }));
    expect(screen.getByText("ada@mail.example")).toBeInTheDocument();
    await user.type(field("Code"), " ABCD ");
    await user.click(button("Verify"));

    expect(await screen.findByTestId("elsewhere")).toHaveTextContent("/dashboard");
    expect(bodyOf(fetchMock, "/api/v1/users/signup")).toMatchObject({ email: "ada@mail.example" });
    expect(bodyOf(fetchMock, "/api/v1/users/email/verify")).toEqual({ username: "ada", verification_code: "ABCD" });
    expect(getAuthToken()).toBe("a");
  });

  it("asks for the address when the server only says so on sign-up", async () => {
    preview = null;
    routeFetch({ "POST /api/v1/users/signup": refusal("auth.email_invalid", 400, { field: "email" }) });
    const { user } = renderWithProviders(<SignupPage />, { route: "/signup" });
    await fillAccount(user);
    await user.click(button("Create account"));
    expect(await screen.findByLabelText("Email address")).not.toBeInvalid();
    expect(screen.queryByLabelText(/Invitation code/)).not.toBeInTheDocument();
  });

  it("lets someone who waits for a moderator prove the address meanwhile", async () => {
    preview = { ...preview, join_mode: "request", sends_email: true };
    const fetchMock = routeFetch({
      "POST /api/v1/users/signup": jsonResponse({ status: "pending", message: "Sent.", recovery_codes: codes }, 202),
      "POST /api/v1/users/email/verify": { status_code: 200 },
    });
    const { user } = renderWithProviders(<SignupPage />, { route: "/signup" });
    await fillAccount(user);
    await user.click(button("Continue"));
    await user.type(field("Email address"), "ada@mail.example");
    await user.click(button("Request to join"));
    await user.click(await screen.findByRole("button", { name: "I've saved them" }));
    await user.type(field("Code"), "ABCD");
    await user.click(button("Verify"));
    expect(await screen.findByRole("heading", { name: "Request sent" })).toBeInTheDocument();
    expect(requestLog(fetchMock)).not.toContain("POST /api/v1/users/signin");
  });
});

describe("signing in", () => {
  const signInAs = async (user: User, handle: string) => {
    await user.type(field("Handle"), handle);
    await user.type(field("Password"), "longenough1");
    await user.click(button("Sign in"));
  };

  it("takes an email address in place of the name and keeps the account under its name", async () => {
    const fetchMock = routeFetch({ "POST /api/v1/users/signin": tokens, "POST /api/v1/users/profile": { user_data: { username: "ada" } } });
    const { user } = renderWithProviders(<LoginPage />, { route: "/login" });
    await signInAs(user, "ada@mail.example@localhost:7575");
    await screen.findByTestId("elsewhere");
    expect(bodyOf(fetchMock, "/api/v1/users/signin").username).toBe("ada@mail.example");
    expect(localStorage.getItem("pb_active_account")).toBe("ada@localhost:7575");
  });

  it("asks for the code when the address is not verified yet, and can send it elsewhere", async () => {
    let verified = false;
    const fetchMock = routeFetch({
      "POST /api/v1/users/signin": () => (verified ? jsonResponse(tokens) : refusal("auth.email_unverified", 403)),
      "POST /api/v1/users/email": jsonResponse({}, 202),
      "POST /api/v1/users/email/verify": (_: URL, init: RequestInit) => {
        verified = String(init.body).includes("GOOD");
        return verified ? jsonResponse({}) : refusal("auth.recovery_failed", 401);
      },
    });
    const { user } = renderWithProviders(<LoginPage />, { route: "/login" });
    await signInAs(user, "ada@localhost:7575");
    await user.click(await screen.findByRole("button", { name: "Change address" }));
    await user.type(field("Email address"), "new@mail.example");
    await user.click(button("Send code"));
    expect(await screen.findByText("new@mail.example")).toBeInTheDocument();
    expect(bodyOf(fetchMock, "/api/v1/users/email")).toEqual({ username: "ada", password: "longenough1", email: "new@mail.example" });

    await user.type(field("Code"), "BAD");
    await user.click(button("Verify"));
    expect(await screen.findByText(/code isn't right/)).toBeInTheDocument();
    await user.clear(field("Code"));
    await user.type(field("Code"), "GOOD");
    await user.click(button("Verify"));
    expect(await screen.findByTestId("elsewhere")).toHaveTextContent("/dashboard");
  });
});

describe("RecoverPage", () => {
  const fill = async (user: User) => {
    await user.type(field("Handle"), "ada@localhost:7575");
    await user.type(field("Code"), "ABCD-EFGH");
    await user.type(field("New password"), "brand-new-1");
    await user.type(field("Confirm new password"), "brand-new-1");
  };

  it("sets the password with a code and hands over to signing in", async () => {
    const fetchMock = routeFetch({ "POST /api/v1/users/recover": { recovery_codes_left: 9 } });
    const { user } = renderWithProviders(<RecoverPage />, { route: "/recover?redirect=%2Fsettings" });
    await fill(user);
    await user.click(button("Set password"));
    expect(await screen.findByTestId("elsewhere")).toHaveTextContent("/login?redirect=%2Fsettings");
    expect(bodyOf(fetchMock, "/api/v1/users/recover")).toEqual({ username: "ada", recovery_code: "ABCD-EFGH", new_password: "brand-new-1" });
  });

  it("shows the new codes that come after the owner's reset code", async () => {
    routeFetch({ "POST /api/v1/users/recover": { recovery_codes: codes } });
    const { user } = renderWithProviders(<RecoverPage />, { route: "/recover" });
    await fill(user);
    await user.click(button("Set password"));
    expect(await screen.findByText("CODE-0009")).toBeInTheDocument();
    await user.click(button("I've saved them"));
    expect(await screen.findByTestId("elsewhere")).toHaveTextContent("/login");
  });

  it("puts a refused code on its field", async () => {
    routeFetch({ "POST /api/v1/users/recover": refusal("auth.recovery_failed", 401) });
    const { user } = renderWithProviders(<RecoverPage />, { route: "/recover" });
    await fill(user);
    await user.click(button("Set password"));
    expect(await screen.findByText(/don't match/)).toBeInTheDocument();
    expect(field("Code")).toBeInvalid();
  });

  it("offers a code by email only where the server sends email", async () => {
    const { unmount } = renderWithProviders(<RecoverPage />, { route: "/recover" });
    expect(screen.queryByRole("button", { name: "Email me one" })).not.toBeInTheDocument();
    unmount();
    preview!.sends_email = true;
    const fetchMock = routeFetch({ "POST /api/v1/users/recover/email": {} });
    const { user } = renderWithProviders(<RecoverPage />, { route: "/recover" });
    await user.type(field("Handle"), "ada@localhost:7575");
    await user.click(button("Email me one"));
    expect(await screen.findByText(/a code is on its way/)).toBeInTheDocument();
    expect(bodyOf(fetchMock, "/api/v1/users/recover/email")).toEqual({ username: "ada" });
  });
});
