import { canModerate, type RoleBadgeData, sameBadge } from "@pufferblow/spines";
import type { Role, RoleChange } from "../../../features/admin/api";

/** What can be changed about a role before it is saved. */
export interface RoleDraft {
  name: string;
  privileges: string[];
  badge: RoleBadgeData | null;
}

export const draftOf = (role: Role): RoleDraft => ({ name: role.role_name, privileges: role.privileges_ids, badge: role.badge ?? null });

/** The badge with the shape its role has earned: spines when it can moderate, a rounded square otherwise. */
export const shaped = (badge: RoleBadgeData, privileges: readonly string[]): RoleBadgeData => ({ ...badge, tier: canModerate(privileges) ? "staff" : "community" });

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

export function isChanged(draft: RoleDraft, role: Role): boolean {
  return draft.name.trim() !== role.role_name || !sameSet(draft.privileges, role.privileges_ids) || !sameBadge(draft.badge, role.badge);
}

/** What to send. The badge goes along only when it, or the shape it should have, is not what the role has now. */
export function changeOf(draft: RoleDraft, role: Role | null): RoleChange {
  const change: RoleChange = { role_name: draft.name.trim(), privileges_ids: draft.privileges };
  if (!draft.badge) return role?.badge ? { ...change, remove_badge: true } : change;
  const badge = shaped(draft.badge, draft.privileges);
  return role && sameBadge(badge, role.badge) ? change : { ...change, badge };
}

export const members = (count: number) => `${count} ${count === 1 ? "member" : "members"}`;
