import { useCallback, useEffect, useState } from "react";

/** The waits offered, in seconds. The instance takes anything up to the last. */
export const SLOW_MODE_CHOICES = [0, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 21600] as const;

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "30 seconds", "2 minutes", "1 hour". */
export function describeWait(seconds: number): string {
  if (seconds >= 3600 && seconds % 3600 === 0) return plural(seconds / 3600, "hour");
  if (seconds >= 60 && seconds % 60 === 0) return plural(seconds / 60, "minute");
  return plural(seconds, "second");
}

/** Time left on the countdown: "12s", "1:05", "1:00:09". */
export function countdown(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const two = (n: number) => String(n).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}:${two(seconds % 60)}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(seconds % 60)}`;
}

/** When each channel can be written in again, kept while moving between channels. */
const readyAt = new Map<string, number>();

/**
 * The wait between messages in a channel with slow mode: `left` seconds until the next may go, and `sent` to call when one
 * goes. The instance has the last word; this only keeps people from writing into a refusal.
 */
export function useSlowMode(channelId: string, seconds: number) {
  // An object, so that reading the clock always renders again, even within the same millisecond.
  const [clock, setClock] = useState(() => ({ now: Date.now() }));
  const until = seconds > 0 ? (readyAt.get(channelId) ?? 0) : 0;
  // A wait shortened by a moderator ends sooner here too.
  const left = Math.min(seconds, Math.max(0, Math.ceil((until - clock.now) / 1000)));
  const waiting = left > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setClock({ now: Date.now() }), 250);
    return () => clearInterval(timer);
  }, [waiting]);

  const sent = useCallback(() => {
    if (seconds <= 0) return;
    const start = Date.now();
    // The instance starts counting when the message reaches it, a moment after it leaves here.
    readyAt.set(channelId, start + seconds * 1000 + 500);
    setClock({ now: start });
  }, [channelId, seconds]);

  return { left, sent };
}
