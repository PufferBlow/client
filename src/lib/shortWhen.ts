const DAY = 86_400_000;

/** A time as short as a list row needs it: the hour today, the weekday this week, then the date. */
export function shortWhen(iso: string | null, now = new Date()): string {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "";
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / DAY);
  if (days <= 0) return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (days < 7) return date.toLocaleDateString([], { weekday: "short" });
  return date.toLocaleDateString([], { month: "short", day: "numeric", ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}
