import { useId, useState } from "react";
import { Search } from "lucide-react";
import { Input, Label, Switch } from "@pufferblow/spines";
import type { Permission, PermissionGroup } from "../../../features/admin/permissions";

function PermissionRow({ item, note, on, locked, onChange }: { item: Permission; note: string; on: boolean; locked: boolean; onChange: () => void }) {
  const id = useId();
  return (
    <Label htmlFor={id} className={`flex items-center gap-6 rounded-md p-4 ${locked ? "cursor-default" : "cursor-pointer hover:bg-surface-secondary"}`}>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-base font-semibold text-text">{item.name}</span>
        {note && (
          <span id={`${id}-note`} className="text-sm font-normal text-text-tertiary">
            {note}
          </span>
        )}
      </span>
      <Switch id={id} aria-label={item.name} aria-describedby={note ? `${id}-note` : undefined} checked={on} disabled={locked} onCheckedChange={onChange} />
    </Label>
  );
}

export interface RolePermissionsProps {
  groups: readonly PermissionGroup[];
  picked: readonly string[];
  onChange: (picked: string[]) => void;
  /** What every member can do whatever their roles, so a role cannot take it away. */
  base: readonly string[];
  grantable: readonly string[];
  readOnly: boolean;
}

export function RolePermissions({ groups, picked, onChange, base, grantable, readOnly }: RolePermissionsProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((item) => !q || `${item.name} ${item.note}`.toLowerCase().includes(q)) })).filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-7">
      <div className="relative max-w-[420px]">
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 z-1 -translate-y-1/2 text-text-tertiary" />
        <Input aria-label="Find a permission" placeholder="Find a permission" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-11" />
      </div>
      {shown.map((group) => (
        <section key={group.name} aria-label={group.name} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="pb-title m-0">{group.name}</h2>
            <p className="m-0 text-sm text-text-tertiary">{group.note}</p>
          </div>
          <div className="rounded-lg bg-background-secondary px-2 py-1.5">
            {group.items.map((item) => {
              const free = base.includes(item.id);
              const beyond = !readOnly && !free && !grantable.includes(item.id);
              return (
                <PermissionRow
                  key={item.id}
                  item={item}
                  note={free ? "Everyone can already do this." : beyond ? "You can't do this yourself, so you can't give it to others." : item.note}
                  on={free || picked.includes(item.id)}
                  locked={readOnly || free || beyond}
                  onChange={() => onChange(picked.includes(item.id) ? picked.filter((id) => id !== item.id) : [...picked, item.id])}
                />
              );
            })}
          </div>
        </section>
      ))}
      {shown.length === 0 && <p className="m-0 text-sm text-text-tertiary">No permission matches &ldquo;{query}&rdquo;.</p>}
    </div>
  );
}
