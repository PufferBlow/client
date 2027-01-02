import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { InstanceHealth } from "../../../features/health/types";
import type { Overview } from "../../../features/overview/types";
import { compared, tasksFrom } from "../../../features/overview/words";
import { jsonResponse, requestLog, routeFetch, signIn } from "../../../test/helpers";
import { renderWithProviders } from "../../../test/render";
import { ControlPanelPage } from "../ControlPanelPage";

beforeEach(() => signIn("tok"));

const owner = { user_id: "me", username: "ada", about: null, status: "online", accent_color: null, avatar_url: null, origin_server: "localhost:7575", roles_ids: ["owner"] };
const helper = { ...owner, roles_ids: ["helper"], resolved_privileges: ["view_server_stats"] };

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const overview = (over: Partial<Overview> = {}): Overview => ({
  days: 30,
  members: 128,
  totals: { people: 41, messages: 2210, joined: 9 },
  before: { people: 38, messages: 2300, joined: 9 },
  series: [
    { day: "2027-01-01", people: 20, messages: 900, joined: 4 },
    { day: "2027-01-02", people: 30, messages: 1310, joined: 5 },
  ],
  busiest: [
    { channel_id: "c1", channel_name: "general", channel_type: "text", is_private: false, people: 30, messages: 1200 },
    { channel_id: "v1", channel_name: "Lounge", channel_type: "voice", is_private: false, people: 1, messages: 0 },
  ],
  quiet: { count: 7, channels: [{ channel_id: "c2", channel_name: "recipes", channel_type: "text", is_private: false, people: 0, messages: 0 }] },
  newest: [
    { user_id: "u1", username: "grace", avatar_url: null, joined_at: daysAgo(1), took_part: false },
    { user_id: "u2", username: "linus", avatar_url: null, joined_at: daysAgo(3), took_part: true },
  ],
  waiting: { join_requests: { count: 0, oldest_at: null }, reports: { count: 0, oldest_at: null } },
  ...over,
});

const health = (over: Partial<InstanceHealth> = {}) =>
  ({
    status: "ok",
    version: "1.2.3",
    instance: "x",
    uptime_s: 90_000,
    checks: { database: { status: "ok", ms: 1, note: "" } },
    latency: { p50: 1, p95: 2, samples: 0, window_seconds: 3600, series: [] },
    resources: null,
    uptime_days: [],
    uptime_percent: 100,
    incidents: [],
    peers: [],
    storage_use: { used_bytes: 1024 ** 3, limit_bytes: 10 * 1024 ** 3, nearly_full: false },
    backup: { enabled: false, mode: "file", last_at: null, every_hours: 24 },
    ...over,
  }) as InstanceHealth;

const change = { id: "a1", action: "channel_created", group: "channels", title: "x", created_at: daysAgo(2), actor: { kind: "person", id: "u9", name: "theo" }, target: { kind: "channel", id: "c9", name: "ideas" }, channel: null, changes: [], details: {} };

const open = (over: Record<string, unknown> = {}, me: object = owner) => {
  const fetchMock = routeFetch({
    "POST /api/v1/users/profile": { user_data: me },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "Reef", version: "1.2.3", avatar_url: null, banner_url: null, members_count: 130, online_members: 12, join_mode: "invite" } },
    "GET /api/v1/server/join-requests": { requests: [], pending: 0, join_mode: "invite" },
    "GET /api/v1/system/overview": { overview: overview() },
    "GET /api/v1/system/health": { health: health() },
    "GET /api/v1/system/audit-log": { entries: [change], next_cursor: null, person: null },
    ...over,
  });
  renderWithProviders(<ControlPanelPage />, { route: "/control-panel", path: "/control-panel/:section?" });
  return fetchMock;
};
const region = (name: string) => screen.findByRole("region", { name });

