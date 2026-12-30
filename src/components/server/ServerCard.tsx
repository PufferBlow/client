import { CalendarDays, Users } from "lucide-react";
import { SpaceIcon } from "@pufferblow/spines";
import type { ServerInfo } from "../../features/server/types";
import { bannerBackground, memberLine, NAME_STYLES, type ServerLook } from "../../lib/serverLook";

/** "December 2026", or nothing for a date that cannot be read. */
const monthOf = (iso: string | null | undefined): string | null => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : null;
};

/** A server introduced: its banner, icon and name, what it is about and who is there. The same card wherever a server is shown. */
export function ServerCard({ id, name, address, look, avatar, banner, info, description, welcome, label, className }: {
  /** What its default colours come from. */
  id: string;
  name: string;
  address: string;
  look: ServerLook;
  avatar?: string | null;
  banner?: string | null;
  info: Pick<ServerInfo, "members_count" | "online_members" | "creation_date">;
  description?: string | null;
  welcome?: string | null;
  label: string;
  className?: string;
}) {
  const members = memberLine(info);
  const since = monthOf(info.creation_date);
  return (
    <article aria-label={label} className={`w-full overflow-hidden bg-surface-secondary ${className ?? "rounded-xl"}`}>
      <div className="h-[104px]" style={{ background: bannerBackground(look, banner, "80% 70%") }} />
      <div className="flex flex-col gap-3 px-4 pb-4">
        <div className="-mt-9 w-fit rounded-[24px] bg-surface-secondary p-1">
          <SpaceIcon id={id} name={name} src={avatar} look={look.icon} size={72} radius={20} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="m-0 text-xl leading-[1.15] text-text [overflow-wrap:anywhere]" style={NAME_STYLES[look.nameFont]}>
            {name}
          </h3>
          <span className="truncate text-sm text-text-tertiary">{address}</span>
        </div>
        {description && <p className="m-0 whitespace-pre-wrap text-sm leading-normal text-text-body [overflow-wrap:anywhere]">{description}</p>}
        {(members || since) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-tertiary">
            {members && (
              <span className="flex items-center gap-1.5">
                <Users size={13} aria-hidden="true" />
                {members}
              </span>
            )}
            {since && (
              <span className="flex items-center gap-1.5">
                <CalendarDays size={13} aria-hidden="true" />
                Since {since}
              </span>
            )}
          </div>
        )}
        {welcome && (
          <div className="rounded-lg bg-black/30 p-3">
            <span className="pb-section-label mb-1.5 block">Welcome message</span>
            <p className="m-0 whitespace-pre-wrap text-sm leading-normal text-text-body [overflow-wrap:anywhere]">{welcome}</p>
          </div>
        )}
      </div>
    </article>
  );
}
