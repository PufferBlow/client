import { useSyncExternalStore } from "react";

const KEY = "pb_hide_muted_channels";
const listeners = new Set<() => void>();

const read = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function setHideMuted(hide: boolean) {
  try {
    if (hide) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode or no room: there is nowhere to keep it.
  }
  listeners.forEach((listener) => listener());
}

/** Whether muted channels are left out of the sidebar, kept on this device. The menu sets it and the list reads it. */
export const useHideMuted = () => useSyncExternalStore(subscribe, read);
