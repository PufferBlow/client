import { useLayoutEffect, type RefObject } from "react";

/** Sizes a textarea to its content as `value` changes; cap it with a CSS max-height. A hidden one has no size to read, so it is done once `shown`. */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string, shown = true) {
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || !shown) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [ref, value, shown]);
}
