/** Never fewer than `min`: on a very short screen, a few rows that scroll beat a page of one. */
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

/** `page` is clamped into range; `first` is inclusive and `last` exclusive. */
export function pageWindow(total: number, size: number, page: number) {
  const perPage = Math.max(1, Math.floor(size))
  const pages = Math.max(1, Math.ceil(total / perPage))
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages)
  const first = (current - 1) * perPage
  return { pages, current, first, last: Math.min(total, first + perPage) }
}
