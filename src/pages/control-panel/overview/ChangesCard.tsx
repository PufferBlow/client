import { Link, useNavigate } from "react-router";
import { LoadingState } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { useAuditLog, type AuditFilters } from "../../../features/admin/auditLog";
import { fromNow } from "../../../features/members/lastSeen";
import { AuditSentence } from "../audit/AuditRow";

const EVERYTHING: AuditFilters = {};
const SHOWN = 5;

/** The last things somebody changed, so that an owner with helpers sees what they did. */
export function ChangesCard() {
  const navigate = useNavigate();
  const { data, isPending } = useAuditLog(EVERYTHING, null);
  return (
    <section aria-label="Latest changes" className="flex flex-col gap-4 rounded-lg bg-background-secondary p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="pb-title m-0">Latest changes</h2>
        <Link to="/control-panel/audit" className="shrink-0 text-sm text-text-tertiary no-underline hover:text-text">
          Audit log
        </Link>
      </div>
      {isPending ? (
        <LoadingState message="Loading the latest changes…" shape="list" />
      ) : !data ? (
        <p className="m-0 text-sm text-text-tertiary">Couldn't load them. The audit log has them all.</p>
      ) : data.entries.length === 0 ? (
        <p className="m-0 text-sm text-text-tertiary">Nothing has been changed yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
          {data.entries.slice(0, SHOWN).map((entry) => (
            <li key={entry.id} className="flex items-start gap-3">
              <Avatar name={entry.actor?.name ?? "server"} src={entry.actor?.avatar_url} seed={entry.actor?.id ?? "server"} size={24} />
              <p className="m-0 min-w-0 flex-1 text-sm leading-normal text-text-body [&_button]:text-sm">
                <AuditSentence entry={entry} onPerson={(id) => void navigate(`/control-panel/audit?person=${encodeURIComponent(id)}`)} />
              </p>
              <time dateTime={entry.created_at} className="shrink-0 pt-0.5 text-xs text-text-tertiary">
                {fromNow(entry.created_at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
