import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import type { InstanceHealth } from "../../features/health/types";
import { ControlPanelPage } from "./ControlPanelPage";

beforeEach(() => signIn("tok"));

const owner = {
  user_id: "me",
  username: "ada",
  about: null,
  status: "online",
  accent_color: null,
  avatar_url: null,
  origin_server: "localhost:7575",
  roles_ids: ["owner"],
};

const days = Array.from({ length: 90 }, (_, i) => ({ day: `2026-07-${String((i % 28) + 1).padStart(2, "0")}-${i}`, checks: i > 80 ? 1440 : 0, ratio: i > 80 ? (i === 85 ? 0.9 : 1) : null }));

const health = (over: Partial<InstanceHealth> = {}): InstanceHealth => ({
  status: "ok",
  version: "0.9.2",
  instance: "switchyard.works",
  uptime_s: 2591204,
  checks: {
    database: { status: "ok", ms: 4.1, note: "Answering queries" },
    storage: { status: "ok", ms: 0, note: "Writable" },
    realtime: { status: "ok", ms: 0, note: "3 connected" },
  },
  latency: {
    p50: 12,
    p95: 88,
    samples: 4021,
    window_seconds: 3600,
    series: [
      { t: 1_792_000_000, count: 310, p50: 11, p95: 90 },
      { t: 1_792_000_300, count: 280, p50: 12, p95: 80 },
      { t: 1_792_000_600, count: 300, p50: 13, p95: 95 },
    ],
  },
  resources: { cpu: 23.5, memory: 84.2, disk: 91 },
  uptime_days: days,
  uptime_percent: 99.98,
  incidents: [],
  peers: [
    { host: "mesh.garden", follows: 2, last_activity: new Date(Date.now() - 180_000).toISOString() },
    { host: "kiln.social", follows: 5, last_activity: null },
  ],
  ...over,
});

const backend = (value: InstanceHealth | Response = health(), me: object = owner) =>
  routeFetch({
    "POST /api/v1/users/profile": { user_data: me },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "Switchyard", version: "0.9.2", avatar_url: null, banner_url: null } },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
    "POST /api/v1/channels/list/": { channels: [] },
    "GET /api/v1/users/list": { users: [owner] },
    "GET /api/v1/system/health": value instanceof Response ? value : { health: value },
    "POST /api/v1/background-tasks/run": { status_code: 200 },
  });

const renderPanel = (section: string) => renderWithProviders(<ControlPanelPage />, { route: `/control-panel/${section}`, path: "/control-panel/:section?" });

