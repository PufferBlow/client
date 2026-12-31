import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ROWS_PER_PAGE } from "../../lib/paging";
import { ApiError } from "../../services/api";
import { authed } from "../../services/authed";
import { listAudit } from "./api";
import { groupOf, type AuditGroup } from "./auditWords";
import { adminKeys } from "./hooks";
import type { AuditEntry } from "./moderation";

export interface AuditPerson {
  user_id: string;
  username: string;
  avatar_url: string | null;
}

/** Who or what an entry names. A person whose account is gone has no name. */
export interface AuditParty {
  kind: "person" | "channel" | "category" | "role" | "emoji" | "bot" | "peer" | "address";
  id: string | null;
  name: string | null;
  avatar_url?: string | null;
}

/** One changed field. A list says what was added and removed; a secret only that it changed. */
export interface AuditChange {
  field: string;
  before?: unknown;
  after?: unknown;
  added?: string[];
  removed?: string[];
}

export interface AuditLogEntry {
  id: string;
  action: string;
  group: string;
  /** The words the server wrote at the time, for an action this client has none for. */
  title: string;
  created_at: string;
  actor: AuditParty | null;
  target: AuditParty | null;
  /** Where it happened, when what it was done to is a person. */
  channel: string | null;
  changes: AuditChange[];
  details: Record<string, unknown>;
}

export interface AuditFilters {
  group?: AuditGroup;
  /** A user id: what they did, and what was done to them. */
  person?: string;
  /** Days as `YYYY-MM-DD` in local time, both included. */
  from?: string;
  to?: string;
}

interface AuditPage {
  entries: AuditLogEntry[];
  next_cursor: number | null;
  person: AuditPerson | null;
}

const LOG = "/api/v1/system/audit-log";

/** Local midnight at the start of a `YYYY-MM-DD` day, or of the one `later` days on. */
function dayStart(day: string, later = 0): Date | undefined {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y!, (m ?? 1) - 1, (d ?? 1) + later);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

const isMissingRoute = (error: unknown) => error instanceof ApiError && error.status === 404;

/** The person an entry of the older list was about, as far as it says. */
function targetOf({ metadata: m }: AuditEntry): AuditParty | null {
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  if (m.target_user_id)
    return { kind: "person", id: text(m.target_user_id), name: text(m.target_username) };
  if (m.channel_name)
    return { kind: "channel", id: text(m.channel_id), name: text(m.channel_name) };
  if (m.host) return { kind: "peer", id: text(m.host), name: text(m.host) };
  return null;
}

/**
 * An instance without the paged log has one list of the newest entries: it is narrowed and paged here instead, so the cursor is how many
 * entries came before.
 */
async function olderInstancePage({ group, person, from, to }: AuditFilters, skipped: number): Promise<AuditPage> {
  const since = from ? dayStart(from) : undefined;
  const until = to ? dayStart(to, 1) : undefined;
  const entries = (await listAudit())
    .map((e): AuditLogEntry => ({
      id: e.id,
      action: e.type,
      group: groupOf(e.type),
      title: e.title,
      created_at: e.timestamp,
      actor: e.user && { kind: "person", id: e.user.id, name: e.user.username },
      target: targetOf(e),
      channel: null,
      changes: [],
      details: e.metadata,
    }))
    .filter((e) => (group ? e.group === group : e.group !== "signins"))
    .filter((e) => !person || e.actor?.id === person || e.target?.id === person)
    .filter(
      (e) =>
        (!since || new Date(e.created_at) >= since) && (!until || new Date(e.created_at) < until),
    );
  const found = entries.flatMap((e) => [e.actor, e.target]).find((p) => p?.id === person);
  return {
    entries: entries.slice(skipped, skipped + ROWS_PER_PAGE),
    next_cursor: entries.length > skipped + ROWS_PER_PAGE ? skipped + ROWS_PER_PAGE : null,
    person:
      person && found ? { user_id: person, username: found.name ?? "", avatar_url: null } : null,
  };
}

async function loadPage(filters: AuditFilters, before: number | null): Promise<AuditPage> {
  try {
    return await authed.query<AuditPage>("GET", LOG, {
      query: {
        group: filters.group,
        person: filters.person,
        since: filters.from ? dayStart(filters.from)?.toISOString() : undefined,
        until: filters.to ? dayStart(filters.to, 1)?.toISOString() : undefined,
        before,
        limit: ROWS_PER_PAGE,
      },
    });
  } catch (error) {
    if (!isMissingRoute(error)) throw error;
    return olderInstancePage(filters, before ?? 0);
  }
}

/** One page of the audit log, newest first: the entries older than `before`, the `next_cursor` of the page above. */
export function useAuditLog(filters: AuditFilters, before: number | null) {
  return useQuery({
    queryKey: [...adminKeys.audit, "log", filters, before] as const,
    queryFn: () => loadPage(filters, before),
    placeholderData: keepPreviousData,
    // Most of what lands here is done on other screens, and by other people.
    refetchOnMount: "always",
    retry: false,
  });
}

/** People to narrow the log to: whose name holds `search` or, while it is empty, whoever acted last. */
export function useAuditPeople(search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...adminKeys.audit, "people", search] as const,
    queryFn: async (): Promise<AuditPerson[]> => {
      try {
        return (
          await authed.query<{ people: AuditPerson[] }>("GET", `${LOG}/people`, {
            query: { q: search },
          })
        ).people;
      } catch (error) {
        if (!isMissingRoute(error)) throw error;
        const people = new Map(
          (await listAudit()).flatMap((e) =>
            e.user ? [[e.user.id, e.user.username] as const] : [],
          ),
        );
        return [...people]
          .filter(([, name]) => name.toLowerCase().includes(search.toLowerCase()))
          .map(([user_id, username]) => ({ user_id, username, avatar_url: null }));
      }
    },
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: false,
  });
}
