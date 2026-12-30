import type { InfiniteData, QueryClient, QueryKey } from "@tanstack/react-query";
import { createLogger } from "../../lib/logger";
import { getStoredInstance } from "../../services/instance";
import { accountIdFor, getActiveAccountId, getAuthToken } from "../../services/auth";
import type { Channel } from "../channels/types";
import type { MessagePage } from "../messages/types";
import type { UserProfile } from "../users/types";

/**
 * The last view, kept on this device so the app opens on it instead of a spinner, and can still show it when the
 * server is away. One copy per account. What is kept: the server's name and look, you, the members, the channel list
 * with its categories and unread counts, and the newest messages of channels you have opened. Direct messages are
 * never written: their text is end-to-end encrypted on the way, and keeping it readable on disk is not decided.
 */

const log = createLogger("cache");
const PREFIX = "pb_cache:";
const VERSION = 1;
const MESSAGES_KEPT = 50;
const CHANNELS_KEPT = 10;
const SAVE_DELAY_MS = 1_000;

const VIEW_KEYS: QueryKey[] = [["server", "info"], ["profile"], ["users", "list"], ["channels", "list"], ["channels", "categories"], ["channels", "unread"]];

interface Saved {
  version: number;
  entries: [QueryKey, unknown][];
}

const isViewKey = (key: QueryKey) => VIEW_KEYS.some((view) => view.length === key.length && view.every((part, i) => part === key[i]));

/** Whose data the client is holding, by its own account of who is signed in. */
function holder(client: QueryClient): string | null {
  const profile = client.getQueryData<UserProfile>(["profile"]);
  const instance = getStoredInstance();
  return profile && instance ? accountIdFor(profile.username, instance) : null;
}

/** The newest messages of the most recently updated channels, without the ones still being sent. */
function messageEntries(client: QueryClient): [QueryKey, unknown][] {
  const channels = new Set((client.getQueryData<Channel[]>(["channels", "list"]) ?? []).map((c) => c.channel_id));
  return client
    .getQueryCache()
    .findAll({ queryKey: ["messages"] })
    .filter((query) => query.queryKey.length === 2 && channels.has(String(query.queryKey[1])) && query.state.data !== undefined)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .slice(0, CHANNELS_KEPT)
    .flatMap((query) => {
      const data = query.state.data as InfiniteData<MessagePage, unknown>;
      const newest = data.pages[0];
      if (!newest) return [];
      const messages = newest.messages.filter((m) => !m.status).slice(-MESSAGES_KEPT);
      // Older history is paged from the server again, starting over from this page.
      const nextCursor = messages.length < newest.messages.length ? null : newest.nextCursor;
      return [[query.queryKey, { pages: [{ messages, nextCursor }], pageParams: data.pageParams.slice(0, 1) }] as [QueryKey, unknown]];
    });
}

export function saveCache(client: QueryClient): void {
  const account = getActiveAccountId();
  // Only when what is held is the signed-in account's own: during a switch it is still the last one's.
  if (!account || !getAuthToken() || holder(client) !== account) return;
  const view = client
    .getQueryCache()
    .getAll()
    .filter((query) => isViewKey(query.queryKey) && query.state.data !== undefined)
    .map((query) => [query.queryKey, query.state.data] as [QueryKey, unknown]);
  const saved: Saved = { version: VERSION, entries: [...view, ...messageEntries(client)] };
  try {
    localStorage.setItem(PREFIX + account, JSON.stringify(saved));
  } catch (error) {
    // Storage full: better no copy than an ever older one.
    log.warn("couldn't keep the last view", error);
    removeCache(account);
  }
}

/** Puts the signed-in account's saved view into `client`, all of it marked for refetching. True if there was one. */
export function restoreCache(client: QueryClient): boolean {
  const account = getActiveAccountId();
  if (!account || !getAuthToken()) return false;
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + account) ?? "null") as Saved | null;
    if (!saved || saved.version !== VERSION) return false;
    for (const [key, data] of saved.entries) client.setQueryData(key, data);
    // What was saved is shown, then replaced by what the server says now.
    void client.invalidateQueries({ refetchType: "none" });
    return saved.entries.length > 0;
  } catch (error) {
    log.warn("couldn't read the last view", error);
    return false;
  }
}

export function removeCache(accountId: string): void {
  try {
    localStorage.removeItem(PREFIX + accountId);
  } catch {
    // Storage unavailable: nothing was saved either.
  }
}

/** Saves a moment after things change, and when the window goes. Returns a function that stops doing so. */
export function keepCache(client: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    saveCache(client);
  };
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success") timer ??= setTimeout(flush, SAVE_DELAY_MS);
  });
  window.addEventListener("pagehide", flush);
  return () => {
    unsubscribe();
    clearTimeout(timer);
    window.removeEventListener("pagehide", flush);
  };
}
