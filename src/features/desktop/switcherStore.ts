import { useSyncExternalStore } from "react";

/** Whether the quick switcher is open. A store of its own: the title bar that opens it sits outside the app shell. */
let open = false;
const listeners = new Set<() => void>();

export function setSwitcherOpen(next: boolean): void {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSwitcherOpen = (): boolean => useSyncExternalStore(subscribe, () => open);
