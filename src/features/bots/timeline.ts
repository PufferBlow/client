import { sameDay, type GroupedMessage } from "../messages/grouping";
import type { PrivateAnswer } from "./slash";

export type TimelineRow = ({ kind: "message" } & GroupedMessage) | { kind: "answer"; answer: PrivateAnswer; startsDay: boolean };

/**
 * Puts the private answers between the messages, by time. With older history still to load, answers from before the
 * oldest loaded message wait for it. A message right after an answer shows its author again.
 */
export function withAnswers(rows: readonly GroupedMessage[], answers: readonly PrivateAnswer[], hasOlder: boolean): TimelineRow[] {
  const start = rows[0] ? Date.parse(rows[0].message.sentAt) : NaN;
  const waiting = answers
    .map((answer) => ({ answer, at: Date.parse(answer.createdAt) }))
    .filter(({ at }) => !Number.isNaN(at) && (!hasOlder || !(at < start)))
    .sort((a, b) => a.at - b.at);
  if (waiting.length === 0) return rows.map((row) => ({ kind: "message", ...row }));

  const merged: TimelineRow[] = [];
  let before = NaN;
  let next = 0;
  const placeUntil = (time: number) => {
    let placed = false;
    for (let entry = waiting[next]; entry && !(entry.at > time); entry = waiting[++next]) {
      merged.push({ kind: "answer", answer: entry.answer, startsDay: !sameDay(before, entry.at) });
      before = entry.at;
      placed = true;
    }
    return placed;
  };
  for (const row of rows) {
    const at = Date.parse(row.message.sentAt);
    const interrupted = !Number.isNaN(at) && placeUntil(at);
    merged.push({ kind: "message", message: row.message, startsGroup: row.startsGroup || interrupted, startsDay: interrupted ? !sameDay(before, at) : row.startsDay });
    if (!Number.isNaN(at)) before = at;
  }
  placeUntil(Infinity);
  return merged;
}
