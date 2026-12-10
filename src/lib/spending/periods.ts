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
import * as messages from '~/paraglide/messages.js'
import type { Period } from './schema'

export type Granularity = 'day' | 'week' | 'month'

// Getters, so each read gives the words in the current language.
export const PERIOD_OPTIONS: { id: Period; label: string; short: string }[] = [
  { id: 'this-month', get label() { return messages.period_this_month() }, get short() { return messages.period_this_month() } },
  { id: 'last-month', get label() { return messages.period_last_month() }, get short() { return messages.period_last_month() } },
  { id: '3m', get label() { return messages.period_last_months({ count: 3 }) }, get short() { return messages.period_months_short({ count: 3 }) } },
  { id: '6m', get label() { return messages.period_last_months({ count: 6 }) }, get short() { return messages.period_months_short({ count: 6 }) } },
  { id: '12m', get label() { return messages.period_last_months({ count: 12 }) }, get short() { return messages.period_months_short({ count: 12 }) } },
]

export const DEFAULT_PERIOD: Period = 'this-month'

/** Counting this month: enough for the last 12 months to be compared with the 12 before. */
export const HISTORY_MONTHS = 25

export type PeriodWindow = {
  range: DateRange
  /** The same length of time just before it, for comparisons. */
  previous: DateRange
  /** What the spending chart spans: the whole month for month-to-date, so the empty days show. */
  chart: DateRange
  granularity: Granularity
  label: string
  previousLabel: string
}

/** Periods that run to today (this month, the last 3, 6 or 12 months) compare with the same days before them. */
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
        previousLabel: messages.period_previous_same_days(),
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
      const range = { from: startOfMonth(addMonths(asOf, -(months - 1))), to: asOf }
      const previous = { from: startOfMonth(addMonths(asOf, -(2 * months - 1))), to: addMonths(asOf, -months) }
      return {
        range,
        previous,
        chart: { from: range.from, to: endOfMonth(asOf) },
        granularity: months === 3 ? 'week' : 'month',
        label: formatRange(range),
        previousLabel: formatRange(previous),
      }
    }
  }
}

/** First day of the history the device keeps. */
export const historyStart = (asOf: IsoDate) => startOfMonth(addMonths(asOf, -(HISTORY_MONTHS - 1)))

/** Covers the period, the one before it, and the last 12 months (trend, budgets, recurring). */
export function monthsNeeded(period: Period, asOf: IsoDate): MonthKey[] {
  const { previous } = periodWindow(period, asOf)
  const trendStart = startOfMonth(addMonths(asOf, -11))
  const from = previous.from < trendStart ? previous.from : trendStart
  return monthsBetween(from, asOf)
}
