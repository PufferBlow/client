import { Plus, X } from "lucide-react";
import { Button, Input, LIMITS, type ProfileLink } from "@pufferblow/spines";
import { completeUrl } from "../../features/users/profileLinks";

const field = "h-10 w-full min-w-0 rounded-md border-0 bg-surface-tertiary px-3 text-sm text-text outline-none placeholder:text-text-muted focus:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-text)] aria-invalid:shadow-[inset_0_0_0_1.5px_var(--color-error)]";

/** Up to four labelled links. An address that will not do is marked as it is typed. */
export function LinksEditor({ rows, onChange }: { rows: readonly ProfileLink[]; onChange: (rows: ProfileLink[]) => void }) {
  const set = (at: number, change: Partial<ProfileLink>) => onChange(rows.map((row, i) => (i === at ? { ...row, ...change } : row)));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => {
        const bad = (row.url.trim() !== "" && completeUrl(row.url) === null) || (row.url.trim() === "" && row.label.trim() !== "");
        return (
          <div key={i} className="flex flex-col gap-1">
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_40px] gap-2">
              <Input variant="plain" aria-label={`Link ${i + 1} name`} className={field} value={row.label} maxLength={LIMITS.link_label} placeholder="Name" onChange={(e) => set(i, { label: e.target.value })} />
              <Input
                variant="plain"
                aria-label={`Link ${i + 1} address`}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? `link-${i}-problem` : undefined}
                className={field}
                value={row.url}
                maxLength={LIMITS.link_url}
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="example.org"
                onChange={(e) => set(i, { url: e.target.value })}
              />
              <Button variant="plain" type="button" aria-label={`Remove link ${i + 1}`} onClick={() => onChange(rows.filter((_, at) => at !== i))} className="grid size-10 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-text-tertiary hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:outline-focus">
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            {bad && (
              <p id={`link-${i}-problem`} className="pb-error m-0">
                Enter a web address, like example.org.
              </p>
            )}
          </div>
        );
      })}
      {rows.length < LIMITS.links && (
        <Button size="sm" variant="secondary" className="self-start" onClick={() => onChange([...rows, { label: "", url: "" }])}>
          <Plus size={14} aria-hidden="true" />
          Add a link
        </Button>
      )}
    </div>
  );
}
