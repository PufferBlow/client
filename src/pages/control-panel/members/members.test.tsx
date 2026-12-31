import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { pageSlots } from "../../../components/ui/pageSlots";
import { type Member, type MemberQuery, pageOf } from "../../../features/admin/members";
import { fromNow, lastSeen } from "../../../features/members/lastSeen";
import { jsonResponse, requestLog, routeFetch, signIn } from "../../../test/helpers";
import { renderWithProviders } from "../../../test/render";
import { ControlPanelPage } from "../ControlPanelPage";

beforeEach(() => signIn("tok"));

const free = { is_banned: false, ban_reason: null, banned_at: null, is_timed_out: false, timeout_until: null, timeout_reason: null, by: null };
const person = (id: string, more: Partial<Member> = {}): Member => ({
  user_id: id,
  username: id,
  avatar_url: null,
  status: "offline",
  origin_server: "localhost:7575",
  membership_status: "active",
  created_at: "2030-01-01T10:00:00Z",
  last_seen: "2030-01-01T10:00:00Z",
  roles_ids: ["user"],
  resolved_roles: [{ role_id: "user", role_name: "Regular User", privileges_ids: ["send_messages"] }],
  moderation_state: free,
  ...more,
});
const ada = person("ada", { status: "online", roles_ids: ["owner"], resolved_roles: [{ role_id: "owner", role_name: "Owner" }] });
const grace = person("grace");
const mod = person("otto", { roles_ids: ["moderator"], resolved_roles: [{ role_id: "moderator", role_name: "Moderator", privileges_ids: ["kick_users", "ban_users"] }] });

const viewer = (member: Member, privileges: string[] = []) => ({ ...member, about: null, accent_color: null, resolved_privileges: privileges });
const role = (role_id: string, role_name: string, privileges_ids: string[] = []) => ({ role_id, role_name, privileges_ids, is_system: false, user_count: 0 });

const pageWith = (members: Member[], more: Record<string, unknown> = {}) => ({
  members,
  counts: { active: members.length, timed_out: 0, banned: 0, removed: 0 },
  page: 1,
  pages: 1,
  per_page: 20,
  ...more,
});

function backend(extra: Record<string, unknown> = {}) {
  return routeFetch({
    "POST /api/v1/users/profile": { user_data: viewer(ada) },
    "GET /api/v1/system/server-info": { server_info: { server_id: "localhost:7575", server_name: "Test Server", version: "1", members_count: 3, online_members: 1, is_private: false } },
    "GET /api/v1/server/join-requests": { requests: [], pending: 0, join_mode: "open" },
    "GET /api/v1/server/members": pageWith([ada, grace, mod]),
    "POST /api/v1/system/roles/list": { roles: [role("owner", "Owner"), role("user", "Regular User"), role("helper", "Helper", ["mute_users"])] },
    ...extra,
  });
}

const render = (search = "") => renderWithProviders(<ControlPanelPage />, { route: `/control-panel/members${search}`, path: "/control-panel/:section?" });
type User = ReturnType<typeof render>["user"];

/** What the instance was last asked for. */
const asked = (fetchMock: ReturnType<typeof routeFetch>) => {
  const url = fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((u) => u.pathname === "/api/v1/server/members").at(-1)!;
  const { auth_token: _, per_page: __, ...rest } = Object.fromEntries(url.searchParams);
  return rest;
};
const bodyOf = (fetchMock: ReturnType<typeof routeFetch>, route: string) => {
  const call = fetchMock.mock.calls.find(([input, init]) => `${init?.method ?? "GET"} ${new URL(String(input)).pathname}` === route);
  return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
};
async function openMenu(user: User, name: string) {
  await user.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  return within(await screen.findByRole("menu"));
}
const itemsOf = (menu: Awaited<ReturnType<typeof openMenu>>) => menu.getAllByRole("menuitem").map((item) => item.textContent);
const ALWAYS = ["See in the audit log", "Copy user ID"];

