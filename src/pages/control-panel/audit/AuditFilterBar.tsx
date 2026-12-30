import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, cn, Command, CommandEmpty, CommandInput, CommandItem, CommandList, Popover, PopoverContent, PopoverTrigger } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { DatePicker } from "../../../components/ui/DatePicker";
import { Select } from "../../../components/ui/Select";
import { useAuditPeople, type AuditFilters, type AuditPerson } from "../../../features/admin/auditLog";
import { AUDIT_GROUPS, isAuditGroup } from "../../../features/admin/auditWords";
import { useDebounced } from "../../../features/instance/preview";
import { shownName } from "../../../lib/deletedAccount";

/** Finds one person by name. The server searches, so it works the same with ten members or ten thousand. */
function PersonPicker({ value, person, onChange }: { value: string | undefined; person: AuditPerson | null; onChange: (id: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const search = useDebounced(text.trim(), 250);
  const { data: people, isPending, error } = useAuditPeople(search, open);

  const pick = (id: string | undefined) => {
    onChange(id);
    setOpen(false);
  };

  let nobody = "Nobody by that name.";
  if (isPending) nobody = "Looking…";
  else if (error) nobody = "Couldn't look people up.";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setText("");
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="plain"
          aria-label="Person"
          className={cn("inline-flex h-9 w-48 cursor-pointer items-center gap-2 rounded-md border-0 bg-surface-secondary px-3 text-left text-sm font-normal hover:bg-hover", value ? "text-text" : "text-text-body")}
        >
          {value && <Avatar name={person?.username ?? value} src={person?.avatar_url} seed={value} size={20} />}
          <span className="min-w-0 flex-1 truncate">{value ? (person ? shownName(person.username) : "One person") : "Everyone"}</span>
          <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Choose a person" className="w-64">
        <Command shouldFilter={false} label="People">
          <CommandInput placeholder="Find someone" value={text} onValueChange={setText} />
          <CommandList className="max-h-72">
            {value && text === "" && (
              <CommandItem value="everyone" onSelect={() => pick(undefined)}>
                Everyone
              </CommandItem>
            )}
            {people?.map((p) => (
              <CommandItem key={p.user_id} value={p.user_id} onSelect={() => pick(p.user_id)}>
                <Avatar name={p.username} src={p.avatar_url} seed={p.user_id} size={24} />
                <span className="truncate">{shownName(p.username)}</span>
              </CommandItem>
            ))}
            <CommandEmpty>{nobody}</CommandEmpty>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const KINDS = [{ value: "", label: "All changes" }, ...AUDIT_GROUPS.map((g) => ({ value: g.id, label: g.label }))];

export interface AuditFilterBarProps {
  filters: AuditFilters;
  person: AuditPerson | null;
  onChange: (change: Partial<AuditFilters>) => void;
  onClear: () => void;
}

export function AuditFilterBar({ filters, person, onChange, onClear }: AuditFilterBarProps) {
  const { group, from = "", to = "" } = filters;
  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      <PersonPicker value={filters.person} person={person} onChange={(id) => onChange({ person: id })} />
      <Select label="Kind of change" className="w-44" value={group ?? ""} options={KINDS} onChange={(next) => onChange({ group: isAuditGroup(next) ? next : undefined })} />
      <span className="flex items-center gap-2 text-sm text-text-tertiary">
        <DatePicker label="From" placeholder="From any day" value={from} max={to || undefined} onChange={(day) => onChange({ from: day || undefined })} />
        to
        <DatePicker label="To" placeholder="Today" value={to} min={from || undefined} onChange={(day) => onChange({ to: day || undefined })} />
      </span>
      {(filters.person || group || from || to) && (
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  );
}
