import { useId, type ReactNode } from "react";
import { AlertCircle, Check } from "lucide-react";
import { Card, CardContent, CardDescription, CardTitle, Label, Switch, Textarea } from "@pufferblow/spines";

export function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card asChild padding="none" className="rounded-none border-b border-border-secondary bg-transparent pb-8 last:border-b-0">
      <section>
        <CardTitle className="text-xl">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        <CardContent className="mt-4 flex flex-col gap-4">{children}</CardContent>
      </section>
    </Card>
  );
}

/** One thing to turn on or off: what it is and what it does on the left, the switch at the end of the line. */
export function SwitchRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <Label htmlFor={id} className="block cursor-pointer text-sm font-medium text-text">
          {label}
        </Label>
        {hint && (
          <p id={`${id}-hint`} className="m-0 mt-0.5 text-sm text-text-tertiary">
            {hint}
          </p>
        )}
      </div>
      <Switch id={id} aria-describedby={hint ? `${id}-hint` : undefined} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export type Feedback = { kind: "success" | "error"; message: string } | null;

export function FeedbackLine({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  const success = feedback.kind === "success";
  const Icon = success ? Check : AlertCircle;
  return (
    <p
      role={success ? "status" : "alert"}
      className={`m-0 flex items-center gap-1.5 text-sm ${success ? "text-success" : "text-error"}`}
    >
      <Icon size={14} aria-hidden="true" />
      {feedback.message}
    </p>
  );
}

/** Bare label + textarea styled to match AuthField. */
export function TextArea({
  label,
  value,
  onChange,
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
}) {
  return (
    <Label className="flex flex-col gap-[7px] text-sm text-text-tertiary">
      <span className="flex justify-between">
        {label}
        <span className="text-text-muted">
          {value.length}/{maxLength}
        </span>
      </span>
      <Textarea
        variant="plain"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        placeholder={placeholder}
        rows={4}
        className="resize-y rounded-xl border border-border-secondary bg-background px-3.5 py-3 text-base text-text outline-none placeholder:text-text-muted focus:border-primary/55 focus:ring-4 focus:ring-primary/10"
      />
    </Label>
  );
}
