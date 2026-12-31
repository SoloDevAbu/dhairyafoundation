/** One slot in a numbered pager: a page number or a gap ("…"). */
export type PageSlot = number | "ellipsis"

/**
 * Page numbers to show around `current`: always the first and last page, the
 * current page with `siblings` on each side, and "…" for the gaps. Keeps the
 * same number of slots wherever the current page is, so the pager does not
 * jump around.
 *
 * `pageRange(5, 10)` → `[1, "ellipsis", 4, 5, 6, "ellipsis", 10]`
 */
export function pageRange(
  current: number,
  last: number,
  siblings = 1
): PageSlot[] {
  const total = Math.max(1, Math.floor(last))
  const page = Math.min(Math.max(1, Math.floor(current)), total)
  // first + last + current + siblings on both sides + two gaps
  const slots = siblings * 2 + 5

  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i)

  if (total <= slots) return range(1, total)

  const left = Math.max(page - siblings, 1)
  const right = Math.min(page + siblings, total)
  const showLeftGap = left > 3
  const showRightGap = right < total - 2

  if (!showLeftGap) {
    return [...range(1, slots - 2), "ellipsis", total]
  }
  if (!showRightGap) {
    return [1, "ellipsis", ...range(total - (slots - 3), total)]
  }
  return [1, "ellipsis", ...range(left, right), "ellipsis", total]
}
