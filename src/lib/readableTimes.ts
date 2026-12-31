const ISO_TIME = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})/g;

/** The server's words with any time in them ("until 2026-12-31T22:32:07.649272+00:00") written for this person's clock. */
export function readableTimes(text: string, now = new Date()): string {
  return text.replace(ISO_TIME, (iso) => {
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return iso;
    const sameDay = at.toDateString() === now.toDateString();
    return at.toLocaleString(undefined, { ...(sameDay ? {} : { day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit" });
  });
}
