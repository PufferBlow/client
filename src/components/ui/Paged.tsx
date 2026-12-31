import type { ReactNode } from "react";
import { Pagination } from "./Pagination";
import { usePages } from "./usePages";

export interface PagedProps<T> {
  /** Names the page buttons for screen readers: "Bot pages". */
  label: string;
  items: readonly T[];
  /** Which list this is (a tab, a filter). Another one starts from its first page. */
  of?: string;
  /** Around the page buttons, where the list itself runs to the edges. */
  pagerClassName?: string;
  children: (rows: readonly T[]) => ReactNode;
}

/** A list that is already loaded whole, shown a page at a time. A short one looks as it would without this. */
export function Paged<T>({ label, items, of, pagerClassName, children }: PagedProps<T>) {
  const { rows, top, pager } = usePages(items, of);
  return (
    <div ref={top} className="flex min-w-0 scroll-mt-4 flex-col gap-4">
      {children(rows)}
      {pager.pages > 1 && (
        <div className={pagerClassName}>
          <Pagination label={label} {...pager} />
        </div>
      )}
    </div>
  );
}
