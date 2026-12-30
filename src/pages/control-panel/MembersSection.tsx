import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { Avatar } from "../../components/dashboard/Avatar";
import { Panel, Tag } from "../../components/control-panel/Panel";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { ChoiceRow } from "../../components/ui/ChoiceRow";
import { useSave } from "../../components/settings/useSave";
import { Button, EmptyState, ErrorState, Input, LoadingState, Modal, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Checkbox, Label, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@pufferblow/spines";
import {
  useModerationAdmin,
  useModerationStates,
  useRoleAdmin,
  useRoles,
} from "../../features/admin/hooks";
import { canKick } from "../../features/admin/access";
import { durationLabel, TIMEOUT_CHOICES } from "../../features/admin/moderation";
import { PRESENCE } from "../../features/members/presence";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { isServerOwner, OWNER_ROLE_ID, roleNames } from "../../features/users/roles";
import type { UserProfile } from "../../features/users/types";
import { showToast } from "../../lib/toast";
import { classifyAuthError } from "../../utils/authErrors";

type Action = {
  kind: "roles" | "timeout" | "ban" | "unban" | "clear-timeout" | "kick" | "reinstate";
  member: UserProfile;
};

function RolesDialog({ member, onClose }: { member: UserProfile; onClose: () => void }) {
  const roles = useRoles();
  const admin = useRoleAdmin();
  const { run, loading, feedback } = useSave("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(member.roles_ids ?? []));

  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Roles for ${member.username}`}
      description="With none ticked they get the default role."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={loading}
            onClick={() =>
              void run(() => admin.assign.mutateAsync({ userId: member.user_id, rolesIds: [...picked] }).then(() => undefined)).then((saved) => {
                if (!saved) return;
                onClose();
                showToast(`Roles updated for ${member.username}.`);
              })
            }
          >
            Save roles
          </Button>
        </>
      }
    >
      {roles.isPending ? (
        <LoadingState message="Loading roles…" />
      ) : roles.error || !roles.data ? (
        <p className="pb-error m-0">
          {classifyAuthError(roles.error, "Couldn't load the roles.").message}
        </p>
      ) : (
        <div className="-mx-2 flex flex-col">
          {/* Ownership is handed over, not ticked. */}
          {roles.data.filter((role) => role.role_id !== OWNER_ROLE_ID).map((role) => (
            <Label
              key={role.role_id}
              className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm text-text-body hover:bg-hover"
            >
              <Checkbox checked={picked.has(role.role_id)} onCheckedChange={() => toggle(role.role_id)} />
              {role.role_name}
            </Label>
          ))}
          <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />
        </div>
      )}
    </Modal>
  );
}

function ModerationDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  const admin = useModerationAdmin();
  const { member, kind } = action;
  const { run, loading, feedback } = useSave("");
  const [minutes, setMinutes] = useState<number>(TIMEOUT_CHOICES[1]);
  const [reason, setReason] = useState("");

  const done = {
    timeout: `${member.username} is timed out for ${durationLabel(minutes)}.`,
    ban: `${member.username} is banned.`,
    unban: `${member.username} is no longer banned.`,
    "clear-timeout": `${member.username}'s timeout has ended.`,
    kick: `${member.username} was removed from the server.`,
    reinstate: `${member.username} can come back in.`,
    roles: "",
  } as const;

  const confirm = async () => {
    const worked = await run(async () => {
      const why = reason.trim() || undefined;
      if (kind === "timeout")
        await admin.timeout.mutateAsync({ userId: member.user_id, minutes, reason: why });
      else if (kind === "ban") await admin.ban.mutateAsync({ userId: member.user_id, reason: why });
      else if (kind === "unban") await admin.unban.mutateAsync(member.user_id);
      else if (kind === "kick")
        await admin.kick.mutateAsync({ userId: member.user_id, reason: why });
      else if (kind === "reinstate") await admin.reinstate.mutateAsync(member.user_id);
      else await admin.clearTimeout.mutateAsync(member.user_id);
    });
    // The dialog has nothing left to say once it worked; what happened is a notice.
    if (!worked) return;
    onClose();
    showToast(done[kind]);
  };

  const titles = {
    timeout: "Time out",
    ban: "Ban",
    unban: "Unban",
    "clear-timeout": "End timeout for",
    kick: "Remove",
    reinstate: "Let back in",
    roles: "",
  } as const;
  const asksWhy = kind === "timeout" || kind === "ban" || kind === "kick";

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`${titles[kind]} ${member.username}?`}
      description={
        kind === "ban"
          ? "They can't use this server until you unban them."
          : kind === "timeout"
            ? "They can read, but not speak or send messages, until the timeout ends."
            : kind === "kick"
              ? "They are signed out and can't get back in until you let them."
              : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={kind === "ban" || kind === "kick" ? "destructive" : "primary"}
            loading={loading}
            onClick={() => void confirm()}
          >
            {titles[kind].replace(" for", "")}
          </Button>
        </>
      }
    >
      {(asksWhy || feedback) && <div className="flex flex-col gap-4">
        {kind === "timeout" && (
          <ChoiceRow label="Length" value={String(minutes)} onChange={(next) => setMinutes(Number(next))} options={TIMEOUT_CHOICES.map((m) => ({ value: String(m), label: durationLabel(m) }))} />
        )}
        {asksWhy && (
          <Label className="flex flex-col gap-1.5 text-sm text-text-secondary">
            Reason (optional, kept in the audit log)
            <Input
              aria-label="Reason"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </Label>
        )}
        <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />
      </div>}
    </Modal>
  );
}

