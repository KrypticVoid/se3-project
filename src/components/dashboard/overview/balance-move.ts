import { addDays, formatDay } from '~/lib/dates'
import { formatMoneyWholeOrCents } from '~/lib/money'
import type { ChartLine, Dashboard } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'

/** "R 2 660 less since 31 Oct": how a lone balance moved across the chart. */
export function balanceMove(line: ChartLine, dashboard: Dashboard) {
  const first = line.values.findIndex((value) => value !== null)
  const last = line.values.findLastIndex((value) => value !== null)
  const base = line.start ?? line.values[first] ?? null
  const now = line.values[last] ?? null
  // Tracking began at the last step: nothing has moved yet.
  if (base === null || now === null || (line.start === null && first === last)) return null
  const since = line.start !== null ? addDays(dashboard.window.chart.from, -1) : (line.since ?? dashboard.series.buckets[first]?.to)
  if (since === undefined) return null
  const day = formatDay(since)
  const change = now - base
  if (change === 0) return messages.overview_balance_unchanged({ date: day })
  const amount = formatMoneyWholeOrCents(Math.abs(change))
  return change < 0 ? messages.overview_balance_down({ amount, date: day }) : messages.overview_balance_up({ amount, date: day })
}
