import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Input } from "@pufferblow/spines";
import { Paged } from "../../../components/ui/Paged";
import { Avatar } from "../../../components/dashboard/Avatar";
import { useRoleAdmin } from "../../../features/admin/hooks";
import type { Role } from "../../../features/admin/api";
import { isServerOwner } from "../../../features/users/roles";
import type { UserProfile } from "../../../features/users/types";
import { ROWS_PER_PAGE } from "../../../lib/paging";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";
import { members } from "./draft";

/** More than this and searching is quicker than scrolling. */
const SHOWN = ROWS_PER_PAGE;

function Person({ person, children }: { person: UserProfile; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3.5 py-2.5">
      <Avatar name={person.username} src={person.avatar_url} seed={person.user_id} size={36} />
      <span className="min-w-0 flex-1 truncate text-base font-semibold text-text">{person.username}</span>
      {children}
    </li>
  );
}

export interface RoleMembersProps {
  role: Role;
  people: readonly UserProfile[];
  readOnly: boolean;
  /** The owner's roles are only the owner's to change. */
  viewerIsOwner: boolean;
}

/** Who holds the role. Adding and removing happen at once: there is nothing to save. */
export function RoleMembers({ role, people, readOnly, viewerIsOwner }: RoleMembersProps) {
  const { assign } = useRoleAdmin();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const has = (person: UserProfile) => (person.roles_ids ?? []).includes(role.role_id);
  const mayChange = (person: UserProfile) => !readOnly && (viewerIsOwner || !isServerOwner(person));
  const byName = [...people].sort((a, b) => a.username.localeCompare(b.username));
  const holders = byName.filter(has);
  const found = byName.filter((person) => !has(person) && mayChange(person) && (person.membership_status ?? "active") === "active" && person.username.toLowerCase().includes(query.trim().toLowerCase()));

  const change = async (person: UserProfile, rolesIds: string[], done: string) => {
    try {
      await assign.mutateAsync({ userId: person.user_id, rolesIds });
      showToast(done);
    } catch (error) {
      showToast(classifyAuthError(error, `Couldn't change ${person.username}'s roles. Try again.`).message, "error");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="pb-title m-0">{members(holders.length)}</h2>
        {!readOnly && (
          <Button
            variant="secondary"
            aria-expanded={adding}
            onClick={() => {
              setAdding(!adding);
              setQuery("");
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Add people
          </Button>
        )}
      </div>

      {adding && (
        <section aria-label="Add people" className="flex flex-col gap-3 rounded-lg bg-background-secondary p-5">
          <Input autoFocus aria-label="Search people" placeholder="Search people" value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul className="m-0 flex max-h-[340px] list-none flex-col overflow-y-auto p-0">
            {found.slice(0, SHOWN).map((person) => (
              <Person key={person.user_id} person={person}>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Add ${person.username}`}
                  disabled={assign.isPending}
                  onClick={() => void change(person, [...(person.roles_ids ?? []), role.role_id], `${person.username} is now ${role.role_name}.`)}
                >
                  Add
                </Button>
              </Person>
            ))}
          </ul>
          {found.length > SHOWN && <p className="m-0 text-sm text-text-tertiary">{found.length - SHOWN} more. Search to find them.</p>}
          {found.length === 0 && <p className="m-0 text-sm text-text-tertiary">{query.trim() ? "Nobody else matches." : "Everyone already has this role."}</p>}
        </section>
      )}

      {holders.length > 0 ? (
        <Paged label="Role member pages" items={holders}>
          {(rows) => (
            <ul aria-label="People with this role" className="m-0 flex list-none flex-col rounded-lg bg-background-secondary px-5 py-2">
              {rows.map((person) => (
                <Person key={person.user_id} person={person}>
                  {mayChange(person) && (
                    <Button
                      size="sm"
                      variant="plain"
                      aria-label={`Remove ${person.username}`}
                      disabled={assign.isPending}
                      className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-3 text-sm font-semibold text-text-body hover:bg-surface-tertiary hover:text-text disabled:opacity-50"
                      onClick={() => void change(person, (person.roles_ids ?? []).filter((id) => id !== role.role_id), `${person.username} no longer has ${role.role_name}.`)}
                    >
                      <X size={16} aria-hidden="true" />
                      Remove
                    </Button>
                  )}
                </Person>
              ))}
            </ul>
          )}
        </Paged>
      ) : (
        <p className="m-0 rounded-lg bg-background-secondary px-6 py-10 text-center text-sm text-text-tertiary">Nobody has this role yet.</p>
      )}
    </div>
  );
}
