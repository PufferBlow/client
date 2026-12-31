import { useRef, useState } from "react";
import { ROWS_PER_PAGE } from "../../lib/paging";

/**
 * One page of a list that is already loaded whole. `of` says which list it is (a tab, a filter): another one starts
 * from its first page. When rows go away, the page stays within what is left.
 */
export function usePages<T>(items: readonly T[], of = "") {
  const [at, setAt] = useState({ of, page: 1 });
  const top = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(items.length / ROWS_PER_PAGE));
  const page = at.of === of ? Math.min(at.page, pages) : 1;
  return {
    rows: items.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE),
    /** For the element the list starts at: turning a page goes back up to it. */
    top,
    pager: {
      page,
      pages,
      perPage: ROWS_PER_PAGE,
      total: items.length,
      onPage: (next: number) => {
        setAt({ of, page: next });
        top.current?.scrollIntoView?.({ block: "start" });
      },
    },
  };
}
