import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { AuditLogEntry } from "../../../features/admin/auditLog";
import { fieldLabel, sentenceOf, valueLabel } from "../../../features/admin/auditWords";
import { jsonResponse, routeFetch, signIn } from "../../../test/helpers";
import { renderWithProviders } from "../../../test/render";
import { AuditSection } from "./AuditSection";

beforeEach(() => signIn("tok"));

const person = (id: string, name: string | null) => ({ kind: "person" as const, id, name, avatar_url: null });
const ada = person("me", "ada");
const grace = person("u2", "grace");

let nextId = 0;
const entry = (over: Partial<AuditLogEntry>): AuditLogEntry => ({
  id: `e${nextId++}`,
  action: "user_banned",
  group: "people",
  title: "User grace banned",
  created_at: "2030-01-03T10:00:00Z",
  actor: ada,
  target: null,
  channel: null,
  changes: [],
  details: {},
  ...over,
});
const page = (entries: AuditLogEntry[], next_cursor: number | null = null, who: unknown = null) => ({ entries, next_cursor, person: who });

const LOG = "GET /api/v1/system/audit-log";
const show = (route = "/control-panel/audit") => renderWithProviders(<AuditSection />, { route });
const asked = (fetchMock: ReturnType<typeof routeFetch>) =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((u) => u.pathname.endsWith("/audit-log")).map((u) => Object.fromEntries(u.searchParams));

/** The same without how many to a page. */
const queries = (fetchMock: ReturnType<typeof routeFetch>) => asked(fetchMock).map(({ limit: _, ...rest }) => rest);

