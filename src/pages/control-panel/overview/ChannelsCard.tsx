import { Link } from "react-router";
import { ChannelIcon } from "../../../components/channels/ChannelIcon";
import type { Overview } from "../../../features/overview/types";
import { count } from "../../../features/overview/words";

/** Where people are, and where nobody is. */
export function ChannelsCard({ overview, mayOpen }: { overview: Overview; mayOpen: boolean }) {
  const { busiest, quiet, days } = overview;
  const most = Math.max(1, ...busiest.map((c) => c.people));
  const unnamed = quiet.count - quiet.channels.length;
  const names = [...quiet.channels.map((c) => c.channel_name), ...(unnamed > 0 ? [`${unnamed.toLocaleString()} more`] : [])];
  return (
    <section aria-label="Busiest channels" className="flex flex-col gap-4 rounded-lg bg-background-secondary p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="pb-title m-0">Busiest channels</h2>
        {mayOpen && (
          <Link to="/control-panel/channels" className="shrink-0 text-sm text-text-tertiary no-underline hover:text-text">
            All channels
          </Link>
        )}
      </div>
      {busiest.length === 0 ? (
        <p className="m-0 text-sm text-text-tertiary">Nobody used a channel in the last {days} days.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
          {busiest.map((c) => (
            <li key={c.channel_id} className="flex flex-col gap-1.5 text-sm">
              <span className="flex items-baseline justify-between gap-4">
                <span className="flex min-w-0 items-center gap-2 font-semibold text-text">
                  <ChannelIcon type={c.channel_type} isPrivate={c.is_private} size={15} className="shrink-0 text-text-tertiary" />
                  <span className="truncate">{c.channel_name}</span>
                </span>
                <span className="shrink-0 text-text-tertiary">
                  {count(c.people, "person", "people")}
                  {c.channel_type !== "voice" && `, ${count(c.messages, "message", "messages")}`}
                </span>
              </span>
              <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-surface-tertiary">
                <span className="block h-full rounded-pill bg-text-tertiary" style={{ width: `${(c.people / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {quiet.count > 0 && (
        <p className="m-0 border-t border-border-secondary pt-4 text-sm leading-normal text-text-tertiary">
          <span className="font-semibold text-text-body">Not used in {days} days: </span>
          {new Intl.ListFormat("en").format(names)}
        </p>
      )}
    </section>
  );
}
