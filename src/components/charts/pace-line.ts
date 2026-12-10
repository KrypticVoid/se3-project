import { formatDayYear, formatRange } from '~/lib/dates'
import type { Slot } from '~/lib/spending/chart-lines'
import type { SeriesBucket } from '~/lib/spending/insights'
import type { Granularity } from '~/lib/spending/periods'

/** Series colours by slot (tokens in app.css). */
export const SLOT_COLORS: Record<Slot, string> = {
  0: 'var(--color-chart-line)',
  1: 'var(--color-chart-line-2)',
  2: 'var(--color-chart-line-3)',
}

export const CONTEXT_COLOR = 'var(--color-chart-context)'

/** A step on the x-axis: only its dates and label matter here. */
export type ChartStep = Pick<SeriesBucket, 'key' | 'label' | 'from' | 'to'>

/** One line on the chart, step for step with the buckets. */
export type PlotLine = {
  id: string
  /** In the tooltip and the screen-reader readout, e.g. "This month" or "Food". */
  name: string
  slot: Slot
  /** At the left edge (0 for running totals); null to start at the first value. */
  start: number | null
  /** At the end of each step; null where there's nothing to draw. */
  values: (number | null)[]
  /** What each step added, for "R 120 that day · 3 purchases" when it's the only line. */
  steps?: number[] | null
  counts?: number[] | null
  /** What one transaction on the line is; without it the per-step note is left out. */
  noun?: 'purchase' | 'payment' | 'deposit' | null
  /** Where something joined the line part-way (a goal set up mid-period). */
  joins?: { index: number; name: string }[]
  /** Values from the last actual point to the end of the window, drawn dashed at half strength. */
  projection?: { values: (number | null)[]; name?: string } | null
}

/** A grey dotted line to measure against, drawn only beside a single running total. */
export type Comparison = { name: string; values: (number | null)[]; start?: number }

/** A level the running total climbs towards (a goal's whole amount), labelled where it starts. */
export type Target = { value: number; label: string }

export function bucketLabel(bucket: Pick<SeriesBucket, 'from' | 'to'>, granularity: Granularity) {
  if (granularity === 'day') return formatDayYear(bucket.from)
  return formatRange({ from: bucket.from, to: bucket.to })
}
