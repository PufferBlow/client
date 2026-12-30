import { useSyncExternalStore } from "react";
import { createLogger } from "../../lib/logger";

/** What the inbox shows and what its red count is made of. Each person's choice, kept on this device. */
export interface InboxOptions {
  /** In the red count: replies to you and mentions of you. */
  countMentions: boolean;
  countDms: boolean;
  countRequests: boolean;
  /** What was said, under each row. */
  previews: boolean;
  /** Mentions and replies already read. */
  earlier: boolean;
  /** Muted channels that have new messages. */
  mutedChannels: boolean;
}

export const DEFAULT_INBOX_OPTIONS: Readonly<InboxOptions> = {
  countMentions: true,
  countDms: true,
  countRequests: true,
  previews: true,
  earlier: true,
  mutedChannels: false,
};

const KEY = "pb_inbox_options";
const log = createLogger("inbox");

function read(): InboxOptions {
  const options = { ...DEFAULT_INBOX_OPTIONS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    for (const name of Object.keys(options) as (keyof InboxOptions)[]) {
      const value = saved?.[name];
      if (typeof value === "boolean") options[name] = value;
    }
  } catch {
    // Unreadable: the defaults.
  }
  return options;
}

let current: InboxOptions | undefined;
const listeners = new Set<() => void>();
const snapshot = () => (current ??= read());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setInboxOption(name: keyof InboxOptions, value: boolean): void {
  current = { ...snapshot(), [name]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch (error) {
    log.warn("couldn't save the inbox options", error);
  }
  listeners.forEach((listener) => listener());
}

/** Forgets what was read from storage, so a test starts from what it put there. */
export function resetInboxOptions(): void {
  current = undefined;
  listeners.forEach((listener) => listener());
}

export const useInboxOptions = (): InboxOptions => useSyncExternalStore(subscribe, snapshot);