describe("the member list", () => {
  it("shows the page the instance gave, and how much there is in all", async () => {
    const fetchMock = backend({ "GET /api/v1/server/members": pageWith([ada, grace], { counts: { active: 19916, timed_out: 7, banned: 41, removed: 45 }, pages: 996 }) });
    render();
    const table = await screen.findByRole("table");
    expect(within(table).getByText("Owner")).toBeInTheDocument();
    expect(within(table).getByText("Online")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Banned\s*41/ })).toBeInTheDocument();
    expect(screen.getByText("1–20 of 19,916")).toBeInTheDocument();
    expect(requestLog(fetchMock)).not.toContain("GET /api/v1/users/list");
    const request = fetchMock.mock.calls.map(([input]) => new URL(String(input))).find((u) => u.pathname === "/api/v1/server/members")!;
    expect(request.searchParams.get("per_page")).toBe("20");
  });

  it("asks for another page, and a new search starts from the first", async () => {
    const answer = (url: URL) => jsonResponse(pageWith([grace], { counts: { active: 200, timed_out: 0, banned: 0, removed: 0 }, page: Number(url.searchParams.get("page")), pages: 10 }));
    const fetchMock = backend({ "GET /api/v1/server/members": answer });
    const { user } = render();
    await user.click(await screen.findByRole("button", { name: "Page 3" }));
    expect(await screen.findByText("41–60 of 200")).toBeInTheDocument();
    expect(asked(fetchMock)).toEqual({ state: "active", sort: "name", page: "3" });

    await user.type(screen.getByRole("searchbox", { name: "Search members" }), "gra");
    await waitFor(() => expect(asked(fetchMock)).toEqual({ q: "gra", state: "active", sort: "name", page: "1" }));
    // One question for the word, not one for each letter.
    expect(requestLog(fetchMock).filter((r) => r === "GET /api/v1/server/members")).toHaveLength(3);
  });

  it("opens where the address says", async () => {
    const fetchMock = backend();
    render("?show=banned&sort=newest&page=2&q=x&role=helper");
    await screen.findByRole("tab", { name: /Banned/, selected: true });
    expect(asked(fetchMock)).toEqual({ q: "x", role: "helper", state: "banned", sort: "newest", page: "2" });
  });

  it("says why, by whom and since when for the banned", async () => {
    const banned = person("spammer", { moderation_state: { ...free, is_banned: true, ban_reason: "Posting links", banned_at: "2030-01-02T10:00:00Z", by: "otto" } });
    const fetchMock = backend({
      "GET /api/v1/server/members": pageWith([banned], { counts: { active: 0, timed_out: 0, banned: 1, removed: 0 } }),
      "DELETE /api/v1/moderation/users/spammer/ban": { status_code: 200 },
    });
    const { user } = render("?show=banned");
    expect(await screen.findByText("Posting links")).toBeInTheDocument();
    expect(screen.getByText("otto")).toBeInTheDocument();
    const menu = await openMenu(user, "spammer");
    expect(itemsOf(menu)).toEqual(["Unban…", ...ALWAYS]);
    await user.click(menu.getByRole("menuitem", { name: "Unban…" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Unban" }));
    await waitFor(() => expect(requestLog(fetchMock)).toContain("DELETE /api/v1/moderation/users/spammer/ban"));
  });

  it("offers a way back from a search that finds nobody", async () => {
    const fetchMock = backend({ "GET /api/v1/server/members": (url: URL) => jsonResponse(pageWith(url.searchParams.get("q") ? [] : [grace])) });
    const { user } = render("?q=zzz");
    expect(await screen.findByText("No one matches")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findByText("grace")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search members" })).toHaveValue("");
    expect(asked(fetchMock)).not.toHaveProperty("q");
  });

  it("pages the whole list itself on an instance that cannot", async () => {
    backend({
      "GET /api/v1/server/members": jsonResponse({ detail: "Not Found" }, 404),
      "GET /api/v1/users/list": { users: [ada, grace, person("linus")] },
      "POST /api/v1/system/recent-activity": {
        activities: [{ id: "a", type: "user_banned", title: "", description: "", timestamp: "2030-01-01T00:00:00Z", user: null, metadata: { target_user_id: "linus" } }],
      },
    });
    render();
    expect(await screen.findByText("grace")).toBeInTheDocument();
    expect(screen.queryByText("linus")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Banned\s*1/ })).toBeInTheDocument();
  });
});

