import type { OverlayPerson } from "../../electron/overlay";

/** More than this would cover the game; the rest are a number, except that whoever talks is always shown. */
export const MOST_SHOWN = 8;

/** Who is on screen, in the order of the call: people only move when someone joins or leaves. */
export function shownPeople(people: OverlayPerson[], onlySpeaking: boolean): OverlayPerson[] {
  // Your own mute stays in view, so a shortcut pressed in the middle of a game shows that it worked.
  if (onlySpeaking) return people.filter((p) => p.speaking || (p.self && (p.muted || p.deafened))).slice(0, MOST_SHOWN);
  const kept = new Set([...people].sort((a, b) => Number(b.speaking) - Number(a.speaking)).slice(0, MOST_SHOWN));
  return people.filter((p) => kept.has(p));
}
