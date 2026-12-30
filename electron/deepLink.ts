/** `pufferblow://` links, which other programs can use to open a place in the app. */

export const LINK_SCHEME = "pufferblow";

const ID = "[A-Za-z0-9_-]{1,128}";
const ROUTES = [
  new RegExp(`^channels/${ID}$`),
  new RegExp(`^dms/${ID}$`),
  /^friends$/,
  /^settings(\/(account|profile|security|desktop))?$/,
];

/**
 * The app route a link asks for, or null. Anyone can put a link in front of a person, so only places that are merely
 * looked at are accepted, and nothing from the link but the id (and a DM's peer name) is passed on.
 */
export function routeForLink(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== `${LINK_SCHEME}:`) return null;
  const path = `${url.host}${url.pathname}`.replace(/\/+$/, "");
  if (!ROUTES.some((route) => route.test(path))) return null;
  if (path.startsWith("settings")) return `/${path}`;
  const peer = url.searchParams.get("peer");
  const query = path.startsWith("dms/") && peer ? `?peer=${encodeURIComponent(peer)}` : "";
  return `/dashboard/${path}${query}`;
}

/** The first app link among a launch's arguments (Windows and Linux pass the link that way). */
export const linkInArguments = (argv: readonly string[]): string | undefined => argv.find((arg) => arg.toLowerCase().startsWith(`${LINK_SCHEME}://`));