/** Members: who is here, what they hold, and the tools to look after them. */
export function MembersSection() {
  const { data: me } = useMyProfile();
  const { data, isPending, error, refetch } = useUsers();
  const states = useModerationStates();
  const [query, setQuery] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const mayKick = isServerOwner(me) || canKick(me?.resolved_privileges);
  const viewerIsOwner = isServerOwner(me);

  if (isPending) return <LoadingState message="Loading members…" />;
  if (error)
    return (
      <ErrorState
        title="Couldn't load members"
        message={classifyAuthError(error, "Try again.").message}
        onRetry={() => void refetch()}
      />
    );
  if (data.length === 0) return <EmptyState title="No members yet" />;

  const shown = [...data]
    .filter((m) => m.username.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.username.localeCompare(b.username));
  const known = states.data;

  return (
    <>
      <Panel
        title={`${data.length} ${data.length === 1 ? "member" : "members"}`}
        description="Change roles, time someone out, or ban them. Everything is recorded in the audit log."
        flush
        action={
          <div className="w-56">
            <Input
              aria-label="Search members"
              placeholder="Search members"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">
                Member
              </TableHead>
              <TableHead scope="col">
                Status
              </TableHead>
              <TableHead scope="col">
                Roles
              </TableHead>
              <TableHead scope="col">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((member) => {
              const state = known?.get(member.user_id);
              const isOwner = (member.roles_ids ?? []).includes(OWNER_ROLE_ID);
              const self = member.user_id === me?.user_id;
              const timedOut = state?.timeoutUntil ?? null;
              const removed = member.membership_status === "kicked";
              // The server decides; this only hides what it would refuse (a moderator is removed by the owner alone).
              const staff = (member.roles_ids ?? []).includes("moderator");
              const mayRemove = mayKick && !isOwner && !self && (viewerIsOwner || !staff);
              const moderate = !isOwner && !self && !removed;
              const actions: [Action["kind"], string][] = [
                ...(isOwner ? [] : [["roles", "Change roles…"] as [Action["kind"], string]]),
                ...(removed && mayKick ? [["reinstate", "Let back in…"] as [Action["kind"], string]] : []),
                ...(moderate ? [timedOut ? ["clear-timeout", "End timeout…"] : ["timeout", "Time out…"]] as [Action["kind"], string][] : []),
                ...(moderate && mayRemove ? [["kick", "Remove from server…"] as [Action["kind"], string]] : []),
                ...(moderate ? [state?.banned ? ["unban", "Unban…"] : ["ban", "Ban…"]] as [Action["kind"], string][] : []),
              ];
              const act = (kind: Action["kind"]) => setAction({ kind, member });
              return (
                <TableRow key={member.user_id}>
                  <TableCell>
                    <span className="inline-flex items-center gap-3">
                      <Avatar
                        name={member.username}
                        src={member.avatar_url}
                        seed={member.user_id}
                        size={32}
                        presence={member.status}
                        ringColor="var(--color-background-secondary)"
                      />
                      <span className="font-semibold">{member.username}</span>
                      {self && <span className="text-xs text-text-muted">you</span>}
                    </span>
                  </TableCell>
                  <TableCell className="text-text-tertiary">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {PRESENCE[member.status].label}
                      {state?.banned && <Tag tone="red">Banned</Tag>}
                      {removed && <Tag tone="red">Removed</Tag>}
                      {timedOut && (
                        <Tag tone="brass">
                          Timed out until{" "}
                          {timedOut.toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
                        </Tag>
                      )}
                    </span>
                  </TableCell>
                  <TableCell className="text-text-tertiary">{roleNames(member).join(", ")}</TableCell>
                  <TableCell className="text-right">
                    {actions.length > 0 && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="plain" type="button" aria-label={`Actions for ${member.username}`} className="ml-auto grid size-8 place-items-center rounded-md border-0 bg-transparent text-text-tertiary hover:bg-surface-tertiary hover:text-text data-[state=open]:bg-surface-tertiary">
                            <Ellipsis size={18} aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {actions.map(([kind, text]) => (
                            <DropdownMenuItem key={kind} variant={kind === "ban" || kind === "kick" ? "destructive" : "default"} onSelect={() => act(kind)}>
                              {text}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-text-tertiary">
                  No one called &ldquo;{query}&rdquo;.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Panel>
      {action?.kind === "roles" && (
        <RolesDialog member={action.member} onClose={() => setAction(null)} />
      )}
      {action && action.kind !== "roles" && (
        <ModerationDialog action={action} onClose={() => setAction(null)} />
      )}
    </>
  );
}
