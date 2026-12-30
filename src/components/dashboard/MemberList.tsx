import { lookOf, RoleBadge, SkeletonRow, Button } from "@pufferblow/spines";
import { useMemo } from "react";
import { groupByRole } from "../../features/members/groups";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { nameColour } from "../../features/users/nameColour";
import type { UserProfile } from "../../features/users/types";
import { useProfileCard } from "../profile/profileCardContext";
import { shownBadge } from "../../features/users/roles";
import { Avatar } from "./Avatar";

/** One person. Their frame and name style follow them here; their card theme and banner stay on the card. */
function MemberRow({ member, home }: { member: UserProfile; home?: string }) {
  const profileCard = useProfileCard();
  const look = lookOf(member);
  const offline = member.status === "offline";
  const colour = offline ? undefined : nameColour(member);
  const customFont = look.settings.name_font !== "barlow";
  const badge = shownBadge(member);
  // Local people show no host; remote ones always do. It goes under the name, which needs the whole row to be readable.
  const remoteHost = home && member.origin_server && member.origin_server !== home ? member.origin_server : undefined;
  // The dot on the avatar already says who is online, so only what it cannot say is written out.
  const detail = [member.custom_status, remoteHost && `@${remoteHost}`].filter(Boolean).join(" · ");

  return (
    <li>
      <Button variant="plain"
        type="button"
        aria-label={`View ${member.username}'s profile`}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          profileCard.open(member.user_id, { x: rect.left - 308, y: rect.top });
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent p-1.5 text-left transition-colors duration-(--motion-fast) hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
      >
        <Avatar name={member.username} src={member.avatar_url} seed={member.user_id} size={32} presence={member.status} frame={look.ringSmall} />
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span
              className={`truncate text-sm font-semibold ${offline ? "text-text-muted" : "text-text-body"}`}
              style={customFont ? { color: colour, font: look.nameStyle.fontSmall, letterSpacing: look.nameStyle.letterSpacing, textTransform: look.nameStyle.textTransform } : { color: colour }}
            >
              {member.username}
            </span>
            {badge && <RoleBadge badge={badge.badge} size={20} label={badge.name} />}
          </div>
          {detail && (
            <div className="pb-meta truncate" title={detail}>
              {detail}
            </div>
          )}
        </div>
      </Button>
    </li>
  );
}

function MemberGroup({ label, members, home }: { label: string; members: UserProfile[]; home?: string }) {
  if (members.length === 0) return null;
  return (
    <section aria-label={label}>
      <h3 className="pb-section-label m-0 px-1.5 pb-1.5 pt-3">
        {label} — {members.length}
      </h3>
      <ul className="m-0 list-none p-0">
        {members.map((member) => (
          <MemberRow key={member.user_id} member={member} home={home} />
        ))}
      </ul>
    </section>
  );
}

/** Everyone on the instance. The backend has no per-channel member list. */
export function MemberList() {
  const { data: users, isPending, error } = useUsers();
  const { data: me } = useMyProfile();

  const groups = useMemo(() => groupByRole(users ?? []), [users]);

  return (
    <aside aria-label="Members" className="w-60 shrink-0 overflow-y-auto rounded-lg bg-background-secondary px-2.5 py-3 max-lg:fixed max-lg:inset-y-2 max-lg:right-2 max-lg:z-20 max-lg:shadow-modal">
      {isPending ? (
        <div role="status" className="flex flex-col pt-2" aria-busy="true">
          <span className="sr-only">Loading members…</span>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonRow key={i} index={i} avatar={32} />
          ))}
        </div>
      ) : error && !users ? (
        <p className="pb-error px-2 pt-2">Couldn&apos;t load members.</p>
      ) : (
        <>
          {groups.map((group) => (
            <MemberGroup key={group.id} label={group.label} members={group.members} home={me?.origin_server} />
          ))}
        </>
      )}
    </aside>
  );
}
