import { useCallback, useState } from "react";

function read(key: string): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

/** Which groups of a list are folded up, kept on this device under `key`. */
export function useFolded(key: string) {
  const [collapsed, setCollapsed] = useState(() => read(key));
  const toggle = useCallback(
    (id: string) => {
      setCollapsed((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        try {
          localStorage.setItem(key, JSON.stringify([...next]));
        } catch {
          // Private mode or no room: it stays folded for this visit.
        }
        return next;
      });
    },
    [key],
  );
  return { collapsed, toggle };
}
