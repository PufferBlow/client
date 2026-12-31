import { useState } from "react";
import { Timer, TimerOff } from "lucide-react";
import { Button, Label, Popover, PopoverContent, PopoverTrigger, RadioGroup, RadioGroupItem } from "@pufferblow/spines";
import { KEEP_CHOICES, keepForLabel, useSetKeepFor, type KeepFor } from "../../features/dms/disappearing";
import { classifyAuthError } from "../../utils/authErrors";

const value = (seconds: KeepFor) => String(seconds ?? "forever");

/** How long messages in this conversation stay, always in sight in the header, and the way to change it. */
export function DisappearingMessages({ conversationId, keepFor, name, remote }: { conversationId: string; keepFor: KeepFor; name: string; remote: boolean }) {
  const [open, setOpen] = useState(false);
  const set = useSetKeepFor(conversationId);
  const choices = KEEP_CHOICES.some((c) => c.seconds === keepFor) ? KEEP_CHOICES : [{ seconds: keepFor, label: keepForLabel(keepFor) }, ...KEEP_CHOICES];
  const label = keepForLabel(keepFor);
  const Icon = keepFor === null ? TimerOff : Timer;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="plain"
          type="button"
          aria-label={keepFor === null ? "Messages are kept forever" : `Messages disappear after ${label}`}
          title={keepFor === null ? "Messages are kept" : `Messages disappear after ${label}`}
          className={`flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus ${open ? "bg-surface-secondary text-text" : "text-text-tertiary"}`}
        >
          <Icon size={17} aria-hidden="true" />
          {keepFor !== null && <span className="max-md:hidden">{label}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Disappearing messages" align="end" sideOffset={8} className="z-30 w-[300px] p-4">
        <h2 className="m-0 text-base font-semibold text-text">Keep messages for</h2>
        <p className="m-0 mt-1 text-sm text-text-tertiary">
          The server deletes each message once its time is up. A change counts for both of you, from the next message on.
          {remote && ` ${name} is on another server, which keeps its own copy.`}
        </p>
        <RadioGroup
          aria-label="Keep messages for"
          value={value(set.isPending ? set.variables : keepFor)}
          onValueChange={(next) => set.mutate(next === "forever" ? null : Number(next))}
          className="-mx-2 mt-3 flex flex-col"
        >
          {choices.map((choice) => (
            <Label key={value(choice.seconds)} className="flex h-9 cursor-pointer items-center gap-3 rounded-md px-2 text-sm font-normal text-text-body hover:bg-text/[0.06]">
              <RadioGroupItem value={value(choice.seconds)} />
              {choice.label}
            </Label>
          ))}
        </RadioGroup>
        {set.error && (
          <p role="alert" className="pb-error m-0 mt-2">
            {classifyAuthError(set.error, "Couldn't change it.").message}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