describe("the overview", () => {
  it("says so when nothing needs the owner", async () => {
    open();
    expect(await within(await region("Needs you")).findByText("Nothing needs you")).toBeInTheDocument();
  });

  it("lists who waits and what is wrong, each with the way there", async () => {
    open({
      "GET /api/v1/system/overview": { overview: overview({ waiting: { join_requests: { count: 3, oldest_at: daysAgo(2.1) }, reports: { count: 1, oldest_at: daysAgo(1.1) } } }) },
      "GET /api/v1/system/health": { health: health({ checks: { voice: { status: "down", ms: 0, note: "no answer" } } }) },
    });
    const card = await region("Needs you");
    await within(card).findByText("Voice is not working");
    expect(within(card).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/control-panel/health", "/control-panel/reports", "/control-panel/join-requests"]);
    expect(within(card).getByText("3 people want to join")).toBeInTheDocument();
    expect(within(card).getByText("The first asked 2 days ago.")).toBeInTheDocument();
    expect(within(card).getByText("1 report to look at")).toBeInTheDocument();
  });

  it("never claims all is well when it could not ask", async () => {
    open({ "GET /api/v1/system/health": jsonResponse({ message: "boom" }, 500) });
    expect(await screen.findByText("Couldn't check the server's health just now.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs you")).not.toBeInTheDocument();
  });

  it("compares the period with the one before, and charts the figure that is picked", async () => {
    open();
    const card = await region("Activity");
    expect(within(card).getByRole("button", { name: /People taking part: 41. 3 more than the 30 days before/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(card).getByText("90 fewer than the 30 days before")).toBeInTheDocument();
    expect(within(card).getByRole("img", { name: /^People taking part a day .* 30, on/ })).toBeInTheDocument();
    await userEvent.click(within(card).getByRole("button", { name: /Messages/ }));
    expect(within(card).getByRole("img", { name: /^Messages a day .* 1,310, on/ })).toBeInTheDocument();
  });

  it("asks for another period in the reader's own time zone", async () => {
    const fetchMock = open();
    await userEvent.click(await screen.findByRole("button", { name: "7 days" }));
    const asked = () => fetchMock.mock.calls.map(([url]) => new URL(String(url))).filter((url) => url.pathname.endsWith("/system/overview"));
    await waitFor(() => expect(asked().at(-1)?.searchParams.get("days")).toBe("7"));
    expect(asked()[0]?.searchParams.get("tz")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("offers invitations while nobody takes part", async () => {
    open({ "GET /api/v1/system/overview": { overview: overview({ totals: { people: 0, messages: 0, joined: 0 }, before: null, busiest: [] }) } });
    const card = await region("Activity");
    expect(within(card).getByText("Nobody took part in the last 30 days.")).toBeInTheDocument();
    expect(within(card).getAllByText("Too early to compare")).toHaveLength(3);
    expect(within(card).getByRole("link", { name: "Invite people" })).toHaveAttribute("href", "/control-panel/invites");
  });

  it("names the busiest channels, the unused ones and the newest members", async () => {
    open();
    const channels = await region("Busiest channels");
    expect(within(channels).getByText("30 people, 1,200 messages")).toBeInTheDocument();
    expect(within(channels).getByText("1 person")).toBeInTheDocument(); // a voice channel has no messages to count
    expect(within(channels).getByText("recipes and 6 more")).toBeInTheDocument();
    const people = await region("Newest members");
    expect(within(people).getByText("Hasn't said anything yet")).toBeInTheDocument();
    expect(within(people).getByText("Has taken part")).toBeInTheDocument();
  });

  it("shows the latest changes and the server in a few lines", async () => {
    open();
    expect(await within(await region("Latest changes")).findByText("#ideas")).toBeInTheDocument();
    const server = await region("Your server");
    expect(await within(server).findByText("Backups are off")).toBeInTheDocument();
    expect(within(server).getByText("128, 12 online")).toBeInTheDocument();
    expect(within(server).getByText("People with an invitation")).toBeInTheDocument();
  });

  it("keeps what someone's role does not open out of it", async () => {
    const fetchMock = open({ "GET /api/v1/system/overview": { overview: overview({ waiting: { join_requests: null, reports: null } }) } }, helper);
    const server = await region("Your server");
    expect(await within(server).findByRole("link", { name: /Version/ })).toBeInTheDocument();
    expect(within(server).queryByRole("link", { name: /Storage/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Latest changes" })).not.toBeInTheDocument();
    expect(requestLog(fetchMock)).not.toContain("GET /api/v1/system/audit-log");
  });

  it("still shows the rest on a server without the figures", async () => {
    open({ "GET /api/v1/system/overview": jsonResponse({ message: "Not Found" }, 404) });
    expect(await screen.findByText(/This server is too old/)).toBeInTheDocument();
    expect(await within(await region("Your server")).findByText("130, 12 online")).toBeInTheDocument();
  });
});

describe("words", () => {
  it("compares in plain numbers", () => {
    expect(compared(5, 5, 7)).toBe("Same as the 7 days before");
    expect(compared(1200, 100, 7)).toBe("1,100 more than the 7 days before");
  });

  it("puts what is broken first, then people, then what can wait", () => {
    const tasks = tasksFrom(
      [
        { id: "slow", level: "soon", title: "", detail: "" },
        { id: "voice", level: "broken", title: "", detail: "" },
      ],
      { join_requests: { count: 1, oldest_at: null }, reports: null },
    );
    expect(tasks.map((t) => t.id)).toEqual(["voice", "join-requests", "slow"]);
  });
});
