/**
 * Lists that fit the screen. On phones a list is shown a page at a time, and
 * a page holds exactly as many rows as the room under its header leaves, so
 * nothing scrolls: neither the page nor the list. These are the sums.
 */

/**
 * How many rows of `rowHeight` px fit in `available` px, with a `gap` (a
 * hairline divider, say) between neighbours. Never fewer than `min`: on a very
 * short screen a few rows that scroll beat a page of one.
 */
export function rowsThatFit(available: number, rowHeight: number, min = 3, gap = 0): number {
  if (!(rowHeight > 0) || !Number.isFinite(available)) return min
  const fit = Math.floor((Math.max(0, available) + gap) / (rowHeight + gap))
  return Math.max(min, fit)
}

/** The page (from 1) that holds row `index` (from 0) when each page holds `size` rows. */
export function pageForFirstRow(index: number, size: number): number {
  if (!(size >= 1)) return 1
  return Math.floor(Math.max(0, index) / Math.floor(size)) + 1
}

/** Pages of `size` rows over `total` rows, with the asked-for `page` kept inside them. */
export function pageWindow(total: number, size: number, page: number) {
  const perPage = Math.max(1, Math.floor(size))
  const pages = Math.max(1, Math.ceil(total / perPage))
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages)
  const first = (current - 1) * perPage
  return { pages, current, first, last: Math.min(total, first + perPage) }
}
