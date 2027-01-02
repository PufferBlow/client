import { type ReactNode, useState } from "react";
import { ArrowRight, Globe, Hash, Key, LogIn, MessageSquare, Settings2, Smile, Ticket, Users, type LucideIcon } from "lucide-react";
import { Button, cn } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import type { AuditChange, AuditLogEntry, AuditParty } from "../../../features/admin/auditLog";
import { type AuditGroup, changesShown, fieldLabel, isAuditGroup, isHarsh, itemLabel, notesOf, reasonOf, sentenceOf, valueLabel } from "../../../features/admin/auditWords";
import { shownName } from "../../../lib/deletedAccount";

const ICONS: Record<AuditGroup, LucideIcon> = {
  people: Users,
  access: Ticket,
  roles: Key,
  channels: Hash,
  messages: MessageSquare,
  server: Settings2,
  emoji: Smile,
  federation: Globe,
  signins: LogIn,
};

/** More changes than this in one entry and the rest wait behind a button. */
const CHANGES_AT_FIRST = 3;

const GONE = "a deleted account";

function Party({ party, onPerson }: { party: AuditParty; onPerson: (id: string) => void }) {
  const { kind, id } = party;
  const name = kind === "person" && party.name ? shownName(party.name) : party.name;
  if (kind === "person" && id && name) {
    return (
      <Button variant="plain" type="button" title={`Show only ${name}`} onClick={() => onPerson(id)} className="inline h-auto cursor-pointer whitespace-normal border-0 bg-transparent p-0 text-left align-baseline text-base font-semibold text-text [overflow-wrap:anywhere] hover:underline">
        {name}
      </Button>
    );
  }
  if (kind === "person") return <span className="text-text-tertiary">{GONE}</span>;
  // Without an id its name is being kept from this reader.
  if (id === null) return <>{name}</>;
  return <strong className="font-semibold text-text [overflow-wrap:anywhere]">{kind === "channel" ? `#${name}` : (name ?? id)}</strong>;
}

/** The sentence, with the people and things it names in place. */
export function AuditSentence({ entry, onPerson }: { entry: AuditLogEntry; onPerson: (id: string) => void }) {
  const actor = entry.actor ? <Party party={entry.actor} onPerson={onPerson} /> : <strong className="font-semibold text-text">The server</strong>;
  const text = sentenceOf(entry);
  if (text === null) {
    return (
      <>
        {actor} · {entry.title}
      </>
    );
  }
  const parts = text.split(/(\{target\}|\{channel\})/).map((part, i): ReactNode => {
    if (part === "{target}") return <Party key={i} party={entry.target!} onPerson={onPerson} />;
    if (part === "{channel}") return entry.channel === "a private channel" ? entry.channel : <strong key={i} className="font-semibold text-text">#{entry.channel}</strong>;
    return part;
  });
  return (
    <>
      {actor} {parts}
    </>
  );
}

function Items({ change }: { change: AuditChange }) {
  const chips = (items: string[] | undefined, added: boolean) =>
    items?.map((item) => (
      <li key={`${added}${item}`} className={cn("rounded-sm px-2 py-0.5", added ? "bg-success/15 text-success" : "bg-error/15 text-error-text")}>
        <span aria-hidden="true">{added ? "+ " : "− "}</span>
        <span className="sr-only">{added ? "Added " : "Removed "}</span>
        {itemLabel(change.field, item)}
      </li>
    ));
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {chips(change.added, true)}
      {chips(change.removed, false)}
    </ul>
  );
}

function ChangeLine({ change }: { change: AuditChange }) {
  let value: ReactNode;
  if (change.added || change.removed) value = <Items change={change} />;
  else if (!("after" in change)) value = <span className="text-text-tertiary">Changed</span>;
  else {
    value = (
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 [overflow-wrap:anywhere]">
        {"before" in change && (
          <>
            <span className="text-text-tertiary">{valueLabel(change.field, change.before)}</span>
            <ArrowRight size={12} role="img" aria-label="became" className="shrink-0 self-center text-text-muted" />
          </>
        )}
        <span className="text-text">{valueLabel(change.field, change.after)}</span>
      </span>
    );
  }
  return (
    <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[150px_minmax(0,1fr)]">
      <dt className="text-text-tertiary">{fieldLabel(change.field)}</dt>
      <dd className="m-0 min-w-0">{value}</dd>
    </div>
  );
}

export interface AuditRowProps {
  entry: AuditLogEntry;
  /** Narrow the log to someone. */
  onPerson: (id: string) => void;
}

/** One thing somebody did: who and what in a sentence, then why, and what it changed. */
export function AuditRow({ entry, onPerson }: AuditRowProps) {
  const [all, setAll] = useState(false);
  const Icon = ICONS[isAuditGroup(entry.group) ? entry.group : "server"];
  const when = new Date(entry.created_at);
  const changes = changesShown(entry);
  const shown = all ? changes : changes.slice(0, CHANGES_AT_FIRST);
  const notes = notesOf(entry);
  const reason = reasonOf(entry);

  return (
    <li className="flex gap-4 rounded-md px-4 py-3.5">
      <span className="relative h-10 shrink-0">
        <Avatar name={entry.actor?.name ?? "server"} src={entry.actor?.avatar_url} seed={entry.actor?.id ?? "server"} size={40} />
        <span aria-hidden="true" className={cn("absolute -bottom-1.5 -right-2 grid size-5 place-items-center rounded-full shadow-[0_0_0_3px_var(--color-background-secondary)]", isHarsh(entry.action) ? "bg-error text-white" : "bg-surface-tertiary text-text-body")}>
          <Icon size={11} />
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <div className="flex items-baseline justify-between gap-4">
          <p className="m-0 min-w-0 text-base text-text-body">
            <AuditSentence entry={entry} onPerson={onPerson} />
          </p>
          <time dateTime={entry.created_at} title={when.toLocaleString([], { dateStyle: "full", timeStyle: "medium" })} className="pb-timestamp shrink-0">
            {when.toLocaleTimeString([], { timeStyle: "short" })}
          </time>
        </div>
        {reason && <p className="m-0 whitespace-pre-wrap text-sm text-text-secondary [overflow-wrap:anywhere]">“{reason}”</p>}
        {notes.length > 0 && <p className="m-0 text-sm text-text-tertiary [overflow-wrap:anywhere]">{notes.join(" · ")}</p>}
        {shown.length > 0 && (
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {shown.map((change) => (
              <ChangeLine key={change.field} change={change} />
            ))}
          </dl>
        )}
        {changes.length > CHANGES_AT_FIRST && (
          <Button variant="link" type="button" aria-expanded={all} onClick={() => setAll(!all)} className="h-auto self-start p-0 text-sm">
            {all ? "Show fewer" : `Show ${changes.length - CHANGES_AT_FIRST} more`}
          </Button>
        )}
      </div>
    </li>
  );
}
