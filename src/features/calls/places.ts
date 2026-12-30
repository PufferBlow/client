import { useLayoutEffect, useSyncExternalStore } from "react";

/**
 * Where a running call is on screen. It shows once: in the conversation it belongs to if that is open, else on the
 * user card, else (settings and the control panel have neither) as a card of its own.
 */
type Place = "conversation" | "dock";

const shown: Record<Place, number> = { conversation: 0, dock: 0 };
const listeners = new Set<() => void>();

const change = (place: Place, by: number) => {
  shown[place] += by;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Says that the call can be shown here for as long as `active` holds. */
export function useCallPlace(place: Place, active = true): void {
  useLayoutEffect(() => {
    if (!active) return;
    change(place, 1);
    return () => change(place, -1);
  }, [place, active]);
}

export const useCallShownIn = (place: Place): boolean => useSyncExternalStore(subscribe, () => shown[place] > 0);
