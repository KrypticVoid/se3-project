import {
  addMonths,
  endOfMonth,
  formatRange,
  monthsBetween,
  startOfMonth,
  type DateRange,
  type IsoDate,
  type MonthKey,
} from '~/lib/dates'
import type { Period } from './schema'

export type Granularity = 'day' | 'week' | 'month'

export const PERIOD_OPTIONS: { id: Period; label: string; short: string }[] = [
  { id: 'this-month', label: 'This month', short: 'This month' },
  { id: 'last-month', label: 'Last month', short: 'Last month' },
  { id: '3m', label: 'Last 3 months', short: '3 months' },
  { id: '6m', label: 'Last 6 months', short: '6 months' },
  { id: '12m', label: 'Last 12 months', short: '12 months' },
]

export const DEFAULT_PERIOD: Period = 'this-month'

/**
 * How much history the device keeps (and syncs), counting the current month:
 * 24 full months so "last 12 months" can be compared with the 12 before, plus this one.
 */
export const HISTORY_MONTHS = 25

export type PeriodWindow = {
  /** The period being reported on. */
  range: DateRange
  /** The same length of time just before it, for comparisons. */
  previous: DateRange
  /** What the spending chart spans: the whole month for month-to-date, so the empty days show. */
  chart: DateRange
  granularity: Granularity
  label: string
  previousLabel: string
}

/**
 * Month-to-date compares with the same days of last month. Multi-month periods
 * use whole months only, ending with last month, so every bar is complete.
 */
export function periodWindow(period: Period, asOf: IsoDate): PeriodWindow {
  switch (period) {
    case 'this-month': {
      const range = { from: startOfMonth(asOf), to: asOf }
      const lastMonthSameDay = addMonths(asOf, -1)
      const previous = { from: startOfMonth(lastMonthSameDay), to: lastMonthSameDay }
      return {
        range,
        previous,
        chart: { from: range.from, to: endOfMonth(asOf) },
        granularity: 'day',
        label: formatRange(range),
        previousLabel: 'the same days last month',
      }
    }
    case 'last-month': {
      const lastMonth = addMonths(asOf, -1)
      const range = { from: startOfMonth(lastMonth), to: endOfMonth(lastMonth) }
      const before = addMonths(asOf, -2)
      const previous = { from: startOfMonth(before), to: endOfMonth(before) }
      return {
        range,
        previous,
        chart: range,
        granularity: 'day',
        label: formatRange(range),
        previousLabel: formatRange(previous),
      }
    }
    case '3m':
    case '6m':
    case '12m': {
      const months = Number(period.slice(0, -1))
      const range = { from: startOfMonth(addMonths(asOf, -months)), to: endOfMonth(addMonths(asOf, -1)) }
      const previous = {
        from: startOfMonth(addMonths(asOf, -2 * months)),
        to: endOfMonth(addMonths(asOf, -months - 1)),
      }
      return {
        range,
        previous,
        chart: range,
        granularity: months === 3 ? 'week' : 'month',
        label: formatRange(range),
        previousLabel: formatRange(previous),
      }
    }
  }
}

/** First day of the history the device keeps. */
export const historyStart = (asOf: IsoDate) => startOfMonth(addMonths(asOf, -(HISTORY_MONTHS - 1)))

/**
 * Months the server needs to build a period's dashboard: the period, the one
 * before it, and the last 12 months (for the trend line, budgets and recurring
 * payments), whichever reaches further back.
 */
export function monthsNeeded(period: Period, asOf: IsoDate): MonthKey[] {
  const { previous } = periodWindow(period, asOf)
  const trendStart = startOfMonth(addMonths(asOf, -11))
  const from = previous.from < trendStart ? previous.from : trendStart
  return monthsBetween(from, asOf)
}