describe("the audit log", () => {
  it("says who did what to whom, why, and what changed, a day at a time", async () => {
    routeFetch({
      [LOG]: page([
        entry({ target: grace, details: { reason: "spam" } }),
        entry({
          action: "role_updated",
          group: "roles",
          created_at: "2030-01-01T10:00:00Z",
          target: { kind: "role", id: "helper", name: "Helper" },
          changes: [
            { field: "role_name", before: "Assistant", after: "Helper" },
            { field: "privileges", added: ["ban_users"], removed: ["mute_users"] },
          ],
        }),
      ]),
    });
    show();
    const [banned, role] = await screen.findAllByRole("listitem").then((all) => all.filter((li) => li.querySelector("time")));
    expect(banned).toHaveTextContent("ada banned grace");
    expect(within(banned!).getByText("“spam”")).toBeInTheDocument();
    expect(role).toHaveTextContent("ada changed the role Helper");
    expect(role).toHaveTextContent(/Name\s*Assistant\s*Helper/);
    expect(within(role!).getByText("Ban people").closest("li")).toHaveTextContent("Added");
    expect(within(role!).getByText("Time people out").closest("li")).toHaveTextContent("Removed");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(screen.getByText("That's the whole log.")).toBeInTheDocument();
  });

  it("shows one page at a time, and goes on from where the last one ended", async () => {
    const fetchMock = routeFetch({
      [LOG]: (url: URL) => jsonResponse(url.searchParams.get("before") === "41" ? page([entry({ target: person("u9", "older") })]) : page([entry({ target: grace })], 41)),
    });
    const { user } = show();
    expect(await screen.findByText("Page 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Newer" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Older" }));
    expect(await screen.findByRole("button", { name: "older" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "grace" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Older" })).toBeDisabled();
    expect(asked(fetchMock)).toEqual([{ limit: "20" }, { before: "41", limit: "20" }]);

    await user.click(screen.getByRole("button", { name: "Newer" }));
    expect(await screen.findByRole("button", { name: "grace" })).toBeInTheDocument();
  });

  it("starts from the first page when the filters change", async () => {
    const fetchMock = routeFetch({ [LOG]: (url: URL) => jsonResponse(page([entry({ target: grace })], url.searchParams.has("before") ? null : 41)) });
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: "Older" }));
    await screen.findByText("That's the whole log.");
    await user.click(screen.getByRole("combobox", { name: "Kind of change" }));
    await user.click(screen.getByRole("option", { name: "Roles" }));
    expect(await screen.findByText("Page 1")).toBeInTheDocument();
    expect(queries(fetchMock).at(-1)).toEqual({ group: "roles" });
  });

  it("offers a way back when an older page cannot be loaded", async () => {
    routeFetch({ [LOG]: (url: URL) => (url.searchParams.has("before") ? jsonResponse({ detail: "no" }, 500) : jsonResponse(page([entry({ target: grace })], 41))) });
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: "Older" }));
    expect(await screen.findByText("Couldn't load the audit log")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Newer" }));
    expect(await screen.findByRole("button", { name: "grace" })).toBeInTheDocument();
  });

  it("has the server find a person, and filters by them and by kind", async () => {
    const fetchMock = routeFetch({
      [LOG]: (url: URL) => jsonResponse(page([entry({ target: grace })], null, url.searchParams.get("person") ? { user_id: "u2", username: "grace", avatar_url: null } : null)),
      "GET /api/v1/system/audit-log/people": (url: URL) => jsonResponse({ people: url.searchParams.get("q") === "gra" ? [{ user_id: "u2", username: "grace", avatar_url: null }] : [] }),
    });
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: "Person" }));
    await user.type(screen.getByPlaceholderText("Find someone"), "gra");
    await user.click(await screen.findByRole("option", { name: "grace" }));
    await waitFor(() => expect(queries(fetchMock).at(-1)).toEqual({ person: "u2" }));
    expect(await screen.findByRole("button", { name: "Person" })).toHaveTextContent("grace");

    await user.click(screen.getByRole("combobox", { name: "Kind of change" }));
    await user.click(screen.getByRole("option", { name: "Roles" }));
    await waitFor(() => expect(queries(fetchMock).at(-1)).toEqual({ person: "u2", group: "roles" }));

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Person" })).toHaveTextContent("Everyone"));
  });

  it("opens on the person and days in the address, the last day included", async () => {
    const fetchMock = routeFetch({ [LOG]: page([]) });
    show("/control-panel/audit?person=u2&from=2030-01-02&to=2030-01-03&group=nonsense");
    expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
    expect(queries(fetchMock)[0]).toEqual({
      person: "u2",
      since: new Date(2030, 0, 2).toISOString(),
      until: new Date(2030, 0, 4).toISOString(),
    });
  });

  it("puts all but the first changes behind a button", async () => {
    const changes = ["a", "b", "c", "d", "e"].map((field) => ({ field, before: 1, after: 2 }));
    routeFetch({ [LOG]: page([entry({ action: "server_settings_updated", group: "server", changes })]) });
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: "Show 2 more" }));
    expect(screen.getAllByRole("term")).toHaveLength(5);
  });

  it("reads the single list of an older instance, and narrows it here", async () => {
    const old = (id: string, type: string, user: { id: string; username: string }, metadata = {}) => ({ id, type, title: `Title of ${type}`, description: "", timestamp: "2030-01-03T10:00:00Z", user, metadata });
    routeFetch({
      [LOG]: jsonResponse({ detail: "Not Found" }, 404),
      "POST /api/v1/system/recent-activity": {
        activities: [
          old("1", "user_signed_in", { id: "me", username: "ada" }),
          old("2", "user_banned", { id: "me", username: "ada" }, { target_user_id: "u2", target_username: "grace" }),
          old("3", "channel_created", { id: "u5", username: "linus" }, { channel_name: "general", channel_id: "c1" }),
        ],
      },
    });
    show("/control-panel/audit?person=u2");
    const rows = (await screen.findAllByRole("listitem")).map((li) => li.textContent);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("ada banned grace");
  });

  it("pages the list of an older instance here", async () => {
    const activities = Array.from({ length: 25 }, (_, i) => ({ id: `a${i}`, type: "user_banned", title: "", description: "", timestamp: "2030-01-03T10:00:00Z", user: { id: "me", username: "ada" }, metadata: { target_user_id: `u${i}`, target_username: `person${i}` } }));
    routeFetch({ [LOG]: jsonResponse({ detail: "Not Found" }, 404), "POST /api/v1/system/recent-activity": { activities } });
    const { user } = show();
    expect(await screen.findAllByRole("listitem")).toHaveLength(20);
    await user.click(screen.getByRole("button", { name: "Older" }));
    expect(await screen.findByRole("button", { name: "person24" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
});

describe("the words of an entry", () => {
  it("falls back to the title when the action, or what it was done to, is not known", () => {
    expect(sentenceOf(entry({ action: "something_new" }))).toBeNull();
    expect(sentenceOf(entry({ action: "user_banned", target: null }))).toBeNull();
    expect(sentenceOf(entry({ action: "join_access_changed" }))).toBeNull();
  });

  it("leaves out where it happened when that was not recorded", () => {
    expect(sentenceOf(entry({ action: "message_deleted", target: grace, channel: "general" }))).toBe("deleted a message by {target} in {channel}");
    expect(sentenceOf(entry({ action: "message_deleted", target: grace }))).toBe("deleted a message by {target}");
  });

  it("puts values the way people say them", () => {
    expect(valueLabel("is_private", true)).toBe("On");
    expect(valueLabel("max_image_size", 12)).toBe("12 MB");
    expect(valueLabel("join_mode", "invite")).toBe("People with a code");
    expect(valueLabel("slow_mode_seconds", 0)).toBe("Off");
    expect(valueLabel("slow_mode_seconds", 300)).toBe("5 minutes");
    expect(valueLabel("topic", null)).toBe("Nothing");
    expect(valueLabel("tone", "sage")).toBe("Sage");
    expect(fieldLabel("BACKUP_MODE")).toBe("Backup mode");
  });
});
