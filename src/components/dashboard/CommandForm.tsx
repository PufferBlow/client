import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ChevronDown, X } from "lucide-react";
import { Button, cn, Command, CommandEmpty, CommandInput, CommandItem, CommandList, Input, Popover, PopoverContent, PopoverTrigger } from "@pufferblow/spines";
import { readOptions, type CommandOption, type OptionValue, type SlashCommand } from "../../features/bots/slash";
import { matchMentionables, type Mentionable } from "../../lib/mentions";
import { classifyAuthError } from "../../utils/authErrors";
import { FeedbackLine } from "../settings/SettingsParts";
import { Select } from "../ui/Select";
import { Avatar } from "./Avatar";

interface CommandFormProps {
  command: SlashCommand;
  people: Mentionable[];
  channels: { id: string; name: string }[];
  onRun: (values: Record<string, OptionValue>) => Promise<void>;
  onClose: () => void;
}

/** Stands in for the message field once a slash command is picked: its options as fields, Enter to run it, Escape to go back. */
export function CommandForm({ command, people, channels, onRun, onClose }: CommandFormProps) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // Straight to the first thing to fill in, or to Run when there is nothing.
  useEffect(() => form.current?.querySelector<HTMLElement>("[data-option] input, [data-option] button, button[type=submit]")?.focus(), []);

  const change = (name: string, value: string) => {
    setTyped((all) => ({ ...all, [name]: value }));
    setProblems(({ [name]: _solved, ...rest }) => rest);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (running) return;
    const { values, problems: found } = readOptions(command.options, typed);
    setProblems(found);
    setError(null);
    const first = command.options.find((o) => found[o.name]);
    if (first) {
      form.current?.querySelector<HTMLElement>(`[data-option="${first.name}"] :is(input, button)`)?.focus();
      return;
    }
    setRunning(true);
    try {
      await onRun(values);
    } catch (err) {
      setError(classifyAuthError(err, `/${command.name} couldn't be used. Try again.`).message);
      setRunning(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // An open list closes first; it handles the key itself.
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    onClose();
  };

  return (
    <form ref={form} onSubmit={(e) => void submit(e)} onKeyDown={onKeyDown} aria-label={`/${command.name}`} noValidate className="flex flex-col gap-3 rounded-lg bg-surface-secondary p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 pl-1">
          <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold text-text">/{command.name}</span>
            <span className="text-text-tertiary">{command.botName}</span>
          </p>
          {command.description && <p className="m-0 mt-0.5 text-sm text-text-tertiary">{command.description}</p>}
        </div>
        <Button variant="plain" type="button" aria-label="Cancel command" title="Cancel (Esc)" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-md text-text-tertiary transition-colors hover:bg-surface-tertiary hover:text-text">
          <X size={16} />
        </Button>
      </div>
      <div className="flex max-h-[40vh] flex-wrap items-start gap-3 overflow-y-auto p-1">
        {command.options.map((option) => (
          <OptionField key={option.name} option={option} value={typed[option.name] ?? ""} problem={problems[option.name]} people={people} channels={channels} onChange={(value) => change(option.name, value)} />
        ))}
        <Button type="submit" loading={running} className={cn("h-10", command.options.length > 0 && "mt-6")}>
          Run
        </Button>
      </div>
      {error && <FeedbackLine feedback={{ kind: "error", message: error }} />}
    </form>
  );
}

function OptionField({ option, value, problem, people, channels, onChange }: { option: CommandOption; value: string; problem?: string; people: Mentionable[]; channels: CommandFormProps["channels"]; onChange: (value: string) => void }) {
  const id = useId();
  const { name, type, description, required } = option;
  const hint = problem ?? description;
  let field;
  if (type === "boolean")
    field = (
      <Select
        label={name}
        value={value}
        onChange={onChange}
        className="h-10 bg-surface text-sm"
        options={[
          { value: "", label: required ? "Choose" : "Not set" },
          { value: "true", label: "Yes" },
          { value: "false", label: "No" },
        ]}
      />
    );
  else if (type === "user") field = <PickOne label={name} what="someone" prefix="@" items={people.filter((p) => !p.everyone)} optional={!required} value={value} onChange={onChange} />;
  else if (type === "channel") field = <PickOne label={name} what="a channel" prefix="#" items={channels} optional={!required} value={value} onChange={onChange} />;
  else
    field = (
      <Input
        id={id}
        value={value}
        inputMode={type === "integer" ? "numeric" : type === "number" ? "decimal" : undefined}
        autoComplete="off"
        aria-invalid={problem !== undefined || undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 bg-surface"
      />
    );
  return (
    <div data-option={name} className={cn("flex min-w-40 flex-col gap-1", type === "string" ? "max-w-xl flex-[2_1_16rem]" : "max-w-60 flex-[1_1_10rem]")}>
      <label htmlFor={id} className="text-sm text-text-tertiary">
        {name}
        {!required && <span className="text-text-muted"> (optional)</span>}
      </label>
      {field}
      {hint && (
        <p id={`${id}-hint`} role={problem ? "alert" : undefined} className={cn("m-0 text-xs", problem ? "text-error" : "text-text-muted")}>
          {hint}
        </p>
      )}
    </div>
  );
}

type Choice = { id: string; name: string; avatarUrl?: string | null };

/** Finds one person or channel by name. */
function PickOne({ label, what, prefix, items, optional, value, onChange }: { label: string; what: string; prefix: "@" | "#"; items: Choice[]; optional: boolean; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const chosen = items.find((item) => item.id === value);
  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };
  const row = (item: Choice) => (
    <>
      {prefix === "@" && <Avatar name={item.name} src={item.avatarUrl ?? null} seed={item.id} size={20} />}
      <span className="min-w-0 truncate">{prefix === "#" ? `#${item.name}` : item.name}</span>
    </>
  );
  const matches: Choice[] = matchMentionables(items.map((item) => ({ avatarUrl: null, ...item })), text.trim(), 20);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setText("");
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="plain" aria-label={chosen ? `${label}: ${chosen.name}` : label} className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-surface px-3 text-left text-sm font-normal text-text hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus">
          {chosen ? row(chosen) : <span className="text-text-muted">Choose {what}</span>}
          <ChevronDown size={14} aria-hidden="true" className="ml-auto shrink-0 text-text-tertiary" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={`Choose ${what}`} className="w-64">
        <Command shouldFilter={false} label={label}>
          <CommandInput placeholder={`Find ${what}`} value={text} onValueChange={setText} />
          <CommandList className="max-h-60">
            {optional && value && text === "" && (
              <CommandItem value="none" onSelect={() => pick("")}>
                Leave empty
              </CommandItem>
            )}
            {matches.map((item) => (
              <CommandItem key={item.id} value={item.id} onSelect={() => pick(item.id)}>
                {row(item)}
              </CommandItem>
            ))}
            <CommandEmpty>Nothing by that name.</CommandEmpty>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
