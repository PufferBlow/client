import { useCallback, useMemo, useSyncExternalStore } from "react";
import { createLogger } from "../../lib/logger";
import { useMyProfile } from "../users/hooks";
import type { Conversation } from "./api";
import { markDmRead } from "./unread";

/**
 * How you keep your conversation list: which ones stay on top, and which you closed. The server has no place for
 * this, so it is kept on this device, per account. A closed conversation loses nothing, and comes back by itself
 * when there is a newer message in it.
 */

const log = createLogger("dms");
const key = (userId: string) => `pb_dm_shelf:${userId}`;

export interface DmShelf {
  /** Conversation ids, the last one pinned at the end. */
  pinned: readonly string[];
  /** When the last message was, in each conversation at the moment it was closed. */
  closed: Readonly<Record<string, string>>;
}

const EMPTY: DmShelf = { pinned: [], closed: {} };
const listeners = new Set<() => void>();
/** Parsed once per saved text, so reading it while rendering always gives the same object. */
const parsed = new Map<string, { raw: string | null; shelf: DmShelf }>();

export function readShelf(userId: string): DmShelf {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key(userId));
  } catch {
    // Storage unavailable: nothing is pinned or closed.
  }
  const known = parsed.get(userId);
  if (known && known.raw === raw) return known.shelf;
  let shelf = EMPTY;
  try {
    const value = JSON.parse(raw ?? "null") as Partial<DmShelf> | null;
    if (value) shelf = { pinned: Array.isArray(value.pinned) ? value.pinned.filter((id) => typeof id === "string") : [], closed: value.closed ?? {} };
  } catch {
    // Unreadable: start over.
  }
  parsed.set(userId, { raw, shelf });
  return shelf;
}

function save(userId: string, shelf: DmShelf): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(shelf));
  } catch (error) {
    log.warn("couldn't save how the conversation list is arranged", error);
  }
  listeners.forEach((listener) => listener());
}

const without = (closed: DmShelf["closed"], id: string) => Object.fromEntries(Object.entries(closed).filter(([other]) => other !== id));

export function pinConversation(userId: string, id: string, pin: boolean): void {
  const shelf = readShelf(userId);
  const others = shelf.pinned.filter((p) => p !== id);
  save(userId, { ...shelf, pinned: pin ? [...others, id] : others });
}

/** Takes a conversation off the list until something new is said in it. Closing it also counts as having read it. */
export function closeConversation(userId: string, conversation: Conversation): void {
  const shelf = readShelf(userId);
  markDmRead(userId, conversation.id);
  save(userId, {
    pinned: shelf.pinned.filter((p) => p !== conversation.id),
    closed: { ...shelf.closed, [conversation.id]: conversation.lastMessageAt ?? "" },
  });
}

/** Opening a closed conversation puts it back on the list. */
export function reopenConversation(userId: string, id: string): void {
  const shelf = readShelf(userId);
  if (id in shelf.closed) save(userId, { ...shelf, closed: without(shelf.closed, id) });
}

const time = (iso: string | null | undefined) => (iso && Date.parse(iso)) || 0;

export const isClosed = (shelf: DmShelf, conversation: Conversation): boolean =>
  conversation.id in shelf.closed && time(conversation.lastMessageAt) <= time(shelf.closed[conversation.id]);

/** The list as it is shown: the pinned ones in the order they were pinned, then the others as they come (newest first). */
export function arrange(conversations: Conversation[], shelf: DmShelf): { pinned: Conversation[]; others: Conversation[] } {
  const open = conversations.filter((c) => !isClosed(shelf, c));
  const pinned = shelf.pinned.flatMap((id) => open.find((c) => c.id === id) ?? []);
  return { pinned, others: open.filter((c) => !shelf.pinned.includes(c.id)) };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useShelf(): { shelf: DmShelf; pin: (id: string, pin: boolean) => void; close: (conversation: Conversation) => void; reopen: (id: string) => void } {
  const { data: me } = useMyProfile();
  const userId = me?.user_id;
  const shelf = useSyncExternalStore(subscribe, () => (userId ? readShelf(userId) : EMPTY));
  const pin = useCallback((id: string, on: boolean) => {
    if (userId) pinConversation(userId, id, on);
  }, [userId]);
  const close = useCallback((conversation: Conversation) => {
    if (userId) closeConversation(userId, conversation);
  }, [userId]);
  const reopen = useCallback((id: string) => {
    if (userId) reopenConversation(userId, id);
  }, [userId]);
  return useMemo(() => ({ shelf, pin, close, reopen }), [shelf, pin, close, reopen]);
}
