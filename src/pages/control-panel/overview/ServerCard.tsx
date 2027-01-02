import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { cn } from "@pufferblow/spines";
import { ago, formatUptime } from "../../../features/health/format";
import type { InstanceHealth } from "../../../features/health/types";
import type { JoinMode, ServerInfo } from "../../../features/server/types";
import { formatBytes } from "../../../lib/files";

const JOINING: Record<JoinMode, string> = { open: "Anyone", invite: "People with an invitation", request: "People you approve" };

interface Row {
  label: string;
  value: string;
  screen: string;
  warn?: boolean;
}

function rowsOf(info: ServerInfo | undefined, health: InstanceHealth | undefined, members: number | null): Row[] {
  const rows: Row[] = [];
  if (members !== null) rows.push({ label: "Members", value: `${members.toLocaleString()}${info?.online_members != null ? `, ${info.online_members.toLocaleString()} online` : ""}`, screen: "members" });
  if (info) rows.push({ label: "Who can join", value: JOINING[info.join_mode ?? "open"], screen: "settings" });
  if (!health) return rows;
  const { storage_use: stored, backup } = health;
  if (stored) rows.push({ label: "Storage", value: stored.limit_bytes ? `${formatBytes(stored.used_bytes)} of ${formatBytes(stored.limit_bytes)}` : formatBytes(stored.used_bytes), screen: "storage", warn: stored.nearly_full });
  if (backup) rows.push({ label: "Last backup", value: !backup.enabled ? "Backups are off" : backup.last_at ? ago(backup.last_at) : "None yet", screen: "health", warn: !backup.enabled });
  rows.push({ label: "Running for", value: formatUptime(health.uptime_s), screen: "health" }, { label: "Version", value: health.version, screen: "health" });
  return rows;
}

export interface ServerCardProps {
  info: ServerInfo | undefined;
  health: InstanceHealth | undefined;
  members: number | null;
  mayOpen: (screen: string) => boolean;
}

/** The server itself in a few lines, each leading to the screen that has the rest. */
export function ServerCard({ info, health, members, mayOpen }: ServerCardProps) {
  return (
    <section aria-label="Your server" className="flex flex-col gap-2 rounded-lg bg-background-secondary p-5">
      <h2 className="pb-title m-0">Your server</h2>
      <ul className="-mx-2 my-0 flex list-none flex-col p-0">
        {rowsOf(info, health, members).map((row) => {
          const opens = mayOpen(row.screen);
          const shape = "flex min-h-10 items-center gap-4 rounded-md px-2 text-sm";
          const line = (
            <>
              <span className="text-text-tertiary">{row.label}</span>
              <span className={cn("ml-auto min-w-0 truncate text-right font-semibold", row.warn ? "text-warning" : "text-text")}>{row.value}</span>
              {opens && <ChevronRight size={15} aria-hidden="true" className="-ml-2 shrink-0 text-text-muted" />}
            </>
          );
          return (
            <li key={row.label}>
              {opens ? (
                <Link to={`/control-panel/${row.screen}`} className={cn(shape, "no-underline hover:bg-surface-secondary")}>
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
