import type { ReactNode } from "react";
import { MessageCircle } from "lucide-react";
import { Button, lookOf } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { PersonName } from "../../../components/people/PersonName";
import type { PresenceStatus, UserProfile } from "../../../features/users/types";
import { elsewhere, personName } from "../../../lib/personName";

export interface ListedPerson {
  userId: string;
  username: string;
  host: string;
  avatarUrl: string | null;
  status?: PresenceStatus;
}

interface PersonRowProps {
  person: ListedPerson;
  /** Their profile, when this server lists it: how they chose to look. */
  profile: UserProfile | undefined;
  home: string | undefined;
  subtitle?: ReactNode;
  /** In a voice room right now. */
  live?: boolean;
  /** Makes the row itself a button that opens a conversation. */
  onMessage?: () => void;
  onMenu?: (point: { x: number; y: number }) => void;
  busy?: boolean;
  children?: ReactNode;
}

/** The round icon buttons at the end of a row. */
export const circleButton =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-surface-secondary text-text-tertiary transition-colors duration-(--motion-fast) hover:bg-surface-tertiary hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 group-hover/person:bg-surface-tertiary";

/** Someone in a list, in the look they chose: their avatar's frame, their name's colour and font, their nameplate behind it. */
export function PersonRow({ person, profile, home, subtitle, live = false, onMessage, onMenu, busy, children }: PersonRowProps) {
  const name = personName(person, home);
  const host = elsewhere(person.host, home);
  const look = profile && lookOf(profile);
  const away = person.status === "offline" && !live;
  const face = (
    <>
      <Avatar name={name} src={person.avatarUrl} seed={person.userId} size={42} presence={person.status} activity={live} frame={look?.ringSmall} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex items-baseline gap-1.5">
          <PersonName name={name} person={profile} dim={away} className={`text-base font-semibold ${away ? "text-text-tertiary" : "text-text"}`} />
          {host && <span className="truncate text-xs text-text-muted">{host}</span>}
        </span>
        {subtitle && <span className={`mt-1 block truncate text-xs ${live ? "text-in-game" : "text-text-tertiary"}`}>{subtitle}</span>}
      </span>
    </>
  );
  const box = "flex min-w-0 flex-1 items-center gap-3.5 py-2.5 pl-3 text-left";

  return (
    <li
      className="group/person relative isolate flex items-center gap-2 overflow-hidden rounded-lg pr-3 transition-colors duration-(--motion-fast) hover:bg-surface-secondary"
      onContextMenu={
        onMenu &&
        ((e) => {
          e.preventDefault();
          onMenu({ x: e.clientX, y: e.clientY });
        })
      }
    >
      {look?.nameplate && !away && (
        // Faded towards the text, which starts on the left.
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 opacity-30"
          style={{ background: look.nameplate, maskImage: "linear-gradient(90deg, transparent 35%, black)", WebkitMaskImage: "linear-gradient(90deg, transparent 35%, black)" }}
        />
      )}
      {onMessage ? (
        <Button
          variant="plain"
          type="button"
          aria-label={`Message ${name}`}
          disabled={busy}
          onClick={onMessage}
          className={`${box} cursor-pointer rounded-lg border-0 bg-transparent font-normal focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus`}
        >
          {face}
          <span aria-hidden="true" className={circleButton} title="Message">
            <MessageCircle size={17} />
          </span>
        </Button>
      ) : (
        <div className={box}>{face}</div>
      )}
      {children}
    </li>
  );
}

export function PeopleSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="pb-section-label m-0 px-3 pb-2">{title}</h2>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{children}</ul>
    </section>
  );
}
