import type { PublicJwk } from "../../calls/crypto/identity";
import { digitsOf } from "../../calls/crypto/safety";
import type { DeviceKeys } from "./device";

/**
 * Whose devices are whose, as this device has seen it. The servers hand out the keys, so a server could slip in one of
 * its own. That cannot be prevented here, only be made to show: every device is remembered when it is first seen, one
 * that turns up later is pointed out, and a conversation whose two people compared safety numbers sends nothing to a
 * new one until they say so.
 */

export interface KnownDevice {
  publicKey: PublicJwk;
  firstSeen: string;
}

/** One person's devices. One is never forgotten, so that what it signed can still be checked after it was removed. */
export interface KnownDevices {
  devices: Record<string, KnownDevice>;
  /** Turned up after the first time, and not acknowledged yet. */
  news: string[];
  /** Not listed any more. If one comes back, that is news again: whoever removed it may not be who added it. */
  removed?: string[];
}

export interface ConversationTrust extends KnownDevices {
  /** The devices of both people when they compared safety numbers and they matched. */
  verified?: string[];
  /** You chose to write without encryption, to someone who had no keys. */
  plain?: boolean;
}

interface Stored {
  me: KnownDevices;
  conversations: Record<string, ConversationTrust>;
}

/** One object for everyone not seen yet, as React compares what it is given. */
const NOBODY: KnownDevices = { devices: {}, news: [] };
const listeners = new Set<() => void>();
const held = new Map<string, Stored>();

const slot = (account: string) => `pb_dm_trust:${account}`;

// Another window of the app saw a device, or compared numbers.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (!event.key?.startsWith("pb_dm_trust:")) return;
    held.delete(event.key.slice("pb_dm_trust:".length));
    for (const listener of [...listeners]) listener();
  });
}

function read(account: string): Stored {
  let stored = held.get(account);
  if (!stored) {
    stored = { me: NOBODY, conversations: {} };
    try {
      const parsed = JSON.parse(localStorage.getItem(slot(account)) ?? "null") as Stored | null;
      if (parsed?.me?.devices && parsed.conversations) stored = parsed;
    } catch {
      // Unreadable: as on a new device, everyone is seen for the first time.
    }
    held.set(account, stored);
  }
  return stored;
}

function write(account: string, next: Stored): void {
  held.set(account, next);
  try {
    localStorage.setItem(slot(account), JSON.stringify(next));
  } catch {
    // Storage is full or off: it holds until the app is closed.
  }
  for (const listener of [...listeners]) listener();
}

function seen(known: KnownDevices, devices: DeviceKeys[], now: string, own?: string): KnownDevices {
  // An empty list says nothing about single devices: it may be a server that forgot, or is lying.
  const removed = devices.length === 0 ? (known.removed ?? []) : Object.keys(known.devices).filter((id) => !devices.some((d) => d.keyId === id));
  const fresh = devices.filter((d) => !Object.hasOwn(known.devices, d.keyId) || known.removed?.includes(d.keyId));
  if (fresh.length === 0 && removed.length === (known.removed?.length ?? 0)) return known;
  const first = Object.keys(known.devices).length === 0;
  return {
    ...known,
    devices: { ...known.devices, ...Object.fromEntries(fresh.map((d) => [d.keyId, { publicKey: d.publicKey, firstSeen: now }])) },
    removed,
    news: first ? known.news : [...new Set([...known.news, ...fresh.map((d) => d.keyId).filter((id) => id !== own)])],
  };
}

export const trust = {
  me: (account: string): KnownDevices => read(account).me,
  conversation: (account: string, id: string): ConversationTrust => read(account).conversations[id] ?? NOBODY,

  /** Remembers devices as a server lists them now. `own` is this one, which is no news to you. */
  note(account: string, id: string, mine: DeviceKeys[], theirs: DeviceKeys[], own: string): void {
    const stored = read(account);
    const now = new Date().toISOString();
    const before = trust.conversation(account, id);
    const [me, them] = [seen(stored.me, mine, now, own), seen(before, theirs, now)];
    if (me === stored.me && them === before) return;
    write(account, { me, conversations: them === before ? stored.conversations : { ...stored.conversations, [id]: them } });
  },

  change(account: string, id: string, patch: Partial<Pick<ConversationTrust, "verified" | "plain" | "news">>): void {
    const stored = read(account);
    write(account, { ...stored, conversations: { ...stored.conversations, [id]: { ...trust.conversation(account, id), ...patch } } });
  },

  /** You have seen that you have a new device. */
  acknowledgeMine(account: string): void {
    const stored = read(account);
    write(account, { ...stored, me: { ...stored.me, news: [] } });
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** Between tests. */
  reset(): void {
    held.clear();
  },
};

export type Standing =
  /** Messages are encrypted for the devices listed. */
  | "on"
  /** The safety numbers were compared, and a device has been added since. Nothing is sent until you say so. */
  | "held"
  /** They have never had an app that can read encrypted messages. */
  | "never"
  /** They had devices before, and now their server lists none. */
  | "gone";

export function standing(known: ConversationTrust, mine: string[], theirs: string[]): Standing {
  if (theirs.length === 0) return Object.keys(known.devices).length > 0 ? "gone" : "never";
  const { verified } = known;
  return verified && [...mine, ...theirs].some((id) => !verified.includes(id)) ? "held" : "on";
}

/**
 * The digits both people see when their apps list the same devices for the two of them. The people are put in order
 * by their devices, as each server has its own ids for them.
 */
export async function conversationNumber(conversation: string, mine: string[], theirs: string[]): Promise<string> {
  const [first, second] = [mine, theirs].map((ids) => [...ids].sort().join(",")).sort();
  const statement = `pufferblow-dm-safety-v1\n${conversation}\n${first}\n${second}`;
  return digitsOf(new Uint8Array(await crypto.subtle.digest("SHA-512", new TextEncoder().encode(statement))));
}
