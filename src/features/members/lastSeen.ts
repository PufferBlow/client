import type { UserProfile } from "../users/types";
import { isOnline, PRESENCE } from "./presence";

const STEPS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400],
  ["month", 30 * 86_400],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "3 days ago", "in 2 hours", "just now": how far a time is from now, in the largest unit that fits. */
export function fromNow(iso: string, now = Date.now()): string {
  const seconds = (Date.parse(iso) - now) / 1000;
  if (Number.isNaN(seconds)) return "";
  const step = STEPS.find(([, size]) => Math.abs(seconds) >= size);
  return step ? relative.format(Math.trunc(seconds / step[1]), step[0]) : seconds > 0 ? "in a moment" : "just now";
}

/** What someone is doing now if they are here, else when they last were. */
export function lastSeen({ status, last_seen }: Pick<UserProfile, "status" | "last_seen">, now?: number): string {
  if (isOnline(status)) return PRESENCE[status].label;
  return last_seen ? fromNow(last_seen, now) : PRESENCE.offline.label;
}
