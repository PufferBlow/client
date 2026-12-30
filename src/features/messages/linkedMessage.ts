import { useCallback, useEffect, useRef } from "react";
import { NavigationType, useLocation, useNavigate, useNavigationType } from "react-router";

/** What a link to one message in a channel carries, as the navigation's state. */
export interface LinkedMessage {
  messageId: string;
}

/** How many pages of older history to go through looking for the message before giving up. */
const MAX_PAGES = 10;

interface Options {
  /** Ids of the messages loaded so far. */
  has: (id: string) => boolean;
  /** The newest messages are in, and nothing is being fetched. */
  settled: boolean;
  hasOlder: boolean;
  loadOlder: () => void;
  /** Goes to the message, or says it is out of reach. */
  jump: (id: string) => void;
}

/**
 * Goes to the message a link into this channel was for (`navigate(path, { state: { messageId } })`), loading older
 * history until it turns up. Once per navigation: going back, or reloading, doesn't do it again.
 */
export function useLinkedMessage({ has, settled, hasOlder, loadOlder, jump }: Options): void {
  const { key, state } = useLocation();
  const type = useNavigationType();
  const messageId = type === NavigationType.Pop ? undefined : (state as Partial<LinkedMessage> | null)?.messageId;
  const progress = useRef<{ key: string; pages: number; done: boolean }>({ key: "", pages: 0, done: false });

  useEffect(() => {
    if (!messageId || !settled) return;
    if (progress.current.key !== key) progress.current = { key, pages: 0, done: false };
    const now = progress.current;
    if (now.done) return;
    if (!has(messageId) && hasOlder && now.pages < MAX_PAGES) {
      now.pages += 1;
      loadOlder();
      return;
    }
    now.done = true;
    jump(messageId);
  });
}

/** Goes to a message of the conversation on screen that may not be loaded yet, as a link to it would. */
export function useFindMessage(): (messageId: string) => void {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return useCallback(
    (messageId: string) => void navigate(`${pathname}${search}`, { replace: true, state: { messageId } satisfies LinkedMessage }),
    [navigate, pathname, search],
  );
}
