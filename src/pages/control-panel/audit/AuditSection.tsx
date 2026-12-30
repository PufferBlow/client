import { useMemo } from "react";
import { useSearchParams } from "react-router";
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
  const { entries, person, isPending, error, refetch, hasNextPage, isFetchingNextPage, isFetchNextPageError, isPlaceholderData, fetchNextPage } = useAuditLog(filters);
  const filtered = Object.values(filters).some(Boolean);

  let list: React.ReactNode;
  if (isPending) list = <LoadingState message="Loading the audit log…" shape="table" />;
  else if (!entries || (error && !isFetchNextPageError)) list = <ErrorState title="Couldn't load the audit log" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;
  else if (entries.length === 0) {
    list = (
      <EmptyState
        title={filtered ? "Nothing matches" : "Nothing recorded yet"}
        description={filtered ? "Try other days, another person or every kind of change." : "Changes to the server, its channels, roles and members show up here."}
      />
    );
  } else {
    list = (
      <div className={isPlaceholderData ? "flex flex-col gap-7 opacity-60 transition-opacity" : "flex flex-col gap-7"} aria-busy={isPlaceholderData}>
        {byDay(entries).map((day) => {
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
        {hasNextPage ? (
          <div className="flex flex-col items-center gap-2 pb-4">
            {isFetchNextPageError && <p role="alert" className="pb-error m-0">Couldn't load older entries. Try again.</p>}
            <Button variant="secondary" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
              Show older
            </Button>
          </div>
        ) : (
          <p className="pb-meta m-0 pb-4 text-center">{filtered ? "That's everything that matches." : "That's the whole log."}</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-7 pt-2">
      <AuditFilterBar filters={filters} person={person} onChange={change} onClear={clear} />
      {list}
    </div>
  );
}
