import { cn, SelectContent, SelectItem, SelectRoot, SelectTrigger } from "@pufferblow/spines";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  /** Names the control for screen readers. */
  label: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  className?: string;
}

// Radix keeps "" for "nothing chosen", and "any" is a choice here.
const EMPTY = "__empty__";
const toRadix = (value: string) => (value === "" ? EMPTY : value);

/** A dropdown in the app's own look: a raised field with a chevron, opening a list where the current choice carries a check. */
export function Select({ label, value, options, onChange, className }: SelectProps) {
  const selected = options.find((o) => o.value === value);
  return (
    <SelectRoot value={toRadix(value)} onValueChange={(next) => onChange(next === EMPTY ? "" : next)}>
      <SelectTrigger aria-label={label} className={cn(className)}>
        {selected?.label ?? ""}
      </SelectTrigger>
      <SelectContent aria-label={label}>
        {options.map((option) => (
          <SelectItem key={option.value} value={toRadix(option.value)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}
