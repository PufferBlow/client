import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PERMISSION_GROUPS, permissionGroups, permissionSummary } from "../../../features/admin/permissions";
import { jsonResponse, routeFetch, signIn } from "../../../test/helpers";
import { renderWithProviders } from "../../../test/render";
import { stubXhrOverFetch } from "../../../test/xhrOverFetch";
import { ControlPanelPage } from "../ControlPanelPage";

beforeEach(() => {
  signIn("tok");
  stubXhrOverFetch();
});

const owner = {
  user_id: "me",
  username: "ada",
  about: null,
  status: "online",
  accent_color: null,
  avatar_url: null,
  origin_server: "localhost:7575",
  roles_ids: ["owner"],
  resolved_roles: [{ role_id: "owner", role_name: "Owner", is_system: true }],
  resolved_privileges: ["manage_server_settings"],
};
const grace = { ...owner, user_id: "u2", username: "grace", roles_ids: ["user", "coach"], resolved_roles: [], resolved_privileges: [] };
const linus = { ...grace, user_id: "u3", username: "linus", roles_ids: ["user"] };
const gone = { ...linus, user_id: "u4", username: "zed", membership_status: "kicked" };

const editable = { can_edit: true, can_delete: false };
const roles = [
  { role_id: "owner", role_name: "Owner", privileges_ids: ["manage_server_settings"], is_system: true, user_count: 1, badge: { tier: "staff", tone: "brass", glyph: "crown" }, can_edit: false, can_delete: false },
  { role_id: "moderator", role_name: "Moderator", privileges_ids: ["mute_users", "ban_users"], is_system: true, user_count: 0, badge: { tier: "staff", tone: "sky", glyph: "shield" }, ...editable },
  { role_id: "user", role_name: "Regular User", privileges_ids: ["send_messages"], is_system: true, user_count: 3, badge: null, ...editable },
  { role_id: "coach", role_name: "Coach", privileges_ids: ["create_channels"], is_system: false, user_count: 1, badge: { tier: "community", tone: "violet", glyph: "target" }, can_edit: true, can_delete: true },
  { role_id: "plain", role_name: "Plain", privileges_ids: [], is_system: false, user_count: 0, badge: null, can_edit: true, can_delete: true },
];
const catalog = PERMISSION_GROUPS.flatMap((g) => g.items.map((item) => ({ privilege_id: item.id, privilege_name: item.name, category: "" })));

const backend = (extra: Record<string, unknown> = {}) =>
  routeFetch({
    "POST /api/v1/users/profile": { user_data: owner },
    "GET /api/v1/system/server-info": { server_info: { server_id: "localhost:7575", server_name: "Test", version: "1", avatar_url: null, banner_url: null, members_count: 3, online_members: 1 } },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
    "POST /api/v1/channels/list/": { channels: [] },
    "GET /api/v1/users/list": { users: [owner, grace, linus, gone] },
    "POST /api/v1/system/roles/list": { roles },
    "POST /api/v1/system/privileges/list": { privileges: catalog },
    ...extra,
  });

const renderRoles = () => renderWithProviders(<ControlPanelPage />, { route: "/control-panel/roles", path: "/control-panel/:section?" });
const open = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => user.click(await screen.findByRole("button", { name }));
const bodyOf = (fetchMock: ReturnType<typeof routeFetch>, route: string) => {
  const call = fetchMock.mock.calls.find(([input, init]) => `${init?.method ?? "GET"} ${new URL(String(input)).pathname}` === route);
  return call ? (JSON.parse(String(call[1]!.body)) as Record<string, unknown>) : undefined;
};

describe("permissions in words", () => {
  it("sums a role up in a line", () => {
    expect(permissionSummary([])).toBe("A title and a badge. Nothing extra allowed.");
    expect(permissionSummary(["ban_users"])).toBe("Can ban people.");
    expect(permissionSummary(["ban_users", "mute_users"])).toBe("Can time people out and ban people.");
    expect(permissionSummary(["ban_users", "mute_users", "kick_users", "delete_messages"])).toBe("Can delete messages, time people out and 2 more.");
  });

  it("offers only what the server has, hides what never worked, and keeps ones it does not know", () => {
    const groups = permissionGroups([
      { privilege_id: "ban_users", privilege_name: "Ban users" },
      { privilege_id: "view_users", privilege_name: "View Users" },
      { privilege_id: "brew_tea", privilege_name: "Brew tea" },
    ]);
    expect(groups.map((g) => [g.name, g.items.map((item) => item.name)])).toEqual([
      ["Looking after people", ["Ban people"]],
      ["Other", ["Brew tea"]],
    ]);
  });
});

