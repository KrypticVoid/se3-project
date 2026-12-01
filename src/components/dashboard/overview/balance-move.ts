import { addDays, formatDay } from '~/lib/dates'
import { formatMoneyWholeOrCents } from '~/lib/money'
import type { ChartLine, Dashboard } from '~/lib/spending/insights'

/** "R 2 660 less since 31 Oct": how a lone balance moved across the chart. */
export function balanceMove(line: ChartLine, d: Dashboard) {
  const first = line.values.findIndex((v) => v !== null)
  const last = line.values.findLastIndex((v) => v !== null)
  const base = line.start ?? line.values[first] ?? null
  const now = line.values[last] ?? null
  // Tracking began at the last step: nothing has moved yet.
  if (base === null || now === null || (line.start === null && first === last)) return null
  const since = line.start !== null ? addDays(d.window.chart.from, -1) : (line.since ?? d.series.buckets[first]?.to)
  if (since === undefined) return null
  const day = formatDay(since)
  const change = now - base
  if (change === 0) return `no change since ${day}`
  return `${formatMoneyWholeOrCents(Math.abs(change))} ${change < 0 ? 'less' : 'more'} since ${day}`
}
