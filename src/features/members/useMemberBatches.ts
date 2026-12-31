import { useEffect, useRef, useState } from "react";
import { ROWS_PER_PAGE } from "../../lib/paging";
import { resolveAssetUrl } from "../../services/authed";
import type { UserProfile } from "../users/types";

/** A slow or missing picture must not hold up everyone else's row. */
const LONGEST_WAIT = 2000;

function pictureOf({ avatar_url }: UserProfile): Promise<void> | undefined {
  const url = resolveAssetUrl(avatar_url);
  if (!url) return undefined;
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = image.onerror = () => resolve();
    image.src = url;
  });
}

/**
 * How many of `people` to draw: twenty, and twenty more each time the element holding `end` is scrolled near. The
 * pictures of the next ones are fetched first, so their rows appear finished; until then `end` shows placeholders.
 */
export function useMemberBatches(people: readonly UserProfile[]) {
  const watched = typeof IntersectionObserver !== "undefined";
  const [drawn, setDrawn] = useState(0);
  const [wanted, setWanted] = useState(ROWS_PER_PAGE);
  const list = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const latest = useRef(people);
  useEffect(() => {
    latest.current = people;
  });

  const waiting = people.length > drawn;
  const loading = watched && waiting && drawn < wanted;

  useEffect(() => {
    if (!loading) return;
    let gone = false;
    const show = () => !gone && setDrawn(wanted);
    void Promise.all(latest.current.slice(drawn, wanted).map(pictureOf)).then(show);
    const timer = setTimeout(show, LONGEST_WAIT);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [loading, drawn, wanted]);

  // A new observer reports at once, so a panel taller than its rows keeps filling.
  useEffect(() => {
    if (!watched || loading || !waiting || !end.current) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setWanted(drawn + ROWS_PER_PAGE), { root: list.current, rootMargin: "0px 0px 120px 0px" });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [watched, loading, waiting, drawn]);

  return { count: watched ? drawn : people.length, more: watched && waiting, loading, list, end };
}
