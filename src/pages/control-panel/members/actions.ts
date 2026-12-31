import type { Member } from "../../../features/admin/members";
import { isServerOwner } from "../../../features/users/roles";
import type { UserProfile } from "../../../features/users/types";

export type MemberActionKind = "roles" | "timeout" | "ban" | "unban" | "clear-timeout" | "kick" | "reinstate" | "reset-code";

export interface MemberAction {
  kind: MemberActionKind;
  member: Member;
}

export const ACTION_LABELS: Record<MemberActionKind, string> = {
  roles: "Change roles…",
  timeout: "Time out…",
  "clear-timeout": "End timeout…",
  kick: "Remove from server…",
  reinstate: "Let back in…",
  ban: "Ban…",
  unban: "Unban…",
  "reset-code": "Make a password reset code…",
};

/** Holding any of these makes someone staff: only the owner removes them (`STAFF_PRIVILEGES` on the instance). */
const STAFF_PRIVILEGES = ["kick_users", "ban_users", "manage_join_requests"];

const isStaff = (member: Member) =>
  (member.roles_ids ?? []).includes("moderator") || (member.resolved_roles ?? []).some((role) => role.privileges_ids?.some((id) => STAFF_PRIVILEGES.includes(id)));

/** What this viewer can do to someone, in menu order. The instance decides; this leaves out what it would refuse. */
export function actionsFor(member: Member, viewer: UserProfile | undefined): MemberActionKind[] {
  if (!viewer || isServerOwner(member)) return [];
  const owner = isServerOwner(viewer);
  const may = (privilege: string) => owner || !!viewer.resolved_privileges?.includes(privilege);
  const self = member.user_id === viewer.user_id;
  const { is_banned: banned, is_timed_out: timedOut } = member.moderation_state;
  const status = member.membership_status ?? "active";

  const actions: MemberActionKind[] = [];
  if (status === "active" && !banned && may("manage_server_privileges")) actions.push("roles");
  if (self) return actions;
  if (status === "active" && !banned && may("mute_users")) actions.push(timedOut ? "clear-timeout" : "timeout");
  // Someone who joined from another server has no password here, and the owner resets their own on the server itself.
  if (owner && status === "active" && !banned && member.origin_server === viewer.origin_server) actions.push("reset-code");
  if (status === "active" && !banned && may("kick_users") && (owner || !isStaff(member))) actions.push("kick");
  if (status === "kicked" && !banned && may("kick_users")) actions.push("reinstate");
  // Joined by following the community: they have no account here to give roles to or time out.
  if (status === "federated" && !banned && may("kick_users")) actions.push("kick");
  if (may("ban_users")) actions.push(banned ? "unban" : "ban");
  return actions;
}
