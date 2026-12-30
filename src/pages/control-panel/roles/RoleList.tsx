import { ChevronRight, Plus, Users } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { EVERYONE_ROLE_ID, type Role } from "../../../features/admin/api";
import { permissionSummary } from "../../../features/admin/permissions";
import { OWNER_ROLE_ID } from "../../../features/users/roles";
import type { UserProfile } from "../../../features/users/types";
import { members } from "./draft";
import { RoleMark } from "./parts";

const ROW = "flex w-full cursor-pointer items-center gap-[18px] border-0 text-left text-text-tertiary transition-colors duration-(--motion-fast)";

function Words({ title, note }: { title: string; note: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="truncate text-base font-semibold text-text">{title}</span>
      <span className="text-sm text-text-tertiary">{note}</span>
    </span>
  );
}

export interface RoleListProps {
  roles: readonly Role[];
  people: readonly UserProfile[];
  title: string;
  description: string;
  onOpen: (id: string) => void;
  onNew: () => void;
}

/** Every role on a line of its own, saying what it lets people do. */
export function RoleList({ roles, people, title, description, onOpen, onNew }: RoleListProps) {
  const everyone = roles.find((r) => r.role_id === EVERYONE_ROLE_ID);
  // Where everyone's permissions reach everyone, a role is described by what it adds to them.
  const base = everyone?.can_edit ? everyone.privileges_ids : [];
  const others = roles.filter((r) => r !== everyone);
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="pb-display m-0">{title}</h1>
          <p className="m-0 text-sm text-text-tertiary">{description}</p>
        </div>
        <Button onClick={onNew}>
          <Plus size={16} aria-hidden="true" />
          New role
        </Button>
      </header>

      {everyone && (
        <Button variant="plain" type="button" onClick={() => onOpen(everyone.role_id)} className={`${ROW} rounded-lg bg-background-secondary px-6 py-[22px] hover:bg-surface-secondary`}>
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-tertiary text-text">
            <Users size={20} />
          </span>
          <Words title="Everyone" note={`What ${people.length > 0 ? `all ${members(people.length)}` : "every member"} can do, before any role is added.`} />
          <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
        </Button>
      )}

      <section aria-label="Your roles" className="flex flex-col gap-3">
        <h2 className="pb-title m-0">Your roles</h2>
        <ul className="m-0 flex list-none flex-col rounded-lg bg-background-secondary p-2">
          {others.map((role) => {
            const holders = people.filter((person) => person.roles_ids?.includes(role.role_id));
            return (
              <li key={role.role_id}>
                <Button variant="plain" type="button" onClick={() => onOpen(role.role_id)} className={`${ROW} rounded-md bg-transparent px-4 py-[18px] hover:bg-surface-secondary`}>
                  <RoleMark badge={role.badge} size={44} />
                  <Words title={role.role_name} note={role.role_id === OWNER_ROLE_ID ? "Can do everything." : permissionSummary(role.privileges_ids.filter((id) => !base.includes(id)))} />
                  <span aria-hidden="true" className="flex shrink-0 pl-2 max-md:hidden">
                    {holders.slice(0, 4).map((person) => (
                      <Avatar key={person.user_id} name={person.username} src={person.avatar_url} seed={person.user_id} size={28} className="-ml-2 shadow-[0_0_0_2px_var(--color-background-secondary)]" />
                    ))}
                  </span>
                  <span className="min-w-[88px] shrink-0 text-right text-sm max-sm:sr-only">{members(role.user_count)}</span>
                  <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
