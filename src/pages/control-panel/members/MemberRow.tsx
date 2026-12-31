import { Copy, Ellipsis, History } from "lucide-react";
import { Link } from "react-router";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, RoleTag, TableCell, TableRow } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { useProfileCard } from "../../../components/profile/profileCardContext";
import type { Member, MemberState } from "../../../features/admin/members";
import { fromNow, lastSeen } from "../../../features/members/lastSeen";
import { rolesOf } from "../../../features/users/roles";
import { copyToClipboard } from "../../../lib/clipboard";
import { showToast } from "../../../lib/toast";
import { ACTION_LABELS, type MemberActionKind } from "./actions";

/** More tags than this and the row grows taller than the rest. */
const TAGS = 2;

const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString([], { dateStyle: "medium" }) : "");
const exactly = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : undefined);

function When({ iso, children }: { iso: string | null | undefined; children: string }) {
  return iso ? (
    <time dateTime={iso} title={exactly(iso)}>
      {children}
    </time>
  ) : (
    <>{children}</>
  );
}

function Roles({ member }: { member: Member }) {
  const roles = rolesOf(member);
  if (roles.length === 0) return <span className="text-text-muted">–</span>;
  const more = roles.slice(TAGS);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {roles.slice(0, TAGS).map((role) => (
        <RoleTag key={role.id} name={role.name} colour={role.colour} badge={role.badge} />
      ))}
      {more.length > 0 && (
        <span className="text-xs text-text-tertiary" title={more.map((role) => role.name).join(", ")}>
          +{more.length}
        </span>
      )}
    </span>
  );
}

export interface MemberRowProps {
  member: Member;
  /** Which list this is: people who are banned or timed out show why and by whom instead of roles and dates. */
  state: MemberState;
  self: boolean;
  /** The server they are on, so that only people from another one show theirs. */
  home: string | undefined;
  actions: readonly MemberActionKind[];
  onAction: (kind: MemberActionKind) => void;
  /** Whether the viewer can open the audit log. */
  mayReadLog: boolean;
}

export function MemberRow({ member, state, self, home, actions, onAction, mayReadLog }: MemberRowProps) {
  const profileCard = useProfileCard();
  const { moderation_state: standing } = member;
  const note = [self && "You", home && member.origin_server && member.origin_server !== home && `@${member.origin_server}`, member.membership_status === "federated" && "Joined by following"].filter(Boolean).join(" · ");
  const copyId = async () => {
    if (await copyToClipboard(member.user_id)) showToast("User ID copied.");
    else showToast("Couldn't copy the ID.", "error");
  };

  return (
    <TableRow>
      <TableCell className="py-2.5">
        <span className="flex items-center gap-3">
          <Avatar name={member.username} src={member.avatar_url} seed={member.user_id} size={36} presence={member.status} ringColor="var(--color-background-secondary)" />
          <span className="min-w-0 leading-tight">
            <Button
              variant="plain"
              type="button"
              aria-label={`View ${member.username}'s profile`}
              className="block max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-sm font-semibold text-text hover:underline"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                profileCard.open(member.user_id, { x: rect.left, y: rect.bottom + 8 });
              }}
            >
              {member.username}
            </Button>
            {note && <span className="pb-meta mt-0.5 block truncate text-xs">{note}</span>}
            {state === "active" && standing.is_timed_out && standing.timeout_until && (
              <span className="mt-0.5 block text-xs text-warning" title={exactly(standing.timeout_until)}>
                Timed out, ends {fromNow(standing.timeout_until)}
              </span>
            )}
          </span>
        </span>
      </TableCell>

      {state === "banned" || state === "timed_out" ? (
        <>
          <TableCell className="py-2.5 text-text-body">
            {(state === "banned" ? standing.ban_reason : standing.timeout_reason) || <span className="text-text-muted">No reason given</span>}
          </TableCell>
          <TableCell className="py-2.5 text-text-tertiary max-lg:hidden">{standing.by ?? "–"}</TableCell>
          <TableCell className="whitespace-nowrap py-2.5 text-text-tertiary max-md:hidden">
            {state === "banned" ? <When iso={standing.banned_at}>{day(standing.banned_at) || "–"}</When> : <When iso={standing.timeout_until}>{standing.timeout_until ? fromNow(standing.timeout_until) : "–"}</When>}
          </TableCell>
        </>
      ) : (
        <>
          <TableCell className="py-2.5">
            <Roles member={member} />
          </TableCell>
          <TableCell className="whitespace-nowrap py-2.5 text-text-tertiary max-lg:hidden">
            <When iso={member.created_at}>{day(member.created_at) || "–"}</When>
          </TableCell>
          <TableCell className="whitespace-nowrap py-2.5 text-text-tertiary max-md:hidden">
            <When iso={member.status === "offline" ? member.last_seen : null}>{lastSeen(member)}</When>
          </TableCell>
        </>
      )}

      <TableCell className="w-14 py-2.5 text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="plain"
              type="button"
              aria-label={`Actions for ${member.username}`}
              className="ml-auto grid size-9 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-text-tertiary hover:bg-surface-tertiary hover:text-text data-[state=open]:bg-surface-tertiary"
            >
              <Ellipsis size={18} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {actions.map((kind) => (
              <DropdownMenuItem key={kind} variant={kind === "ban" || kind === "kick" ? "destructive" : "default"} onSelect={() => onAction(kind)}>
                {ACTION_LABELS[kind]}
              </DropdownMenuItem>
            ))}
            {actions.length > 0 && <DropdownMenuSeparator />}
            {mayReadLog && (
              <DropdownMenuItem asChild>
                <Link to={`/control-panel/audit?person=${encodeURIComponent(member.user_id)}`}>
                  <History size={16} aria-hidden="true" />
                  See in the audit log
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => void copyId()}>
              <Copy size={16} aria-hidden="true" />
              Copy user ID
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
