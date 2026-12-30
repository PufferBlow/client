const formatDay = (iso: string) => new Date(iso).toLocaleDateString([], { dateStyle: "long" });

/** A line across the chat log: the date where a day starts, and "New" where unread messages begin (both, when they meet). */
export function LogDivider({ date, unread = false }: { date?: string; unread?: boolean }) {
  const day = date ? formatDay(date) : undefined;
  const line = `h-px flex-1 ${unread ? "bg-error" : "bg-border-secondary"}`;
  return (
    <div role="separator" aria-label={[day, unread && "New messages"].filter(Boolean).join(", ")} className="mx-4 mb-1 mt-4 flex items-center gap-2">
      <span className={line} />
      {day && <span className={`text-[12px] font-medium ${unread ? "text-error-text" : "text-text-tertiary"}`}>{day}</span>}
      {day && <span className={line} />}
      {unread && <span className="rounded-xs bg-error px-1.5 text-[11px] font-bold leading-4 text-on-error">New</span>}
    </div>
  );
}
