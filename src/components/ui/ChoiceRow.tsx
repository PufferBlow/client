import { Label, RadioGroup, RadioGroupItem } from "@pufferblow/spines";

/** One of a few, side by side: the picked one is outlined. Arrow keys move between them. */
export function ChoiceRow<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: readonly { value: T; label: string }[] }) {
  return (
    <RadioGroup aria-label={label} value={value} onValueChange={(next) => onChange(next as T)} className="flex gap-2">
      {options.map((option) => (
        <Label
          key={option.value}
          className={[
            "flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md border text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
            value === option.value ? "border-text-tertiary bg-active text-text" : "border-border text-text-secondary hover:border-border-secondary",
          ].join(" ")}
        >
          <RadioGroupItem value={option.value} className="sr-only" />
          {option.label}
        </Label>
      ))}
    </RadioGroup>
  );
}