describe("what can be done to someone", () => {
  it("offers the owner everything, and nothing against the owner", async () => {
    backend();
    const { user } = render();
    expect(itemsOf(await openMenu(user, "grace"))).toEqual(["Change roles…", "Time out…", "Make a password reset code…", "Remove from server…", "Ban…", ...ALWAYS]);
    await user.keyboard("{Escape}");
    expect(itemsOf(await openMenu(user, "ada"))).toEqual(ALWAYS);
  });

  it("offers a moderator what their role allows, and not removing another moderator", async () => {
    const fetchMock = backend({
      "POST /api/v1/users/profile": { user_data: viewer({ ...mod, user_id: "me", username: "me" }, ["kick_users", "ban_users", "mute_users"]) },
      "GET /api/v1/server/members": pageWith([grace, mod]),
    });
    const { user } = render();
    expect(itemsOf(await openMenu(user, "grace"))).toEqual(["Time out…", "Remove from server…", "Ban…", "Copy user ID"]);
    await user.keyboard("{Escape}");
    expect(itemsOf(await openMenu(user, "otto"))).toEqual(["Time out…", "Ban…", "Copy user ID"]);
    expect(screen.queryByRole("combobox", { name: "Role", hidden: true })).not.toBeInTheDocument();
    expect(requestLog(fetchMock)).not.toContain("POST /api/v1/system/roles/list");
  });

  it("makes a reset code to hand over, but not for someone whose password is on another server", async () => {
    const away = person("linus", { origin_server: "reef.example" });
    const fetchMock = backend({
      "GET /api/v1/server/members": pageWith([ada, grace, away]),
      "POST /api/v1/users/grace/reset-code": jsonResponse({ reset_code: "WXYZ-1234", expires_at: "2099-01-01T00:00:00Z" }, 201),
    });
    const { user } = render();
    expect(itemsOf(await openMenu(user, "linus"))).not.toContain("Make a password reset code…");
    await user.keyboard("{Escape}");
    await user.click((await openMenu(user, "grace")).getByRole("menuitem", { name: "Make a password reset code…" }));
    expect(requestLog(fetchMock)).not.toContain("POST /api/v1/users/grace/reset-code");
    await user.click(await screen.findByRole("button", { name: "Make code" }));
    expect(await screen.findByText("WXYZ-1234")).toBeInTheDocument();
  });

  it("gives a role, keeping the ones that are not shown", async () => {
    const fetchMock = backend({ "PUT /api/v1/system/users/grace/roles": { status_code: 200 } });
    const { user } = render();
    await user.click((await openMenu(user, "grace")).getByRole("menuitem", { name: "Change roles…" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(1);
    await user.click(within(dialog).getByLabelText("Helper"));
    await user.click(within(dialog).getByRole("button", { name: "Save roles" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bodyOf(fetchMock, "PUT /api/v1/system/users/grace/roles")).toEqual({ auth_token: "tok", roles_ids: ["user", "helper"] });
  });

  it("does not let someone give a role that can do more than they can", async () => {
    backend({ "POST /api/v1/users/profile": { user_data: viewer({ ...mod, user_id: "me" }, ["manage_server_privileges"]) } });
    const { user } = render();
    await user.click((await openMenu(user, "grace")).getByRole("menuitem", { name: "Change roles…" }));
    expect(await screen.findByLabelText("Helper")).toBeDisabled();
  });

  it("times someone out with a reason, then asks for the list again", async () => {
    const fetchMock = backend({ "POST /api/v1/moderation/users/grace/timeout": jsonResponse({ expires_at: "x" }, 201) });
    const { user } = render();
    await user.click((await openMenu(user, "grace")).getByRole("menuitem", { name: "Time out…" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "1 day" }));
    await user.type(within(dialog).getByLabelText("Reason"), "spam");
    await user.click(within(dialog).getByRole("button", { name: "Time out" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bodyOf(fetchMock, "POST /api/v1/moderation/users/grace/timeout")).toEqual({ auth_token: "tok", duration_minutes: 1440, reason: "spam" });
    await waitFor(() => expect(requestLog(fetchMock).filter((r) => r === "GET /api/v1/server/members")).toHaveLength(2));
  });

  it("removes someone, and lets them back in", async () => {
    const fetchMock = backend({
      "POST /api/v1/server/members/grace/kick": { status_code: 200 },
      "POST /api/v1/server/members/linus/reinstate": { status_code: 200 },
      "GET /api/v1/server/members": pageWith([grace, person("linus", { membership_status: "kicked" })]),
    });
    const { user } = render();
    await user.click((await openMenu(user, "grace")).getByRole("menuitem", { name: "Remove from server…" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(requestLog(fetchMock)).toContain("POST /api/v1/server/members/grace/kick"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const menu = await openMenu(user, "linus");
    expect(itemsOf(menu)).toEqual(["Let back in…", "Ban…", ...ALWAYS]);
    await user.click(menu.getByRole("menuitem", { name: "Let back in…" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Let back in" }));
    await waitFor(() => expect(requestLog(fetchMock)).toContain("POST /api/v1/server/members/linus/reinstate"));
  });
});

describe("helpers", () => {
  const query: MemberQuery = { q: "", role: "", state: "active", sort: "name", page: 1 };

  it("pages, sorts and counts like the instance does", () => {
    const many = Array.from({ length: 120 }, (_, i) => person(`fish${String(i).padStart(3, "0")}`, { created_at: new Date(Date.UTC(2030, 0, 1, 0, i)).toISOString() }));
    const last = pageOf(many, { ...query, page: 99 });
    expect([last.page, last.pages, last.members.length]).toEqual([6, 6, 20]);
    expect(pageOf(many, { ...query, sort: "newest" }).members[0]!.username).toBe("fish119");
    const mixed = [
      person("a", { membership_status: "kicked" }),
      person("b", { moderation_state: { ...free, is_timed_out: true } }),
      person("c", { membership_status: "remote" }),
      person("d", { membership_status: "kicked", moderation_state: { ...free, is_banned: true } }),
    ];
    expect(pageOf(mixed, query).counts).toEqual({ active: 1, timed_out: 1, banned: 1, removed: 1 });
  });

  it("keeps the page buttons in place", () => {
    expect(pageSlots(1, 3)).toEqual([1, 2, 3]);
    expect(pageSlots(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageSlots(9, 20)).toEqual([1, null, 8, 9, 10, null, 20]);
    expect(pageSlots(17, 20)).toEqual([1, null, 16, 17, 18, 19, 20]);
  });

  it("says when in words", () => {
    const now = Date.parse("2030-01-10T12:00:00Z");
    expect(fromNow("2030-01-07T11:00:00Z", now)).toBe("3 days ago");
    expect(fromNow("2030-01-10T14:30:00Z", now)).toBe("in 2 hours");
    expect(fromNow("2030-01-10T11:59:40Z", now)).toBe("just now");
    expect(lastSeen({ status: "idle", last_seen: null }, now)).toBe("Idle");
    expect(lastSeen({ status: "offline", last_seen: null }, now)).toBe("Offline");
  });
});
