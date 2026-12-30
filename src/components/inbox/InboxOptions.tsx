import { Switch } from "@pufferblow/spines";
import { useId } from "react";
import { setInboxOption, useInboxOptions, type InboxOptions as Options } from "../../features/notifications/inboxOptions";
import { SectionLabel } from "./parts";

const GROUPS: { title: string; options: { name: keyof Options; label: string; hint?: string }[] }[] = [
  {
    title: "Count in the red badge",
    options: [
      { name: "countMentions", label: "Mentions and replies" },
      { name: "countDms", label: "Direct messages" },
      { name: "countRequests", label: "Friend requests" },
    ],
  },
  {
    title: "Show in the inbox",
    options: [
      { name: "previews", label: "Message previews", hint: "Turn off to keep what people wrote off your screen." },
      { name: "earlier", label: "Earlier mentions and replies", hint: "The ones you have already read." },
      { name: "mutedChannels", label: "Muted channels", hint: "Listed last, when they have new messages." },
    ],
  },
];

function OptionRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium text-text">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="pb-meta m-0">
            {hint}
          </p>
        )}
      </div>
      <Switch id={id} aria-describedby={hint ? `${id}-hint` : undefined} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** What counts and what shows, for this person on this device. */
export function InboxOptions() {
  const options = useInboxOptions();
  return (
    <div className="px-1.5 pb-3">
      {GROUPS.map(({ title, options: rows }) => (
        <section key={title} aria-label={title}>
          <SectionLabel>{title}</SectionLabel>
          {rows.map(({ name, label, hint }) => (
            <OptionRow key={name} label={label} hint={hint} checked={options[name]} onChange={(on) => setInboxOption(name, on)} />
          ))}
        </section>
      ))}
    </div>
  );
}
