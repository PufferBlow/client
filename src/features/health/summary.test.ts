import { describe, expect, it } from "vitest";
import { findIssues, headline, incidentTitle, jobWords } from "./summary";
import type { InstanceHealth } from "./types";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const well: InstanceHealth = {
  status: "ok",
  version: "1",
  instance: null,
  uptime_s: 10,
  checks: { database: { status: "ok", ms: 1, note: "" } },
  latency: { p50: 1, p95: 2, samples: 100, window_seconds: 3600, series: [] },
  resources: { cpu: 99, memory: 10, disk: 10 },
  uptime_days: [],
  uptime_percent: 100,
  incidents: [],
  peers: [],
};
const ids = (over: Partial<InstanceHealth>) => findIssues({ ...well, ...over }, NOW).map((i) => i.id);

describe("what needs attention", () => {
  it("is nothing on a server that is well, or an older one that sends less", () => {
    expect(ids({})).toEqual([]);
    expect(headline([])).toBe("Everything is working");
  });

  it("names a degraded server even when no check explains it", () => {
    expect(ids({ status: "degraded" })).toEqual(["status"]);
  });

  it("calls the server slow only with enough requests to tell", () => {
    expect(ids({ latency: { ...well.latency, p95: 900, samples: 3 } })).toEqual([]);
    expect(ids({ latency: { ...well.latency, p95: 900 } })).toEqual(["slow"]);
  });

  it("notices backups that stopped, not ones that are off or on time", () => {
    const backup = { enabled: true, mode: "file", every_hours: 24, last_at: "2026-12-27T12:00:00Z" };
    expect(ids({ backup })).toEqual(["backup-old"]);
    expect(ids({ backup: { ...backup, enabled: false } })).toEqual([]);
    expect(ids({ backup: { ...backup, last_at: "2026-12-29T18:00:00Z" } })).toEqual([]);
  });

  it("puts what is broken first and counts it", () => {
    const issues = findIssues({ ...well, status: "degraded", resources: { cpu: 1, memory: 95, disk: 1 }, checks: { voice: { status: "down", ms: 0, note: "refused" } } }, NOW);
    expect(issues.map((i) => i.id)).toEqual(["voice", "memory"]);
    expect(headline(issues)).toBe("Something is not working");
    expect(headline(issues.slice(1))).toBe("One thing needs attention");
  });
});

it("words incidents and jobs, and leaves alone what it does not know", () => {
  expect(incidentTitle("Trouble with database, voice")).toBe("Trouble with the database and voice");
  expect(incidentTitle("Planned maintenance")).toBe("Planned maintenance");
  expect(jobWords({ id: "polish_the_fish" }).name).toBe("Polish the fish");
});