describe("the list of roles", () => {
  it("has Everyone apart, and says what each role does and who has it", async () => {
    backend();
    renderRoles();
    expect(await screen.findByRole("button", { name: /^Everyone\s*What all 3 members can do/ })).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Your roles" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(within(list).getByRole("button", { name: /^Owner\s*Can do everything\.\s*1 member$/ }).querySelector("svg")).toHaveAttribute("data-tier", "staff");
    expect(within(list).getByRole("button", { name: /^Coach\s*Can create channels\.\s*1 member$/ })).toBeInTheDocument();
    expect(within(list).getByRole("button", { name: /^Plain\s*A title and a badge\. Nothing extra allowed\.\s*0 members$/ })).toBeInTheDocument();
  });
});

describe("a new role", () => {
  it("is a name, a colour and a starting point, and opens once made", async () => {
    const user = userEvent.setup();
    const made = { role_id: "host", role_name: "Host", privileges_ids: ["create_channels", "edit_channels", "moderate_content"], is_system: false, user_count: 0, badge: { tier: "staff", tone: "sage", glyph: "star" }, can_edit: true, can_delete: true };
    const fetchMock = backend({ "POST /api/v1/system/roles": jsonResponse({ role: made }, 201) });
    renderRoles();
    await open(user, /^New role/);
    expect(screen.getByRole("button", { name: "Create role" })).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "Host");
    await user.click(screen.getByRole("button", { name: "Colour: sage" }));
    await user.click(screen.getByRole("button", { name: "Event host" }));
    await user.click(screen.getByRole("button", { name: "Create role" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Host" })).toBeInTheDocument();
    const body = bodyOf(fetchMock, "POST /api/v1/system/roles")!;
    expect(body).toMatchObject({ role_name: "Host", privileges_ids: ["create_channels", "edit_channels", "moderate_content"], badge: made.badge });
  });

  it("gives the badge spines when the starting point can moderate", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "POST /api/v1/system/roles": jsonResponse({ role: roles[3] }, 201) });
    renderRoles();
    await open(user, /^New role/);
    await user.type(screen.getByLabelText("Name"), "Deputy");
    await user.click(screen.getByRole("button", { name: "Same as Moderator" }));
    await user.click(screen.getByRole("button", { name: "Create role" }));
    await waitFor(() => expect(bodyOf(fetchMock, "POST /api/v1/system/roles")).toMatchObject({ privileges_ids: ["mute_users", "ban_users"], badge: { tier: "staff", tone: "violet", glyph: "shield" } }));
  });

  it("says why it could not be made and keeps what was typed", async () => {
    const user = userEvent.setup();
    backend({ "POST /api/v1/system/roles": jsonResponse({ detail: "A role with this name already exists." }, 409) });
    renderRoles();
    await open(user, /^New role/);
    await user.type(screen.getByLabelText("Name"), "Coach");
    await user.click(screen.getByRole("button", { name: "Create role" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Coach");
  });
});

describe("a role's page", () => {
  it("saves permissions, and the shape the badge earns with them", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "PUT /api/v1/system/roles/coach": { role: roles[3] } });
    renderRoles();
    await open(user, /^Coach/);
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Time people out" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument());
    expect(bodyOf(fetchMock, "PUT /api/v1/system/roles/coach")).toEqual({
      auth_token: "tok",
      role_name: "Coach",
      privileges_ids: ["create_channels", "mute_users"],
      badge: { tier: "staff", tone: "violet", glyph: "target" },
    });
  });

  it("sends nothing about the badge when it stays as it is", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "PUT /api/v1/system/roles/coach": { role: roles[3] } });
    renderRoles();
    await open(user, /^Coach/);
    await user.click(screen.getByRole("switch", { name: "Edit channels" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/roles/coach")).toEqual({ auth_token: "tok", role_name: "Coach", privileges_ids: ["create_channels", "edit_channels"] }));
  });

  it("does not leave with unsaved changes until they are saved or discarded", async () => {
    const user = userEvent.setup();
    backend();
    renderRoles();
    await open(user, /^Coach/);
    await user.click(screen.getByRole("switch", { name: "Edit channels" }));
    await user.click(screen.getByRole("button", { name: "All roles" }));
    expect(screen.getByRole("status")).toHaveTextContent("Save or discard your changes first.");
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByRole("switch", { name: "Edit channels" })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "All roles" }));
    expect(await screen.findByRole("region", { name: "Your roles" })).toBeInTheDocument();
  });

  it("shows what everyone can already do as on and fixed", async () => {
    const user = userEvent.setup();
    backend();
    renderRoles();
    await open(user, /^Coach/);
    const sends = screen.getByRole("switch", { name: "Send messages" });
    expect(sends).toBeChecked();
    expect(sends).toBeDisabled();
    expect(sends).toHaveAccessibleDescription("Everyone can already do this.");
  });

  it("finds a permission by its words", async () => {
    const user = userEvent.setup();
    backend();
    renderRoles();
    await open(user, /^Coach/);
    await user.type(screen.getByLabelText("Find a permission"), "ban lifted");
    expect(screen.getByText(/No permission matches/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Find a permission"));
    await user.type(screen.getByLabelText("Find a permission"), "until the ban");
    expect(screen.getAllByRole("switch")).toHaveLength(1);
  });

  it("lets Everyone and Moderator be changed, and leaves the owner with nothing to switch", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "PUT /api/v1/system/roles/user": { role: roles[2] } });
    renderRoles();
    await open(user, /^Everyone/);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Attach files" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/roles/user")).toMatchObject({ role_name: "Regular User", privileges_ids: ["send_messages", "upload_files"] }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "All roles" }));
    await open(user, /^Moderator/);
    expect(screen.getByRole("switch", { name: "Ban people" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All roles" }));
    await open(user, /^Owner/);
    expect(screen.getByText("The owner can do everything")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("copies a role under a free name", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "POST /api/v1/system/roles": jsonResponse({ role: { ...roles[3], role_id: "c2", role_name: "Coach copy", user_count: 0 } }, 201) });
    renderRoles();
    await open(user, /^Coach/);
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Coach copy" })).toBeInTheDocument();
    expect(bodyOf(fetchMock, "POST /api/v1/system/roles")).toMatchObject({ role_name: "Coach copy", privileges_ids: ["create_channels"], badge: roles[3]!.badge });
  });

  it("deletes a role people have, after saying what that does to them", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "DELETE /api/v1/system/roles/coach": { status_code: 200 } });
    renderRoles();
    await open(user, /^Coach/);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Coach?" });
    expect(within(dialog).getByText(/1 member will lose it/)).toBeInTheDocument();
    expect(bodyOf(fetchMock, "DELETE /api/v1/system/roles/coach")).toBeUndefined();
    await user.click(within(dialog).getByRole("button", { name: "Delete role" }));
    expect(await screen.findByRole("region", { name: "Your roles" })).toBeInTheDocument();
  });
});

