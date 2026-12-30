import { ago } from "./format";
import type { HealthJob, InstanceHealth } from "./types";

/** A request this slow, for the slowest one in twenty, is something people feel. */
export const SLOW_MS = 250;
/** Below this many requests in the hour the slowest ones say nothing about the server. */
const ENOUGH_REQUESTS = 20;

export interface Issue {
  id: string;
  /** `broken`: something does not work now. `soon`: it still works, but will not if left alone. */
  level: "broken" | "soon";
  title: string;
  detail: string;
  /** The control panel screen where it can be looked into. */
  screen?: "storage" | "peers";
}

const JOBS: Readonly<Record<string, { name: string; does: string }>> = {
  storage_cleanup: { name: "Clear out unused files", does: "Deletes files that nothing uses any more." },
  auth_token_cleanup: { name: "Clear out old sign-ins", does: "Removes sign-ins that have expired." },
  server_stats_update: { name: "Count members and messages", does: "Keeps the overview figures up to date." },
  chart_data_update: { name: "Update the charts", does: "Fills in the overview charts." },
  github_releases_check: { name: "Look for updates", does: "Checks whether a newer Pufferblow is out." },
  activity_metrics_update: { name: "Measure activity", does: "Counts who has been active." },
  ping_stale_cleanup: { name: "Clear out old pings", does: "Drops pings that were never answered." },
  database_backup: { name: "Back up the database", does: "Copies accounts, messages and settings." },
  command_idempotency_purge: { name: "Forget finished commands", does: "Drops the record used to stop a message being sent twice." },
  dm_disappearing_sweep: { name: "Delete disappearing messages", does: "Removes direct messages whose time is up." },
};

/** Plain words for a job; one this client has not heard of keeps its own name, made readable. */
export function jobWords(job: Pick<HealthJob, "id">): { name: string; does: string } {
  const readable = job.id.replace(/_/g, " ");
  return JOBS[job.id] ?? { name: readable.charAt(0).toUpperCase() + readable.slice(1), does: "" };
}

/** What a part being down means for the people on the server. */
export const DOWN: Readonly<Record<string, { title: string; detail: string }>> = {
  database: { title: "The database is not answering", detail: "Nobody can sign in, read or send anything until it is back." },
  storage: { title: "Files can't be saved", detail: "Messages still send, but uploads fail." },
  realtime: { title: "Live updates have stopped", detail: "New messages only show after a reload." },
  voice: { title: "Voice is not working", detail: "Nobody can join a voice channel or a call." },
};

/** Everything on this server that needs somebody's attention, the broken things first. */
export function findIssues(health: InstanceHealth, now = Date.now()): Issue[] {
  const issues: Issue[] = [];
  for (const [name, check] of Object.entries(health.checks)) {
    if (check.status === "ok") continue;
    const words = DOWN[name] ?? { title: `Trouble with ${name}`, detail: "" };
    issues.push({ id: name, level: "broken", title: words.title, detail: `${words.detail} The server says: ${check.note}`.trim(), ...(name === "storage" ? { screen: "storage" as const } : {}) });
  }
  if (health.status !== "ok" && issues.length === 0) issues.push({ id: "status", level: "broken", title: "The server says it is not well", detail: "It did not say which part. Its log will." });

  const { storage_use: stored, resources: machine, backup, latency } = health;
  if (stored?.nearly_full) issues.push({ id: "storage-full", level: "soon", title: "Storage is nearly full", detail: "Uploads are refused once it reaches the limit.", screen: "storage" });
  if (machine && machine.disk >= 90) issues.push({ id: "disk-full", level: "soon", title: "The disk is nearly full", detail: "When it fills up, uploads fail and the database may stop.", screen: "storage" });
  if (machine && machine.memory >= 90) issues.push({ id: "memory", level: "soon", title: "Memory is nearly used up", detail: "The server slows down, and the system may stop it." });
  if (latency.samples >= ENOUGH_REQUESTS && latency.p95 > SLOW_MS)
    issues.push({ id: "slow", level: "soon", title: "The server is slow", detail: `One request in twenty takes longer than ${Math.round(latency.p95)} ms.` });
  if (backup?.enabled && backup.last_at && now - new Date(backup.last_at).getTime() > backup.every_hours * 2 * 3_600_000)
    issues.push({ id: "backup-old", level: "soon", title: "Backups have stopped", detail: `The last one was made ${ago(backup.last_at, now)}, and one is due every ${backup.every_hours} h.` });
  for (const job of health.jobs ?? [])
    if (job.failing) issues.push({ id: `job-${job.id}`, level: "soon", title: `"${jobWords(job).name}" failed`, detail: `The last try was ${ago(job.failed_at, now)}. The server's log says why.` });
  return issues;
}

/** The one line at the top of the page. */
export function headline(issues: readonly Issue[]): string {
  if (issues.length === 0) return "Everything is working";
  const broken = issues.filter((i) => i.level === "broken").length;
  const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
  if (broken > 0) return count(broken, "Something is not working", "things are not working");
  return count(issues.length, "One thing needs attention", "things need attention");
}

const PARTS: Readonly<Record<string, string>> = { database: "the database", storage: "file storage", voice: "voice", api: "starting up", components: "a part of the server" };

/** The server's "Trouble with database, voice", in words. */
export function incidentTitle(title: string): string {
  const parts = /^Trouble with (.+)$/.exec(title)?.[1]?.split(", ");
  if (!parts || !parts.every((p) => p in PARTS)) return title;
  return `Trouble with ${new Intl.ListFormat("en").format(parts.map((p) => PARTS[p]!))}`;
}
