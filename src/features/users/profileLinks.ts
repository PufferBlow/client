import { type ProfileLink, safeLinkUrl } from "@pufferblow/spines";

/** What was typed, as an address: people leave the https:// out. */
export const completeUrl = (typed: string): string | null => {
  const text = typed.trim();
  return safeLinkUrl(/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]+:\d/.test(text) ? text : `https://${text}`);
};

/** The rows as they are saved: empty ones left out, addresses completed. Null when one of them is not an address. */
export function linksToSave(rows: readonly ProfileLink[]): ProfileLink[] | null {
  const links: ProfileLink[] = [];
  for (const row of rows) {
    if (!row.url.trim() && !row.label.trim()) continue;
    const url = completeUrl(row.url);
    if (!url) return null;
    links.push({ label: row.label.trim(), url });
  }
  return links;
}