describe("a role's look", () => {
  const openLook = async (user: ReturnType<typeof userEvent.setup>) => {
    await open(user, /^Coach/);
    await user.click(screen.getByRole("tab", { name: "Look" }));
  };

  it("changes the name, colour and icon, and previews them", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "PUT /api/v1/system/roles/coach": { role: roles[3] } });
    renderRoles();
    await openLook(user);
    await user.clear(screen.getByLabelText("Name"));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "Trainer");
    await user.click(screen.getByRole("button", { name: "Icon: star" }));
    await user.click(screen.getByRole("button", { name: "Colour: sky" }));
    expect(within(screen.getByRole("group", { name: "Preview in chat" })).getByText("Trainer")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/roles/coach")).toMatchObject({ role_name: "Trainer", badge: { tier: "community", tone: "sky", glyph: "star" } }));
  });

  it("takes a badge off", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "PUT /api/v1/system/roles/coach": { role: { ...roles[3], badge: null } } });
    renderRoles();
    await openLook(user);
    await user.click(screen.getByRole("button", { name: "Remove badge" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/roles/coach")).toEqual({ auth_token: "tok", role_name: "Coach", privileges_ids: ["create_channels"], remove_badge: true }));
  });

  it("uploads a picture for the badge and uses it", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "POST /api/v1/system/role-badge-images": jsonResponse({ url: "/storage/abc" }, 201), "PUT /api/v1/system/roles/coach": { role: roles[3] } });
    renderRoles();
    await openLook(user);
    await user.upload(screen.getByLabelText("Badge picture file"), new File([new Uint8Array(1000)], "badge.png", { type: "image/png" }));
    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/roles/coach")?.badge).toEqual({ tier: "community", tone: "violet", glyph: "image", image_url: "/storage/abc" }));
  });

  it("refuses a picture that is not a PNG or is too big, before sending it", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const fetchMock = backend();
    renderRoles();
    await openLook(user);
    await user.upload(screen.getByLabelText("Badge picture file"), new File([new Uint8Array(100)], "badge.gif", { type: "image/gif" }));
    expect(await screen.findByText("A badge picture must be a PNG.")).toBeInTheDocument();
    await user.upload(screen.getByLabelText("Badge picture file"), new File([new Uint8Array(300 * 1024)], "big.png", { type: "image/png" }));
    expect(await screen.findByText("The picture is larger than 256 KB.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("role-badge-images"))).toBe(false);
  });
});

