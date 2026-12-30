/**
 * The pages to offer: the first, the last and the ones around the current one, with `null` for a gap. Always seven
 * slots once there are more than seven pages, so the buttons stay put while paging.
 */
export function pageSlots(page: number, pages: number): (number | null)[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (pages <= 7) return range(1, pages);
  if (page <= 4) return [...range(1, 5), null, pages];
  if (page >= pages - 3) return [1, null, ...range(pages - 4, pages)];
  return [1, null, page - 1, page, page + 1, null, pages];
}
