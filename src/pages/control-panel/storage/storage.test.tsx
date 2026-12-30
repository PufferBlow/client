import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { FilePage, StorageOverview, StoredFile } from "../../../features/storage/types";
import { jsonResponse, routeFetch, signIn } from "../../../test/helpers";
import { renderWithProviders } from "../../../test/render";
import { ControlPanelPage } from "../ControlPanelPage";

beforeEach(() => signIn("tok"));

const MB = 1024 ** 2;
const owner = { user_id: "me", username: "ada", about: null, status: "online", accent_color: null, avatar_url: null, origin_server: "localhost:7575", roles_ids: ["owner"] };
const helper = { ...owner, roles_ids: ["mod"], resolved_privileges: ["view_files"] };
const mira = { user_id: "u1", username: "mira", avatar_url: null };

const file = (over: Partial<StoredFile>): StoredFile => ({
  id: "f1",
  name: "harbour.png",
  type: "image/png",
  kind: "image",
  size: 2 * MB,
  url: "/storage/f1",
  preview_url: null,
  uploaded_at: "2026-12-20T10:00:00Z",
  uploader: mira,
  state: "used",
  locked: false,
  places: [{ place: "channel", channel_id: "c1", channel_name: "photos", message_id: "m1", count: 1 }],
  ...over,
});
const files = [
  file({}),
  file({ id: "f2", name: "old.png", state: "unused", places: [] }),
  file({ id: "f3", name: "me.png", kind: "profile", locked: true, places: [{ place: "profile_picture", count: 1 }] }),
  file({ id: "f4", name: null, url: null, places: [{ place: "direct_message", count: 1 }] }),
];
const overview = (over: Partial<StorageOverview> = {}): StorageOverview => ({
  provider: "local",
  location: "/data",
  used_bytes: 500 * MB,
  limit_bytes: 1024 * MB,
  disk_free_bytes: 5000 * MB,
  disk_total_bytes: 9000 * MB,
  encrypted: false,
  files: 120,
  other_bytes: 0,
  kinds: [{ kind: "image", files: 120, bytes: 500 * MB }],
  unused: { files: 5, bytes: 20 * MB },
  loose: { files: 2, bytes: 3 * MB },
  people: [{ ...mira, files: 80, bytes: 300 * MB }],
  grace_hours: 24,
  ...over,
});
const page = (over: Partial<FilePage> = {}): FilePage => ({ files, total: 120, total_bytes: 500 * MB, page: 1, pages: 3, per_page: 50, ...over });

function open(me: object = owner, space: StorageOverview | Response = overview()) {
  const fetch = routeFetch({
    "POST /api/v1/users/profile": { user_data: me },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "Switchyard", version: "0.9.2", avatar_url: null, banner_url: null } },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
    "POST /api/v1/channels/list/": { channels: [] },
    "GET /api/v1/users/list": { users: [] },
    "GET /api/v1/storage/overview": space instanceof Response ? space : { storage: space },
    "GET /api/v1/storage/library": page(),
    "POST /api/v1/storage/library/delete": { deleted: ["f2"], kept: [], freed_bytes: 2 * MB },
    "POST /api/v1/storage/library/clear-unused": { deleted_count: 5, freed_bytes: 20 * MB },
    "PUT /api/v1/storage/limit": { limit_bytes: 1 },
  });
  const calls = (part: string) => fetch.mock.calls.filter(([url]) => String(url).includes(part));
  const sent = (part: string) => JSON.parse(String((calls(part).at(-1)?.[1] as RequestInit).body)) as Record<string, unknown>;
  const asked = () => new URL(String(calls("/storage/library?").at(-1)![0])).searchParams;
  return { ...renderWithProviders(<ControlPanelPage />, { route: "/control-panel/storage", path: "/control-panel/:section?" }), calls, sent, asked };
}

describe("the Storage page", () => {
  it("says how full the server is and lists files with where each is used", async () => {
    open();
    expect(await screen.findByRole("img", { name: "500 MB of 1 GB used" })).toBeInTheDocument();
    const list = within(await screen.findByRole("list", { name: "Stored files" }));
    expect(list.getByText("#photos")).toBeInTheDocument();
    expect(list.getByText("Not used")).toBeInTheDocument();
    expect(list.getByText("File from a direct message")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 3" })).toBeInTheDocument();
  });

  it("asks the server for the next page, and goes back to the first when the search changes", async () => {
    const { user, asked } = open();
    await user.click(await screen.findByRole("button", { name: "Next page" }));
    await waitFor(() => expect(asked().get("page")).toBe("2"));
    await user.type(screen.getByRole("textbox", { name: "Search files by name" }), "harb");
    await waitFor(() => expect(asked().get("q")).toBe("harb"));
    expect(asked().get("page")).toBe("1");
  });

  it("narrows to a kind or a person, and shows everything again", async () => {
    const { user, asked } = open();
    await user.click(await screen.findByRole("button", { name: /^Images/ }));
    await waitFor(() => expect(asked().get("kind")).toBe("image"));
    await user.click(screen.getByRole("button", { name: /^mira 300 MB|mira.*300 MB/ }));
    await waitFor(() => expect(asked().get("uploader")).toBe("u1"));
    await user.click(await screen.findByRole("button", { name: "Show everything" }));
    expect(screen.queryByRole("button", { name: "Show everything" })).not.toBeInTheDocument();
  });

  it("deletes what is ticked after saying what will stop loading, and never offers a picture in use", async () => {
    const { user, sent } = open();
    expect(await screen.findByRole("checkbox", { name: "Select me.png" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Select harbour.png" }));
    await user.click(screen.getByRole("checkbox", { name: "Select old.png" }));
    await user.click(screen.getByRole("button", { name: "Delete…" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete 2 files?" }));
    expect(dialog.getByText(/1 file is still in messages/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(sent("/library/delete")).toMatchObject({ ids: ["f1", "f2"] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens a file, and explains a private one instead of showing it", async () => {
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: /File from a direct message/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/its name and contents are not shown/)).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Download" })).not.toBeInTheDocument();
  });

  it("clears out unused files, and loose ones only when ticked", async () => {
    const { user, sent } = open();
    await user.click(await screen.findByRole("button", { name: "Clear out…" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete 5 files?" }));
    expect(dialog.getByRole("checkbox")).not.toBeChecked();
    await user.click(dialog.getByRole("button", { name: "Delete 5 files" }));
    await waitFor(() => expect(sent("/clear-unused")).toMatchObject({ include_loose: false }));
  });

  it("will not set a limit below what is stored", async () => {
    const { user, sent } = open(owner, overview({ used_bytes: 3 * 1024 * MB, limit_bytes: 10 * 1024 * MB }));
    await user.click(await screen.findByRole("button", { name: "Change limit" }));
    const input = await screen.findByRole("textbox", { name: "Limit in GB" });
    await user.clear(input);
    await user.type(input, "2");
    expect(screen.getByRole("button", { name: "Save limit" })).toBeDisabled();
    await user.clear(input);
    await user.type(input, "20");
    await user.click(screen.getByRole("button", { name: "Save limit" }));
    await waitFor(() => expect(sent("/storage/limit")).toMatchObject({ limit_gb: 20 }));
  });

  it("only looks for someone who may only look", async () => {
    open(helper);
    expect(await screen.findByRole("list", { name: "Stored files" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Clear out|Change limit/ })).not.toBeInTheDocument();
  });

  it("says when the server is from before this screen", async () => {
    open(owner, jsonResponse({ detail: "Not Found" }, 404));
    expect(await screen.findByText("This server is too old for this screen")).toBeInTheDocument();
  });
});
