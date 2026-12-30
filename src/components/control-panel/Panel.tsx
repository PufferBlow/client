import type { ReactNode } from "react";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, cn } from "@pufferblow/spines";

/** A titled card, the basic building block of every control panel screen. */
export function Panel({
  title,
  description,
  action,
  children,
  flush = false,
}: {
  /** Left out when it would only repeat the page title. */
  title?: string;
  description?: string;
  /** Rendered at the right edge of the header (a button or link). */
  action?: ReactNode;
  children: ReactNode;
  /** Drop the body padding, e.g. for a table that should run edge to edge. */
  flush?: boolean;
}) {
  return (
    <Card asChild padding="none" className={"overflow-hidden rounded-lg"}>
      <section>
        <CardHeader className="px-5 pt-5">
          <div className="min-w-0">
            {title && <CardTitle className="text-xl">{title}</CardTitle>}
            {description && <CardDescription className={title ? undefined : "mt-0"}>{description}</CardDescription>}
          </div>
          {action}
        </CardHeader>
        <CardContent className={flush ? "mt-4" : "p-5 pt-4"}>{children}</CardContent>
      </section>
    </Card>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <Card padding="md" className="rounded-lg">
      <div className="text-xs font-semibold text-text-muted">{label}</div>
      <div className="pb-data-figure mt-2 truncate">{value}</div>
      {hint && <div className="mt-2 text-xs text-text-tertiary">{hint}</div>}
    </Card>
  );
}

/** Small pill for types and states in tables. */
export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "brass" | "green" | "red" }) {
  const tones = {
    neutral: "bg-text/5 text-text-tertiary",
    brass: "bg-warning/15 text-warning",
    green: "bg-success/15 text-success",
    red: "bg-error/15 text-error",
  } as const;
  return <Badge className={cn("h-auto gap-0 py-0.5 text-xs font-semibold", tones[tone])}>{children}</Badge>;
}
