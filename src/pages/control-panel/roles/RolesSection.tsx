import { useState } from "react";
import { ErrorState, LoadingState } from "@pufferblow/spines";
import type { Role } from "../../../features/admin/api";
import { usePrivileges, useRoles } from "../../../features/admin/hooks";
import { permissionGroups } from "../../../features/admin/permissions";
import { useMyProfile, useUsers } from "../../../features/users/hooks";
import { isServerOwner } from "../../../features/users/roles";
import { personName } from "../../../lib/personName";
import { classifyAuthError } from "../../../utils/authErrors";
import { SECTIONS } from "../sections";
import { NewRole } from "./NewRole";
import { RoleList } from "./RoleList";
import { RolePage } from "./RolePage";

type View = { at: "list" } | { at: "new" } | { at: "role"; id: string; made?: Role };

const { label, description } = SECTIONS.find((s) => s.id === "roles")!;

/** Roles: the list, a page for each one, and the place to make your own. */
export function RolesSection() {
  const roles = useRoles();
  const privileges = usePrivileges();
  const { data: me } = useMyProfile();
  const { data: people = [] } = useUsers();
  const [view, setView] = useState<View>({ at: "list" });

  if (roles.isPending || privileges.isPending) return <LoadingState message="Loading roles…" />;
  if (roles.error || !roles.data || privileges.error || !privileges.data) {
    return (
      <ErrorState
        title="Couldn't load roles"
        message={classifyAuthError(roles.error ?? privileges.error, "Try again.").message}
        onRetry={() => {
          void roles.refetch();
          void privileges.refetch();
        }}
      />
    );
  }

  const viewerIsOwner = isServerOwner(me);
  const groups = permissionGroups(privileges.data);
  const mine = me?.resolved_privileges ?? [];
  const grantable = groups.flatMap((g) => g.items.map((item) => item.id)).filter((id) => viewerIsOwner || mine.includes(id));
  const toList = () => setView({ at: "list" });
  // A role that was just made is shown from the server's answer until the list has caught up.
  const open = view.at === "role" ? (roles.data.find((r) => r.role_id === view.id) ?? view.made) : undefined;
  const here = people
    .filter((person) => !["kicked", "remote", "deleted"].includes(person.membership_status ?? "active"))
    .map((person) => ({ ...person, username: personName({ username: person.username, host: person.origin_server }, me?.origin_server) }));

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-7 md:py-3.5">
      {view.at === "new" ? (
        <NewRole roles={roles.data} grantable={grantable} onBack={toList} onCreated={(role) => setView({ at: "role", id: role.role_id, made: role })} />
      ) : open ? (
        <RolePage
          key={open.role_id}
          role={open}
          roles={roles.data}
          people={here}
          groups={groups}
          grantable={grantable}
          viewerIsOwner={viewerIsOwner}
          onBack={toList}
          onOpen={(role) => setView({ at: "role", id: role.role_id, made: role })}
        />
      ) : (
        <RoleList roles={roles.data} people={here} title={label} description={description} onOpen={(id) => setView({ at: "role", id })} onNew={() => setView({ at: "new" })} />
      )}
    </div>
  );
}
