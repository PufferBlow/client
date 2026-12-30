import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArchiveRestore, Check, CircleAlert, Cpu, Database, Globe, HardDrive, type LucideIcon, MemoryStick, Mic, Minus, Radio, RefreshCw, TriangleAlert } from "lucide-react";
import { Button, cn, ErrorState, fishUrl, LoadingState } from "@pufferblow/spines";
import { canOpenScreen } from "../../../features/admin/access";
import { ago, badDays, dayTone, formatPercent, formatUptime, lasted, resourceTone, type Tone } from "../../../features/health/format";
import { useInstanceHealth } from "../../../features/health/hooks";
import { DOWN, findIssues, headline, incidentTitle, type Issue } from "../../../features/health/summary";
import type { InstanceHealth, MachineUse } from "../../../features/health/types";
import { useMyProfile } from "../../../features/users/hooks";
import { isServerOwner } from "../../../features/users/roles";
import { copyToClipboard } from "../../../lib/clipboard";
import { formatBytes } from "../../../lib/files";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";
import { JobsCard } from "./JobsCard";
import { SpeedCard } from "./SpeedCard";

const card = "flex flex-col gap-3 rounded-lg bg-background-secondary p-5";

function Hero({ health, issues, mayOpen, checkedAt, checking, onCheck }: { health: InstanceHealth; issues: Issue[]; mayOpen: (screen: string) => boolean; checkedAt: number; checking: boolean; onCheck: () => void }) {
  const broken = issues.some((i) => i.level === "broken");
  const fish = issues.length === 0 ? fishUrl("happy", "sage") : broken ? fishUrl("grumpy", "coral") : fishUrl("surprised", "brass");
  const copy = async () => {
    const ok = await copyToClipboard(JSON.stringify(health, null, 2));
    showToast(ok ? "Copied. It lists this server's peers and version, so mind where you paste it." : "Couldn't copy that.", ok ? undefined : "error");
  };
  return (
    <section aria-label="Right now" className="flex flex-col gap-5 rounded-lg bg-background-secondary p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <img src={fish} alt="" width={80} height={80} draggable={false} className="size-20 shrink-0 select-none" />
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <h2 className="pb-title m-0">{headline(issues)}</h2>
          <p className="m-0 text-sm text-text-tertiary">
            Pufferblow {health.version}, running for {formatUptime(health.uptime_s)}. Checked at {new Date(checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => void copy()}>
            Copy details
          </Button>
          <Button size="sm" variant="secondary" loading={checking} onClick={onCheck}>
            {!checking && <RefreshCw size={14} aria-hidden="true" />}
            Check again
          </Button>
        </div>
      </div>
      {issues.length > 0 && (
        <ul aria-label="Needs attention" className="m-0 flex list-none flex-col gap-2 p-0">
          {issues.map((issue) => {
            const Icon = issue.level === "broken" ? CircleAlert : TriangleAlert;
            return (
              <li key={issue.id} className={cn("flex items-start gap-3 rounded-md px-3.5 py-3", issue.level === "broken" ? "bg-error/10" : "bg-warning/10")}>
                <Icon size={18} aria-hidden="true" className={cn("mt-px shrink-0", issue.level === "broken" ? "text-error-text" : "text-warning")} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm leading-normal">
                  <span className="font-semibold text-text">{issue.title}</span>
                  <span className="break-words text-text-body">{issue.detail}</span>
                </span>
                {issue.screen && mayOpen(issue.screen) && (
                  <Button asChild size="sm" variant="secondary">
                    <Link to={`/control-panel/${issue.screen}`}>{issue.screen === "storage" ? "Open storage" : "Open peers"}</Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const DAY_COLOUR: Record<Tone, string> = { ok: "bg-success", warn: "bg-warning", danger: "bg-error" };

/** One bar per day. A day the server was not running has nothing to say, so it is only a stub. */
function UptimeCard({ health }: { health: InstanceHealth }) {
  const days = health.uptime_days;
  const bad = badDays(days);
  const watched = days.filter((d) => d.ratio !== null).length;
  const summary = watched === 0 ? "No days recorded yet" : bad === 0 ? "No trouble" : `Trouble on ${bad} ${bad === 1 ? "day" : "days"}`;
  const date = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString([], { day: "numeric", month: "short" });
  return (
    <section aria-label="The last 90 days" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="pb-section-label m-0">The last {days.length} days</h2>
        <span className="text-sm text-text-tertiary">
          <span className="font-semibold text-text">{formatPercent(health.uptime_percent)}</span> working. {summary}.
        </span>
      </div>
      <div role="img" aria-label={`Working ${formatPercent(health.uptime_percent)} of the time over ${days.length} days. ${summary}.`} className="flex h-10 items-end gap-0.5">
        {days.map((d) => {
          const tone = dayTone(d.ratio);
          return (
            <span
              key={d.day}
              title={d.ratio === null ? `${date(d.day)}: not running` : `${date(d.day)}: ${formatPercent(d.ratio * 100)} working`}
              className={cn("min-w-0 flex-1 rounded-[2px]", tone ? `h-full ${DAY_COLOUR[tone]}` : "h-1.5 bg-surface-tertiary")}
            />
          );
        })}
      </div>
      <div className="pb-data-axis flex justify-between gap-4">
        <span>{days.length} days ago</span>
        <span>Today</span>
      </div>
      <p className="pb-meta m-0">The server checks itself once a minute. Time it was switched off is not counted.</p>
    </section>
  );
}

type PartState = "ok" | "down" | "warn" | "off";
const PART_STATE: Record<PartState, { icon: LucideIcon; tone: string; word: string }> = {
  ok: { icon: Check, tone: "text-success", word: "Working" },
  down: { icon: CircleAlert, tone: "text-error-text", word: "Not working" },
  warn: { icon: TriangleAlert, tone: "text-warning", word: "Look at this" },
  off: { icon: Minus, tone: "text-text-muted", word: "Off" },
};

interface PartRow {
  id: string;
  icon: LucideIcon;
  name: string;
  state: PartState;
  note: string;
  screen?: string;
}

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? "connection" : "connections"} open`;

function partRows(health: InstanceHealth, issues: Issue[]): PartRow[] {
  const { checks, storage_use: stored, deliveries, backup, peers } = health;
  const has = (id: string) => issues.some((i) => i.id === id);
  const rows: PartRow[] = [];
  const known: Record<string, { icon: LucideIcon; name: string; note: string; screen?: string }> = {
    database: { icon: Database, name: "Database", note: `Answers in ${checks.database?.ms ?? 0} ms` },
    storage: {
      icon: HardDrive,
      name: "File storage",
      note: stored ? (stored.limit_bytes ? `${formatBytes(stored.used_bytes)} of ${formatBytes(stored.limit_bytes)} used` : `${formatBytes(stored.used_bytes)} stored`) : (checks.storage?.note ?? ""),
      screen: "storage",
    },
    realtime: { icon: Radio, name: "Live updates", note: health.realtime ? people(health.realtime.connections) : (checks.realtime?.note ?? "") },
    voice: { icon: Mic, name: "Voice", note: "The media server is answering" },
  };
  for (const [id, check] of Object.entries(checks)) {
    const words = known[id] ?? { icon: Check, name: id.charAt(0).toUpperCase() + id.slice(1), note: check.note };
    const down = check.status !== "ok";
    rows.push({ id, ...words, state: down ? "down" : id === "storage" && has("storage-full") ? "warn" : "ok", note: down ? (DOWN[id]?.detail ?? check.note) : words.note });
  }
  if (!checks.voice) rows.push({ id: "voice", icon: Mic, name: "Voice", state: "off", note: "No media server is set up" });
  const waiting = deliveries?.waiting ?? 0;
  const failed = deliveries?.failed ?? 0;
  rows.push({
    id: "peers",
    icon: Globe,
    name: "Other servers",
    state: peers.length === 0 && waiting + failed === 0 ? "off" : "ok",
    note:
      [
        peers.length > 0 ? `Linked to ${peers.length}` : "Not linked to any",
        waiting > 0 ? `${waiting.toLocaleString()} ${waiting === 1 ? "message" : "messages"} on the way` : "",
        failed > 0 ? `${failed.toLocaleString()} given up on` : "",
      ]
        .filter(Boolean)
        .join(", "),
    screen: "peers",
  });
  if (backup)
    rows.push({
      id: "backup",
      icon: ArchiveRestore,
      name: "Backups",
      state: !backup.enabled ? "off" : has("backup-old") || has("job-database_backup") ? "warn" : "ok",
      note: !backup.enabled ? "The database is not being copied anywhere" : backup.last_at ? `Last one ${ago(backup.last_at)}` : `None yet, one is made every ${backup.every_hours} h`,
    });
  return rows;
}

function PartsCard({ rows, mayOpen }: { rows: PartRow[]; mayOpen: (screen: string) => boolean }) {
  return (
    <section aria-label="What's running" className={card}>
      <h2 className="pb-section-label m-0">What's running</h2>
      <ul className="-mx-2 my-0 flex list-none flex-col p-0">
        {rows.map((row) => {
          const state = PART_STATE[row.state];
          const line = (
            <>
              <row.icon size={18} aria-hidden="true" className="shrink-0 text-text-tertiary" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold text-text">{row.name}</span>
                <span className="break-words text-xs text-text-tertiary">{row.note}</span>
              </span>
              <span className={cn("flex shrink-0 items-center gap-1.5 text-xs font-semibold", state.tone)}>
                <state.icon size={14} aria-hidden="true" />
                {state.word}
              </span>
            </>
          );
          const shape = "flex min-h-14 items-center gap-3.5 rounded-md px-2 py-2";
          return (
            <li key={row.id}>
              {row.screen && mayOpen(row.screen) ? (
                <Link to={`/control-panel/${row.screen}`} className={cn(shape, "text-inherit no-underline hover:bg-surface-secondary")}>
                  {line}
                </Link>
              ) : (
                <div className={shape}>{line}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const METER: Record<Tone, string> = { ok: "bg-text", warn: "bg-warning", danger: "bg-error" };

function Meter({ icon: Icon, name, percent, amount, tone = "ok" }: { icon: LucideIcon; name: string; percent: number; amount: string; tone?: Tone }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2.5 text-sm">
        <Icon size={16} aria-hidden="true" className="text-text-tertiary" />
        <span className="font-semibold text-text">{name}</span>
        <span className="ml-auto text-text-tertiary">{amount}</span>
        <span className="w-10 text-right font-semibold tabular-nums text-text">{Math.round(percent)}%</span>
      </div>
      <div role="meter" aria-label={name} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${Math.round(percent)}%${amount ? `, ${amount}` : ""}`} className="h-2 overflow-hidden rounded-pill bg-surface-tertiary">
        <span className={cn("block h-full rounded-pill", METER[tone])} style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
    </div>
  );
}

const amount = (used?: number, total?: number) => (used !== undefined && total ? `${formatBytes(used)} of ${formatBytes(total)}` : "");

function MachineCard({ use }: { use: MachineUse | null }) {
  return (
    <section aria-label="The machine" className={cn(card, "gap-4")}>
      <h2 className="pb-section-label m-0">The machine</h2>
      {use ? (
        <>
          {/* A busy processor is only a moment's work, so it has no colour; a full disk or memory stays full. */}
          <Meter icon={Cpu} name="Processor" percent={use.cpu} amount={use.cpu_count ? `${use.cpu_count} ${use.cpu_count === 1 ? "core" : "cores"}` : ""} />
          <Meter icon={MemoryStick} name="Memory" percent={use.memory} tone={resourceTone(use.memory)} amount={amount(use.memory_used_bytes, use.memory_total_bytes)} />
          <Meter icon={HardDrive} name="Disk" percent={use.disk} tone={resourceTone(use.disk)} amount={amount(use.disk_used_bytes, use.disk_total_bytes)} />
          <p className="pb-meta m-0">Everything on the machine, not only Pufferblow.</p>
        </>
      ) : (
        <p className="pb-meta m-0">This server can't read how busy its machine is.</p>
      )}
    </section>
  );
}

function when(iso: string): ReactNode {
  return new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function HistoryCard({ incidents }: { incidents: InstanceHealth["incidents"] }) {
  return (
    <section aria-label="What went wrong" className={card}>
      <h2 className="pb-section-label m-0">What went wrong</h2>
      {incidents.length === 0 ? (
        <p className="m-0 text-sm leading-normal text-text-tertiary">Nothing so far. When the server finds trouble it writes it down here, and marks it fixed when it passes.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0">
          {incidents.map((incident) => {
            const open = incident.state !== "resolved";
            return (
              <li key={incident.incident_id} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-border-secondary py-2.5 text-sm first:border-t-0">
                <span className="min-w-0 flex-1 font-semibold text-text">{incidentTitle(incident.title)}</span>
                <span className={open ? "font-semibold text-error-text" : "text-text-tertiary"}>
                  {open || !incident.started_at || !incident.ended_at ? (open ? "Still going on" : "Fixed") : `Lasted ${lasted(incident.started_at, incident.ended_at)}`}
                </span>
                {incident.started_at && (
                  <time dateTime={incident.started_at} className="w-28 text-right text-xs text-text-tertiary">
                    {when(incident.started_at)}
                  </time>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Health: whether anything is wrong, in words, then the figures behind it. */
export function HealthSection() {
  const { data: me } = useMyProfile();
  const { data: health, isPending, error, refetch, isFetching, dataUpdatedAt } = useInstanceHealth();

  if (isPending) return <LoadingState message="Checking the server…" shape="cards" />;
  // A failed refresh keeps the last answer only when there is one, and says so.
  if (!health) return <ErrorState title="Couldn't check the server's health" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;

  const owner = isServerOwner(me);
  const mayOpen = (screen: string) => owner || canOpenScreen(screen, me?.resolved_privileges);
  const issues = findIssues(health);

  return (
    <div className="flex flex-1 flex-col gap-3">
      {error && (
        <p role="alert" className="m-0 rounded-md bg-error/10 px-3.5 py-3 text-sm text-text">
          The server did not answer the last check, so this is how it was at {new Date(dataUpdatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
        </p>
      )}
      <Hero health={health} issues={issues} mayOpen={mayOpen} checkedAt={dataUpdatedAt} checking={isFetching} onCheck={() => void refetch()} />
      <UptimeCard health={health} />
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <PartsCard rows={partRows(health, issues)} mayOpen={mayOpen} />
          <MachineCard use={health.resources} />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <SpeedCard latency={health.latency} />
          <HistoryCard incidents={health.incidents} />
        </div>
      </div>
      {health.jobs && health.jobs.length > 0 && <JobsCard jobs={health.jobs} mayRun={owner || !!me?.resolved_privileges?.includes("manage_background_tasks")} />}
    </div>
  );
}
