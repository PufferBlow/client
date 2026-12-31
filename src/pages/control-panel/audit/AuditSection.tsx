import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, EmptyState, ErrorState, LoadingState } from "@pufferblow/spines";
import { useAuditLog, type AuditFilters, type AuditLogEntry } from "../../../features/admin/auditLog";
import { isAuditGroup } from "../../../features/admin/auditWords";
import { classifyAuthError } from "../../../utils/authErrors";
import { AuditFilterBar } from "./AuditFilterBar";
import { AuditRow } from "./AuditRow";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The filters live in the address, so a link can open the log on one person (`?person=<user id>`). */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo((): AuditFilters => {
    const day = (key: string) => (DAY.test(params.get(key) ?? "") ? params.get(key)! : undefined);
    const group = params.get("group");
    return { group: isAuditGroup(group) ? group : undefined, person: params.get("person") ?? undefined, from: day("from"), to: day("to") };
  }, [params]);
  const change = (next: Partial<AuditFilters>) =>
    setParams(Object.entries({ ...filters, ...next }).filter((pair): pair is [string, string] => Boolean(pair[1])), { replace: true });
  return { filters, change, clear: () => setParams([], { replace: true }) };
}

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");

/** "Today", "Yesterday", "Monday, 28 December", with the year once it is another one. */
function dayLabel(iso: string, now = new Date()): string {
  const day = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (day.toDateString() === now.toDateString()) return "Today";
  if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
  return day.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", ...(day.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

function byDay(entries: readonly AuditLogEntry[]): AuditLogEntry[][] {
  const days: AuditLogEntry[][] = [];
  for (const entry of entries) {
    const last = days[days.length - 1];
    if (last && dayKey(last[0]!.created_at) === dayKey(entry.created_at)) last.push(entry);
    else days.push([entry]);
  }
  return days;
}

/** Who changed what, newest first, a day at a time. */
export function AuditSection() {
  const { filters, change, clear } = useFilters();
  // Where each page after the first begins. Other filters are another list, which starts from its first page.
  const [turned, setTurned] = useState<{ filters: AuditFilters; cursors: readonly number[] }>({ filters, cursors: [] });
  const cursors = turned.filters === filters ? turned.cursors : [];
  const { data, isPending, error, refetch, isPlaceholderData } = useAuditLog(filters, cursors.at(-1) ?? null);
  const top = useRef<HTMLDivElement>(null);
  const filtered = Object.values(filters).some(Boolean);
  const older = data?.next_cursor ?? null;

  const turnTo = (next: readonly number[]) => {
    setTurned({ filters, cursors: next });
    top.current?.scrollIntoView?.({ block: "start" });
  };
  const newerButton = (
    <Button size="sm" variant="secondary" disabled={cursors.length === 0} onClick={() => turnTo(cursors.slice(0, -1))}>
      <ChevronLeft size={15} aria-hidden="true" />
      Newer
    </Button>
  );

  let list: React.ReactNode;
  if (isPending) list = <LoadingState message="Loading the audit log…" shape="table" />;
  else if (error || !data) {
    list = (
      <div className="flex flex-col items-center gap-4">
        <ErrorState title="Couldn't load the audit log" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
        {cursors.length > 0 && newerButton}
      </div>
    );
  } else if (data.entries.length === 0) {
    list = (
      <EmptyState
        title={filtered ? "Nothing matches" : "Nothing recorded yet"}
        description={filtered ? "Try other days, another person or every kind of change." : "Changes to the server, its channels, roles and members show up here."}
      />
    );
  } else {
    list = (
      <div className={isPlaceholderData ? "flex flex-col gap-7 opacity-60 transition-opacity" : "flex flex-col gap-7"} aria-busy={isPlaceholderData}>
        {byDay(data.entries).map((day) => {
          const label = dayLabel(day[0]!.created_at);
          return (
            <section key={dayKey(day[0]!.created_at)} aria-label={label} className="flex flex-col gap-3">
              <h2 className="pb-title m-0">{label}</h2>
              <ul className="m-0 flex list-none flex-col rounded-lg bg-background-secondary p-2">
                {day.map((entry) => (
                  <AuditRow key={entry.id} entry={entry} onPerson={(id) => change({ person: id })} />
                ))}
              </ul>
            </section>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <p role="status" className="pb-meta m-0">
            {older === null ? (filtered ? "That's everything that matches." : "That's the whole log.") : `Page ${cursors.length + 1}`}
          </p>
          {(cursors.length > 0 || older !== null) && (
            <nav aria-label="Audit log pages" className="flex gap-2">
              {newerButton}
              {/* While a page loads the one before stays up, and its cursor is not the next one's. */}
              <Button size="sm" variant="secondary" disabled={older === null || isPlaceholderData} onClick={() => older !== null && turnTo([...cursors, older])}>
                Older
                <ChevronRight size={15} aria-hidden="true" />
              </Button>
            </nav>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={top} className="flex flex-1 scroll-mt-4 flex-col gap-7 pt-2">
      <AuditFilterBar filters={filters} person={data?.person ?? null} onChange={change} onClear={clear} />
      {list}
    </div>
  );
}
