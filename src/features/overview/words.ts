import { fromNow } from "../members/lastSeen";
import type { Issue } from "../health/summary";
import type { Figure, Overview, Waiting } from "./types";

/** `one` or `many`, after the number. */
export const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

export const FIGURES: readonly { id: Figure; label: string }[] = [
  { id: "people", label: "People taking part" },
  { id: "messages", label: "Messages" },
  { id: "joined", label: "New members" },
];

/** "12 more than the 30 days before". */
export function compared(now: number, before: number | undefined, days: number): string {
  if (before === undefined) return "Too early to compare";
  const period = `the ${days} days before`;
  if (now === before) return `Same as ${period}`;
  return `${Math.abs(now - before).toLocaleString()} ${now > before ? "more" : "fewer"} than ${period}`;
}

/** Something for the person reading to go and do. */
export interface Task {
  id: string;
  level: "broken" | "soon" | "person";
  title: string;
  detail: string;
  screen: string;
  button: string;
}

const since = (waiting: Waiting, first: string) =>
  waiting.oldest_at ? `${first} ${fromNow(waiting.oldest_at)}.` : "";

const SCREEN_BUTTON = { storage: "Open storage", peers: "Open peers", health: "Open health" } as const;

/** Everything that needs somebody: what is broken, then people who wait for an answer, then what will break if left alone. */
export function tasksFrom(
  issues: readonly Issue[],
  waiting: Overview["waiting"] | undefined,
): Task[] {
  const fromHealth = (level: Issue["level"]) =>
    issues
      .filter((issue) => issue.level === level)
      .map((issue): Task => {
        const screen = issue.screen ?? "health";
        const { id, title, detail } = issue;
        return { id, level, title, detail, screen, button: SCREEN_BUTTON[screen] };
      });
  const people: Task[] = [];
  const { reports, join_requests: requests } = waiting ?? {};
  if (reports && reports.count > 0)
    people.push({
      id: "reports",
      level: "person",
      title: `${count(reports.count, "report", "reports")} to look at`,
      detail: since(reports, reports.count === 1 ? "It came in" : "The first came in"),
      screen: "reports",
      button: "Open reports",
    });
  if (requests && requests.count > 0)
    people.push({
      id: "join-requests",
      level: "person",
      title: `${count(requests.count, "person wants", "people want")} to join`,
      detail: since(requests, requests.count === 1 ? "They asked" : "The first asked"),
      screen: "join-requests",
      button: "Open requests",
    });
  return [...fromHealth("broken"), ...people, ...fromHealth("soon")];
}
