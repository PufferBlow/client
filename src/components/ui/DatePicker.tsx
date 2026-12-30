import { useState } from "react";
import { CalendarDays, X } from "lucide-react";
import { Button, Calendar, cn, Popover, PopoverContent, PopoverTrigger } from "@pufferblow/spines";

export interface DatePickerProps {
  /** Names the control for screen readers. */
  label: string;
  /** `YYYY-MM-DD`, or "" for no day. */
  value: string;
  onChange: (value: string) => void;
  /** Earliest and latest day that can be chosen, as `YYYY-MM-DD`. */
  min?: string;
  max?: string;
  /** The `YYYY-MM-DD` whose month opens when no day is chosen yet; today when left out. */
  initialMonth?: string;
  placeholder?: string;
  className?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A day at local midnight. */
const fromKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
};

const fieldDate = (key: string) => fromKey(key).toLocaleDateString([], { dateStyle: "medium" });

const footerButton = "pb-label-button cursor-pointer px-1 py-1 text-[11.5px]";

/**
 * A day chooser in the app's look: a field showing the day, opening a month to pick from. Days outside
 * `min`/`max` are dimmed and cannot be chosen; Clear empties the field and Today jumps to today.
 */
export function DatePicker({ label, value, onChange, min, max, initialMonth, placeholder = "Any day", className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const opening = () => (value ? fromKey(value) : initialMonth ? fromKey(initialMonth) : new Date());
  const [month, setMonth] = useState(opening);
  const today = toKey(new Date());

  const disabled = (key: string) => Boolean((min && key < min) || (max && key > max));
  const choose = (key: string) => {
    onChange(key);
    setOpen(false);
  };

  return (
    <span className={cn("relative inline-flex", className)}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setMonth(opening());
          setOpen(next);
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="plain"
            aria-label={label}
            className={cn(
              "inline-flex h-9 min-w-36 cursor-pointer items-center gap-2 rounded-md border-0 bg-surface-secondary pl-3 text-left text-[13px] outline-none hover:bg-hover focus-visible:shadow-[0_0_0_2px_var(--color-background-secondary),0_0_0_4px_var(--color-text)]",
              value ? "pr-9 text-text" : "pr-3 text-text-muted",
            )}
          >
            <CalendarDays size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />
            <span className="truncate">{value ? fieldDate(value) : placeholder}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent aria-label={`Choose ${label.toLowerCase()}`} className="w-[280px] p-3">
          <Calendar
            mode="single"
            autoFocus
            month={month}
            onMonthChange={setMonth}
            selected={value ? fromKey(value) : undefined}
            onSelect={(_, day) => choose(toKey(day))}
            disabled={(day) => disabled(toKey(day))}
            labels={{
              labelDayButton: (day) => day.toLocaleDateString([], { dateStyle: "long" }),
              labelPrevious: () => "Previous month",
              labelNext: () => "Next month",
              labelGrid: (date) => date.toLocaleDateString([], { month: "long", year: "numeric" }),
            }}
          />
          <div className="mt-2 flex items-center justify-between border-t border-border-secondary pt-2">
            <Button type="button" variant="plain" onClick={() => choose("")} className={cn(footerButton, "border-0 bg-transparent text-text-tertiary hover:text-text")}>
              Clear
            </Button>
            <Button type="button" variant="link" disabled={disabled(today)} onClick={() => choose(today)} className={footerButton}>
              Today
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {value && (
        <Button
          type="button"
          variant="plain"
          aria-label={`Clear ${label}`}
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-text-tertiary hover:bg-active hover:text-text"
        >
          <X size={12} aria-hidden="true" />
        </Button>
      )}
    </span>
  );
}
