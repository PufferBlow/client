import { Link } from "react-router";
import { Button } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { useProfileCard } from "../../../components/profile/profileCardContext";
import { fromNow } from "../../../features/members/lastSeen";
import type { NewMember } from "../../../features/overview/types";

/** Whoever joined last, and who of them could do with a hello. */
export function PeopleCard({ people, mayOpen }: { people: readonly NewMember[]; mayOpen: boolean }) {
  const profileCard = useProfileCard();
  return (
    <section aria-label="Newest members" className="flex flex-col gap-4 rounded-lg bg-background-secondary p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="pb-title m-0">Newest members</h2>
        {mayOpen && (
          <Link to="/control-panel/members" className="shrink-0 text-sm text-text-tertiary no-underline hover:text-text">
            All members
          </Link>
        )}
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {people.map((person) => (
          <li key={person.user_id} className="flex items-center gap-3">
            <Avatar name={person.username} src={person.avatar_url} seed={person.user_id} size={36} ringColor="var(--color-background-secondary)" />
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
              <Button
                variant="plain"
                type="button"
                aria-label={`View ${person.username}'s profile`}
                className="block h-auto max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-sm font-semibold text-text hover:underline"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  profileCard.open(person.user_id, { x: rect.left, y: rect.bottom + 8 });
                }}
              >
                {person.username}
              </Button>
              <span className="text-xs text-text-tertiary">{person.took_part ? "Has taken part" : "Hasn't said anything yet"}</span>
            </span>
            <time dateTime={person.joined_at} title={new Date(person.joined_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} className="shrink-0 text-xs text-text-tertiary">
              {fromNow(person.joined_at)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}
