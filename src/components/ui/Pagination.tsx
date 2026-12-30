import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { pageSlots } from "./pageSlots";

export interface PaginationProps {
  /** Names the control for screen readers: "Member pages". */
  label: string;
  /** From 1. */
  page: number;
  pages: number;
  perPage: number;
  total: number;
  onPage: (page: number) => void;
}

const SLOT = "grid h-9 min-w-9 place-items-center rounded-sm border-0 bg-transparent px-2 text-sm tabular-nums";
const PRESSABLE = "cursor-pointer text-text-tertiary hover:bg-surface-tertiary hover:text-text disabled:cursor-default disabled:bg-transparent disabled:text-text-faint";

/** Which part of a long list is on screen, and the way to the rest of it. */
export function Pagination({ label, page, pages, perPage, total, onPage }: PaginationProps) {
  const first = (page - 1) * perPage + 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="m-0 text-sm tabular-nums text-text-tertiary">
        {first.toLocaleString()}–{Math.min(total, page * perPage).toLocaleString()} of {total.toLocaleString()}
      </p>
      {pages > 1 && (
        <nav aria-label={label} className="flex items-center gap-0.5">
          <Button variant="plain" type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${SLOT} ${PRESSABLE}`}>
            <ChevronLeft size={16} aria-hidden="true" />
          </Button>
          <span className="px-2 text-sm tabular-nums text-text-tertiary sm:hidden">
            {page} / {pages}
          </span>
          {pageSlots(page, pages).map((slot, i) =>
            slot === null ? (
              <span key={`gap-${i}`} aria-hidden="true" className={`${SLOT} text-text-muted max-sm:hidden`}>
                …
              </span>
            ) : (
              <Button
                key={slot}
                variant="plain"
                type="button"
                aria-label={`Page ${slot}`}
                aria-current={slot === page ? "page" : undefined}
                onClick={() => onPage(slot)}
                className={`${SLOT} max-sm:hidden ${slot === page ? "bg-surface-tertiary font-semibold text-text" : PRESSABLE}`}
              >
                {slot.toLocaleString()}
              </Button>
            ),
          )}
          <Button variant="plain" type="button" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${SLOT} ${PRESSABLE}`}>
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  );
}
