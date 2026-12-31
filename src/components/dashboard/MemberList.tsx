import { personName } from "../../lib/personName";
import { lookOf, type ProfileSettings, RoleBadge, SkeletonRow, Button } from "@pufferblow/spines";
import { useMemo } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { groupByRole } from "../../features/members/groups";
import { useMemberBatches } from "../../features/members/useMemberBatches";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { nameColour } from "../../features/users/nameColour";
import type { UserProfile } from "../../features/users/types";
import { useFolded } from "../../lib/useFolded";
import { useProfileCard } from "../profile/profileCardContext";
import { shownBadge } from "../../features/users/roles";
import { Avatar } from "./Avatar";

/**
 * A person as the member list shows them: their frame, name style and nameplate follow them here, their card theme
 * stays on the card. `draft` and `avatarSrc` draw choices that are not saved yet (the profile editor's preview).
 */
export function MemberFace({ member, home, draft, avatarSrc }: { member: UserProfile; home?: string; draft?: ProfileSettings; avatarSrc?: string }) {
  const look = lookOf(member, draft);
  const offline = member.status === "offline";
  const colour = offline ? undefined : draft ? look.hex : nameColour(member);
  const customFont = look.settings.name_font !== "barlow";
  const badge = shownBadge(member);
  // The dot on the avatar already says who is online, so only what it cannot say is written out.
  const name = personName({ username: member.username, host: member.origin_server }, home);
  // Where someone is from is on their profile card, one click away.
  const detail = member.custom_status;

  return (
    <>
      {look.nameplate && !offline && (
        // Faded towards the text, which starts on the left.
        <span
          data-testid="nameplate"
          aria-hidden="true"
          className="absolute inset-0 -z-10 opacity-45"
          style={{ background: look.nameplate, maskImage: "linear-gradient(90deg, transparent 25%, black)", WebkitMaskImage: "linear-gradient(90deg, transparent 25%, black)" }}
        />
      )}
      <Avatar name={name} src={member.avatar_url} resolvedSrc={avatarSrc} seed={member.user_id} size={32} presence={member.status} frame={look.ringSmall} />
      <span className="block min-w-0 leading-tight">
        <span className="flex items-center gap-1.5">
          <span
            className={`truncate text-sm font-semibold ${offline ? "text-text-muted" : "text-text-body"}`}
            style={{
              color: colour,
              ...(customFont && { font: look.nameStyle.fontSmall, letterSpacing: look.nameStyle.letterSpacing, textTransform: look.nameStyle.textTransform }),
              ...(!offline && look.namePaint),
            }}
          >
            {name}
          </span>
          {badge && <RoleBadge badge={badge.badge} size={20} label={badge.name} />}
        </span>
        {detail && (
          <span className="pb-meta block truncate" title={detail}>
            {detail}
          </span>
        )}
      </span>
    </>
  );
}

const memberRowClass = "relative isolate flex w-full items-center gap-2.5 overflow-hidden rounded-sm border-0 bg-transparent p-1.5 text-left";

function MemberRow({ member, home }: { member: UserProfile; home?: string }) {
  const profileCard = useProfileCard();
  return (
    <li>
      <Button
        variant="plain"
        type="button"
        aria-label={`View ${personName({ username: member.username, host: member.origin_server }, home)}'s profile`}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          profileCard.open(member.user_id, { x: rect.left - 316, y: rect.top });
        }}
        className={`${memberRowClass} cursor-pointer transition-colors duration-(--motion-fast) hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus`}
      >
        <MemberFace member={member} home={home} />
      </Button>
    </li>
  );
}

interface MemberGroupProps {
  label: string;
  /** How many there are in all, also the ones that are folded away or further down and not drawn yet. */
  total: number;
  members: UserProfile[];
  folded: boolean;
  onToggle: () => void;
  home?: string;
}

function MemberGroup({ label, total, members, folded, onToggle, home }: MemberGroupProps) {
  const Chevron = folded ? ChevronRight : ChevronDown;
  return (
    <section aria-label={label}>
      <h3 className="m-0">
        <Button
          variant="plain"
          type="button"
          aria-expanded={!folded}
          title={folded ? "Expand" : "Collapse"}
          onClick={onToggle}
          className="pb-section-label flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1.5 pb-1.5 pt-3 text-left hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Chevron size={11} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 truncate">
            {label} — {total}
          </span>
        </Button>
      </h3>
      {!folded && (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {members.map((member) => (
            <MemberRow key={member.user_id} member={member} home={home} />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Everyone on the instance, drawn twenty at a time as the list is scrolled: each row costs a picture and the person's
 * own styles. Pressing a role folds its group, and nobody in a folded group is loaded. The backend has no per-channel member list.
 */
export function MemberList() {
  const { data: users, isPending, error } = useUsers();
  const { data: me } = useMyProfile();

  const { collapsed, toggle } = useFolded("pb_collapsed_member_groups");
  const { groups, people } = useMemo(() => {
    const open: UserProfile[] = [];
    const placed = groupByRole(users ?? []).map((group) => {
      const folded = collapsed.has(group.id);
      const start = open.length;
      if (!folded) open.push(...group.members);
      return { ...group, folded, start };
    });
    return { groups: placed, people: open };
  }, [users, collapsed]);
  const { count, more, loading, list, end } = useMemberBatches(people);

  return (
    <aside ref={list} aria-label="Members" className="w-60 shrink-0 overflow-y-auto rounded-lg bg-background-secondary px-2.5 py-3 max-lg:fixed max-lg:inset-y-2 max-lg:right-2 max-lg:z-20 max-lg:shadow-modal">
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
          {groups
            // A group shows once the ones above it are drawn.
            .filter((group) => (group.folded ? group.start <= count : group.start < count))
            .map((group) => (
              <MemberGroup
                key={group.id}
                label={group.label}
                total={group.members.length}
                members={group.members.slice(0, count - group.start)}
                folded={group.folded}
                onToggle={() => toggle(group.id)}
                home={me?.origin_server}
              />
            ))}
          {more && (
            <div ref={end} className="flex flex-col px-1.5 pt-1">
              {loading && (
                <span role="status" className="sr-only">
                  Loading more members…
                </span>
              )}
              {Array.from({ length: count === 0 ? 6 : 3 }, (_, i) => (
                <SkeletonRow key={i} index={i} avatar={32} />
              ))}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