describe("a role's members", () => {
  it("adds and removes people, keeping their other roles", async () => {
    const user = userEvent.setup();
    const fetchMock = backend({ "PUT /api/v1/system/users/u3/roles": { status_code: 200 }, "PUT /api/v1/system/users/u2/roles": { status_code: 200 } });
    renderRoles();
    await open(user, /^Coach/);
    await user.click(screen.getByRole("tab", { name: "Members" }));
    await user.click(screen.getByRole("button", { name: "Add people" }));
    expect(screen.queryByRole("button", { name: "Add zed" })).not.toBeInTheDocument(); // was removed from the server
    await user.click(screen.getByRole("button", { name: "Add linus" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/users/u3/roles")).toMatchObject({ roles_ids: ["user", "coach"] }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove grace" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Remove grace" }));
    await waitFor(() => expect(bodyOf(fetchMock, "PUT /api/v1/system/users/u2/roles")).toMatchObject({ roles_ids: ["user"] }));
  });
});

describe("someone who manages roles but is not the owner", () => {
  const manager = { ...owner, roles_ids: ["user", "lead"], resolved_roles: [{ role_id: "lead", role_name: "Lead" }], resolved_privileges: ["send_messages", "manage_server_privileges", "create_channels", "edit_channels"] };

  it("can hand out only what they can do, and only looks at roles above them", async () => {
    const user = userEvent.setup();
    backend({ "POST /api/v1/users/profile": { user_data: manager } });
    renderRoles();
    await open(user, /^Coach/);
    expect(screen.getByRole("switch", { name: "Edit channels" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Ban people" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Ban people" })).toHaveAccessibleDescription(/can't give it to others/);

    await user.click(screen.getByRole("button", { name: "All roles" }));
    await open(user, /^Moderator/);
    expect(screen.getByText(/you can look at it but not change it/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Members" }));
    expect(screen.queryByRole("button", { name: "Add people" })).not.toBeInTheDocument();
  });

  it("sees only the control panel screens their roles open", async () => {
    backend({ "POST /api/v1/users/profile": { user_data: manager } });
    renderRoles();
    const nav = await screen.findByRole("navigation", { name: /control panel|sections/i });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Back to app", "Members", "Roles"]);
  });
});

describe("a server from before roles were loosened", () => {
  it("keeps built-in roles as they are and will not delete one that is in use", async () => {
    const user = userEvent.setup();
    backend({ "POST /api/v1/system/roles/list": { roles: roles.map(({ can_edit: _e, can_delete: _d, ...role }) => role) } });
    renderRoles();
    await open(user, /^Moderator/);
    expect(screen.getByText(/built-in roles can't be changed/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Ban people" })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "Members" }));
    expect(screen.getByRole("button", { name: "Add people" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All roles" }));
    await open(user, /^Coach/);
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Send messages" })).toBeEnabled();
  });
});
