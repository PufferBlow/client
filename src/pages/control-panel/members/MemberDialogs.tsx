import { useState } from "react";
import { FeedbackLine } from "../../../components/settings/SettingsParts";
import { useSave } from "../../../components/settings/useSave";
import { ChoiceRow } from "../../../components/ui/ChoiceRow";
import { Button, Checkbox, Input, Label, LoadingState, Modal } from "@pufferblow/spines";
import { EVERYONE_ROLE_ID, type Role } from "../../../features/admin/api";
import { useModerationAdmin, useRoleAdmin, useRoles } from "../../../features/admin/hooks";
import type { Member } from "../../../features/admin/members";
import { durationLabel, TIMEOUT_CHOICES } from "../../../features/admin/moderation";
import { OWNER_ROLE_ID } from "../../../features/users/roles";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";
import { RoleMark } from "../roles/parts";
import type { MemberAction, MemberActionKind } from "./actions";

export interface RolesDialogProps {
  member: Member;
  /** Whether this role is the viewer's to give and take: nobody hands out more than they can do themselves. */
  mayGive: (role: Role) => boolean;
  onClose: () => void;
}

export function RolesDialog({ member, mayGive, onClose }: RolesDialogProps) {
  const roles = useRoles();
  const admin = useRoleAdmin();
  const { run, loading, feedback } = useSave("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(member.roles_ids ?? []));

  // Ownership is handed over, not ticked, and the role everyone has is not one to give.
  const offered = (roles.data ?? []).filter((role) => role.role_id !== OWNER_ROLE_ID && role.role_id !== EVERYONE_ROLE_ID);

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
      description="Each role adds to what everyone can do."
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
          {offered.map((role) => {
            const locked = !mayGive(role);
            return (
              <Label
                key={role.role_id}
                title={locked ? "This role can do more than you can" : undefined}
                className={`flex items-center gap-3 rounded-md px-2 py-2.5 text-sm text-text-body ${locked ? "opacity-50" : "cursor-pointer hover:bg-hover"}`}
              >
                <Checkbox checked={picked.has(role.role_id)} disabled={locked} onCheckedChange={() => toggle(role.role_id)} />
                <RoleMark badge={role.badge} size={20} />
                {role.role_name}
              </Label>
            );
          })}
          {offered.length === 0 && <p className="m-0 px-2 text-sm text-text-tertiary">There are no roles to give yet. Make one under Roles.</p>}
          <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />
        </div>
      )}
    </Modal>
  );
}

/** What only asks to be confirmed, with a reason or a length; the others have a dialog of their own. */
type ModerationAction = MemberAction & { kind: Exclude<MemberActionKind, "roles" | "reset-code"> };

export function ModerationDialog({ action, onClose }: { action: ModerationAction; onClose: () => void }) {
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
