import { useState } from "react";
import { Copy, Trash2, Users } from "lucide-react";
import { Button, Modal, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import { FeedbackLine } from "../../../components/settings/SettingsParts";
import { useSave } from "../../../components/settings/useSave";
import { EVERYONE_ROLE_ID, mayDeleteRole, mayEditRole, type Role } from "../../../features/admin/api";
import { useRoleAdmin } from "../../../features/admin/hooks";
import type { PermissionGroup } from "../../../features/admin/permissions";
import { OWNER_ROLE_ID } from "../../../features/users/roles";
import type { UserProfile } from "../../../features/users/types";
import { showToast } from "../../../lib/toast";
import { changeOf, draftOf, isChanged, members, type RoleDraft, shaped } from "./draft";
import { BackToRoles, RoleMark } from "./parts";
import { RoleLook } from "./RoleLook";
import { RoleMembers } from "./RoleMembers";
import { RolePermissions } from "./RolePermissions";

const TABS = [
  ["permissions", "Permissions"],
  ["look", "Look"],
  ["members", "Members"],
] as const;

export interface RolePageProps {
  role: Role;
  roles: readonly Role[];
  people: readonly UserProfile[];
  groups: readonly PermissionGroup[];
  grantable: readonly string[];
  viewerIsOwner: boolean;
  onBack: () => void;
  onOpen: (role: Role) => void;
}

/** One role: what it allows, how it looks and who has it. */
export function RolePage({ role, roles, people, groups, grantable, viewerIsOwner, onBack, onOpen }: RolePageProps) {
  const admin = useRoleAdmin();
  const saving = useSave("Role saved.");
  const copying = useSave("");
  const removing = useSave("");
  const [edited, setEdited] = useState<RoleDraft | null>(null);
  const [nudged, setNudged] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isOwnerRole = role.role_id === OWNER_ROLE_ID;
  const isEveryone = role.role_id === EVERYONE_ROLE_ID;
  const draft = edited ?? draftOf(role);
  const dirty = edited !== null && isChanged(edited, role);
  const unnamed = draft.name.trim() === "";
  // Someone who is not the owner may only touch a role that allows no more than they can do.
  const outranks = !viewerIsOwner && !role.privileges_ids.every((id) => grantable.includes(id));
  const readOnly = !mayEditRole(role) || outranks;
  const everyone = roles.find((r) => r.role_id === EVERYONE_ROLE_ID);
  // Instances that let Everyone be edited also give it to everyone, whatever else they hold.
  const base = !isEveryone && everyone?.can_edit ? everyone.privileges_ids : [];

  const change = (next: Partial<RoleDraft>) => {
    setEdited({ ...draft, ...next });
    setNudged(false);
  };
  /** Runs `leave` unless that would lose something unsaved. */
  const guarded = (leave: () => void) => (dirty ? setNudged(true) : leave());

  const save = async () => {
    if (await saving.run(() => admin.update.mutateAsync({ roleId: role.role_id, ...changeOf(draft, role) }).then(() => undefined))) {
      setEdited(null);
      setNudged(false);
      showToast(isEveryone ? "Saved what everyone can do." : `${draft.name.trim()} saved.`);
    }
  };
  const duplicate = async () => {
    const taken = new Set(roles.map((r) => r.role_name.toLowerCase()));
    let name = `${role.role_name.slice(0, 32)} copy`;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${role.role_name.slice(0, 32)} copy ${n}`;
    let made: Role | null = null;
    const worked = await copying.run(async () => {
      made = (await admin.create.mutateAsync(changeOf({ ...draftOf(role), name }, null))).role;
    });
    if (worked && made) {
      showToast(`${name} created.`);
      onOpen(made);
    }
  };
  const remove = async () => {
    if (await removing.run(() => admin.remove.mutateAsync(role.role_id).then(() => undefined))) {
      showToast(`${role.role_name} deleted.`);
      onBack();
    }
  };

  const title = isEveryone ? "Everyone" : draft.name.trim() || "Untitled role";
  const permissions = <RolePermissions groups={groups} picked={draft.privileges} onChange={(privileges) => change({ privileges })} base={base} grantable={grantable} readOnly={readOnly} />;

  return (
    <>
      <BackToRoles onClick={() => guarded(onBack)} />
      <header className="flex flex-wrap items-center gap-[18px]">
        {isEveryone ? (
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-xl bg-surface-tertiary text-text">
            <Users size={26} />
          </span>
        ) : (
          <RoleMark badge={draft.badge && (isOwnerRole ? draft.badge : shaped(draft.badge, draft.privileges))} size={56} />
        )}
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
          <h1 className="pb-display m-0 [overflow-wrap:anywhere]">{title}</h1>
          <p className="m-0 text-sm text-text-tertiary">{isEveryone ? "What every member can do, before any role is added." : members(role.user_count)}</p>
        </div>
        {!role.is_system && !outranks && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={copying.loading} onClick={() => guarded(() => void duplicate())}>
              <Copy size={16} aria-hidden="true" />
              Duplicate
            </Button>
            <Button variant="danger" disabled={!mayDeleteRole(role)} title={mayDeleteRole(role) ? undefined : "Take this role off its members first"} onClick={() => setDeleting(true)}>
              <Trash2 size={16} aria-hidden="true" />
              Delete
            </Button>
          </div>
        )}
      </header>
      {copying.feedback?.kind === "error" && <FeedbackLine feedback={copying.feedback} />}
      {readOnly && !isOwnerRole && (
        <p className="m-0 rounded-lg bg-background-secondary px-5 py-4 text-sm text-text-body">
          {outranks ? "This role can do things you can't, so you can look at it but not change it." : "This server is on an older version, where built-in roles can't be changed."}
        </p>
      )}

      {isOwnerRole ? (
        <section className="flex flex-col gap-2 rounded-lg bg-background-secondary px-6 py-7">
          <h2 className="pb-title m-0">The owner can do everything</h2>
          <p className="m-0 text-sm text-text-tertiary">There is nothing to switch on or off, so nobody can lock themselves out of their own server.</p>
        </section>
      ) : isEveryone ? (
        permissions
      ) : (
        <Tabs defaultValue="permissions" className="flex flex-col gap-7">
          <TabsList aria-label="Role settings" className="flex gap-7 border-b border-border">
            {TABS.map(([id, label]) => (
              <TabsTrigger
                key={id}
                variant="plain"
                value={id}
                className="-mb-px h-12 cursor-pointer border-0 border-b-2 border-transparent bg-transparent p-0 text-base font-semibold text-text-tertiary hover:text-text focus-visible:outline-2 focus-visible:outline-focus data-[state=active]:border-text data-[state=active]:text-text"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="permissions">{permissions}</TabsContent>
          <TabsContent value="look">
            <RoleLook draft={draft} onChange={change} readOnly={readOnly} />
          </TabsContent>
          <TabsContent value="members">
            {/* Built-in roles could always be given to people, even where they can't be edited. */}
            <RoleMembers role={role} people={people} readOnly={outranks} viewerIsOwner={viewerIsOwner} />
          </TabsContent>
        </Tabs>
      )}

      {dirty && (
        <div className={`sticky bottom-0 z-10 mt-auto flex flex-wrap items-center gap-2 rounded-lg border-2 bg-surface-tertiary py-3 pl-5 pr-3 shadow-popover ${nudged ? "border-warning" : "border-transparent"}`}>
          <div role="status" className="flex-[1_1_180px] text-sm font-semibold text-text">
            {saving.feedback?.kind === "error" ? (
              <FeedbackLine feedback={saving.feedback} />
            ) : unnamed ? (
              "The role needs a name."
            ) : nudged ? (
              "Save or discard your changes first."
            ) : (
              "You have unsaved changes."
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEdited(null);
                setNudged(false);
              }}
            >
              Discard
            </Button>
            <Button loading={saving.loading} disabled={unnamed} onClick={() => void save()}>
              Save changes
            </Button>
          </div>
        </div>
      )}

      <Modal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete ${role.role_name}?`}
        description={role.user_count > 0 ? `${members(role.user_count)} will lose it. They keep their account and their other roles.` : "Nobody has it right now."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button variant="destructive" loading={removing.loading} onClick={() => void remove()}>
              Delete role
            </Button>
          </>
        }
      >
        {removing.feedback?.kind === "error" && <FeedbackLine feedback={removing.feedback} />}
      </Modal>
    </>
  );
}
