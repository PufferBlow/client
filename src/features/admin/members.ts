import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ROWS_PER_PAGE } from "../../lib/paging";
import { ApiError } from "../../services/api";
import { authed } from "../../services/authed";
import { asPresence, isOnline } from "../members/presence";
import { listUsers } from "../users/api";
import type { UserProfile, UserRole } from "../users/types";
import { EVERYONE_ROLE_ID, listAudit } from "./api";
import { moderationStates } from "./moderation";

/** The member list for the people who look after a server: one page at a time, searched and sorted by the instance. */

export type MemberState = "active" | "timed_out" | "banned" | "removed";
export type MemberSort = "name" | "newest" | "oldest" | "seen";

/** What the list knows about someone: less than a profile, plus how they stand. */
export interface Member extends Pick<UserProfile, "user_id" | "username" | "avatar_url" | "status" | "origin_server" | "membership_status" | "created_at" | "last_seen" | "roles_ids"> {
  resolved_roles?: (UserRole & { privileges_ids?: string[] })[];
  moderation_state: {
    is_banned: boolean;
    ban_reason: string | null;
    banned_at: string | null;
    is_timed_out: boolean;
    timeout_until: string | null;
    timeout_reason: string | null;
    /** The name of whoever banned them or timed them out. */
    by: string | null;
  };
}

export interface MemberQuery {
  q: string;
  /** A role id, or "" for everyone. */
  role: string;
  state: MemberState;
  sort: MemberSort;
  page: number;
}

export interface MemberPage {
  members: Member[];
  /** How many match the search and the role, in every state. */
  counts: Record<MemberState, number>;
  /** The page this is: the last one, when a later one was asked for. */
  page: number;
  pages: number;
  per_page: number;
}

export const memberKeys = { all: ["admin", "members"] as const };

const byName = (a: Member, b: Member) => a.username.localeCompare(b.username);
const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);
const ORDER: Record<MemberSort, (a: Member, b: Member) => number> = {
  name: byName,
  newest: (a, b) => time(b.created_at) - time(a.created_at) || byName(a, b),
  oldest: (a, b) => time(a.created_at) - time(b.created_at) || byName(a, b),
  seen: (a, b) => Number(isOnline(b.status)) - Number(isOnline(a.status)) || time(b.last_seen) - time(a.last_seen) || byName(a, b),
};

function inState({ moderation_state: { is_banned, is_timed_out }, membership_status }: Member, state: MemberState): boolean {
  if (is_banned) return state === "banned";
  if (membership_status === "kicked") return state === "removed";
  return (membership_status ?? "active") === "active" && (state === "active" || (state === "timed_out" && is_timed_out));
}

/** The same page worked out here, for an instance from before it could page the list itself. */
export function pageOf(members: readonly Member[], { q, role, state, sort, page }: MemberQuery): MemberPage {
  const text = q.trim().toLowerCase();
  const matching = members.filter((m) => m.username.toLowerCase().includes(text) && (!role || role === EVERYONE_ROLE_ID || (m.roles_ids ?? []).includes(role)));
  const count = (wanted: MemberState) => matching.filter((m) => inState(m, wanted)).length;
  const counts = { active: count("active"), timed_out: count("timed_out"), banned: count("banned"), removed: count("removed") };
  const pages = Math.max(1, Math.ceil(counts[state] / ROWS_PER_PAGE));
  const at = Math.min(Math.max(1, page), pages);
  const shown = matching.filter((m) => inState(m, state)).sort(ORDER[sort]);
  return { members: shown.slice((at - 1) * ROWS_PER_PAGE, at * ROWS_PER_PAGE), counts, page: at, pages, per_page: ROWS_PER_PAGE };
}

async function listEveryone(): Promise<Member[]> {
  // Bans and timeouts are in the audit log there, which a moderator may not be allowed to read.
  const [users, audit] = await Promise.all([listUsers(), listAudit().catch(() => [])]);
  const states = moderationStates(audit);
  return users.map((user) => {
    const state = states.get(user.user_id);
    return {
      ...user,
      moderation_state: {
        is_banned: state?.banned ?? false,
        ban_reason: null,
        banned_at: null,
        is_timed_out: !!state?.timeoutUntil,
        timeout_until: state?.timeoutUntil?.toISOString() ?? null,
        timeout_reason: null,
        by: null,
      },
    };
  });
}

export async function listMembers(query: MemberQuery): Promise<MemberPage> {
  try {
    const { q, role, state, sort, page } = query;
    const found = await authed.query<MemberPage>("GET", "/api/v1/server/members", {
      query: { q: q.trim() || undefined, role: role || undefined, state, sort, page, per_page: ROWS_PER_PAGE },
    });
    return { ...found, members: found.members.map((m) => ({ ...m, status: asPresence(m.status) })) };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    return pageOf(await listEveryone(), query);
  }
}

/** One page of members. The page before stays up while the next one loads. */
export const useMembers = (query: MemberQuery) =>
  useQuery({
    queryKey: [...memberKeys.all, query],
    queryFn: () => listMembers(query),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 15_000,
  });