describe("the Health page", () => {
  const well = health({ resources: { cpu: 23.5, memory: 41, disk: 50 } });

  it("opens with whether everything works, the version and how long it has run", async () => {
    backend(well);
    renderPanel("health");
    expect(await screen.findByRole("heading", { name: "Everything is working" })).toBeInTheDocument();
    expect(screen.getByText(/Pufferblow 0\.9\.2, running for 29d 23h/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Needs attention" })).not.toBeInTheDocument();
  });

  it("says in plain words what is down, what that means and what the server reported", async () => {
    backend(health({ status: "degraded", resources: null, checks: { database: { status: "ok", ms: 4, note: "Answering queries" }, storage: { status: "down", ms: 0, note: "The disk is read-only" } } }));
    renderPanel("health");
    expect(await screen.findByRole("heading", { name: "Something is not working" })).toBeInTheDocument();
    const list = within(screen.getByRole("list", { name: "Needs attention" }));
    expect(list.getByText("Files can't be saved")).toBeInTheDocument();
    expect(list.getByText(/uploads fail\. The server says: The disk is read-only/)).toBeInTheDocument();
    expect(list.getByRole("link", { name: "Open storage" })).toHaveAttribute("href", "/control-panel/storage");
  });

  it("offers no link to a screen the viewer may not open", async () => {
    backend(health({ storage_use: { used_bytes: 95, limit_bytes: 100, nearly_full: true } }), { ...owner, roles_ids: ["mod"], resolved_privileges: ["view_server_stats"] });
    renderPanel("health");
    expect(await screen.findByText("Storage is nearly full")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open storage" })).not.toBeInTheDocument();
  });

  it("draws the 90 days and describes them for a screen reader", async () => {
    backend();
    renderPanel("health");
    const bar = await screen.findByRole("img", { name: /Working 99.98% of the time over 90 days\. Trouble on 1 day/ });
    expect(bar.querySelectorAll("span[title]")).toHaveLength(90);
    expect(bar.querySelector('span[title*="not running"]')).not.toBeNull();
  });

  it("charts the speed and shows the values under the pointer", async () => {
    backend();
    renderPanel("health");
    const plot = await screen.findByTestId("speed-plot");
    expect(screen.getByRole("img", { name: /slowest 5% peaked at 95 ms/ }).querySelectorAll("polyline")).toHaveLength(2);
    expect(screen.queryByText("Feels slow")).not.toBeInTheDocument();
    plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 644, height: 184, right: 644, bottom: 184, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerMove(plot, { clientX: 644 });
    expect(await within(plot).findByText("95 ms")).toBeInTheDocument();
    expect(within(plot).getByText("13 ms")).toBeInTheDocument();
    fireEvent.pointerLeave(plot);
    await waitFor(() => expect(within(plot).queryByText("95 ms")).not.toBeInTheDocument());
  });

  it("explains an empty chart instead of drawing nothing", async () => {
    backend(health({ latency: { p50: 0, p95: 0, samples: 0, window_seconds: 3600, series: [] } }));
    renderPanel("health");
    expect(await screen.findByText(/The chart fills in as people use the server/)).toBeInTheDocument();
    expect(screen.getByText("Nobody has used the server in the last hour.")).toBeInTheDocument();
  });

  it("shows how busy the machine is, with amounts when the server sends them", async () => {
    backend(health({ resources: { cpu: 23.5, memory: 84.2, disk: 91, disk_used_bytes: 91 * 1024 ** 3, disk_total_bytes: 100 * 1024 ** 3 } }));
    const first = renderPanel("health");
    expect(await screen.findByRole("meter", { name: "Disk" })).toHaveAttribute("aria-valuetext", "91%, 91 GB of 100 GB");
    expect(screen.getByRole("meter", { name: "Processor" })).toHaveAttribute("aria-valuenow", "24");
    expect(screen.getByText("The disk is nearly full")).toBeInTheDocument();
    first.unmount();

    backend(health({ resources: null }));
    renderPanel("health");
    expect(await screen.findByText(/can't read how busy its machine is/)).toBeInTheDocument();
  });

  it("sums up the links to other servers and the backups", async () => {
    backend(health({ deliveries: { waiting: 3, failed: 1 }, backup: { enabled: false, mode: "file", last_at: null, every_hours: 24 } }));
    renderPanel("health");
    expect(await screen.findByText("Linked to 2, 3 messages on the way, 1 given up on")).toBeInTheDocument();
    expect(screen.getByText("The database is not being copied anywhere")).toBeInTheDocument();
  });

  it("lists the scheduled jobs and runs one", async () => {
    const jobs = [{ id: "database_backup", enabled: true, running: false, every_minutes: 1440, last_run: null, next_run: null, failing: true, failed_at: new Date(Date.now() - 180_000).toISOString() }];
    const fetch = backend(health({ jobs }));
    const { user } = renderPanel("health");
    expect(await screen.findByText("\"Back up the database\" failed")).toBeInTheDocument();
    expect(screen.getByText("Failed 3 min ago")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: 'Run "Back up the database" now' }));
    await waitFor(() => expect(fetch.mock.calls.some(([url]) => String(url).includes("/background-tasks/run"))).toBe(true));
  });

  it("tells the story of what went wrong, open or over", async () => {
    backend(
      health({
        incidents: [
          { incident_id: "i1", title: "Trouble with database", state: "investigating", body: "", started_at: new Date(Date.now() - 60_000).toISOString(), ended_at: null },
          { incident_id: "i2", title: "Trouble with voice, storage", state: "resolved", body: "", started_at: new Date(Date.now() - 7_200_000).toISOString(), ended_at: new Date(Date.now() - 3_600_000).toISOString() },
        ],
      }),
    );
    renderPanel("health");
    expect(await screen.findByText("Trouble with the database")).toBeInTheDocument();
    expect(screen.getByText("Still going on")).toBeInTheDocument();
    expect(screen.getByText("Trouble with voice and file storage")).toBeInTheDocument();
    expect(screen.getByText("Lasted an hour")).toBeInTheDocument();
  });

  it("shows an error with retry when the health cannot be read", async () => {
    backend(jsonResponse({ error_code: "auth.privilege_denied", message: "no", user_message: "Only admins can do that." }, 403));
    renderPanel("health");
    expect(await screen.findByText("Couldn't check the server's health")).toBeInTheDocument();
    expect(screen.getByText("Only admins can do that.")).toBeInTheDocument();
  });
});
