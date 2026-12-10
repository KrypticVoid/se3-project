import {
  addDays,
  addMonths,
  dayOfMonth,
  endOfMonth,
  formatDay,
  formatMonthShort,
  inRange,
  monthKey,
  monthsBetween,
  startOfMonth,
  weekday,
  type DateRange,
  type IsoDate,
} from '~/lib/dates'
import type { Granularity, PeriodWindow } from '../periods'
import type { Transaction } from '../schema'
import { isSpend, spendOf, sum } from './shared'
import type { DashboardTransaction, SeriesBucket, TrendPoint } from './types'

// Spending over time: the chart's steps, and the twelve-month trend.

/** The steps of a chart range: days, Monday-start weeks clipped to the range, or months. */
export function bucketsFor(range: DateRange, granularity: Granularity, asOf: IsoDate): SeriesBucket[] {
  const buckets: SeriesBucket[] = []
  const bucket = (key: string, label: string, from: IsoDate, to: IsoDate): SeriesBucket => ({
    key,
    label,
    from,
    to,
    spent: 0,
    count: 0,
    future: from > asOf,
    total: null,
    previous: null,
  })

  if (granularity === 'day') {
    for (let day = range.from; day <= range.to; day = addDays(day, 1)) buckets.push(bucket(day, String(dayOfMonth(day)), day, day))
  } else if (granularity === 'week') {
    let start = addDays(range.from, -weekday(range.from))
    while (start <= range.to) {
      const from = start < range.from ? range.from : start
      const end = addDays(start, 6)
      buckets.push(bucket(from, formatDay(from), from, end > range.to ? range.to : end))
      start = addDays(start, 7)
    }
  } else {
    for (const month of monthsBetween(range.from, range.to)) {
      const from = `${month}-01`
      buckets.push(bucket(month, formatMonthShort(month), from, endOfMonth(from)))
    }
  }
  return buckets
}

/** Adds each spend to its step and returns the running total at the end of every step. */
export function fill(buckets: SeriesBucket[], spends: Transaction[]) {
  for (const transaction of spends) {
    const bucket = buckets.find((candidate) => transaction.date >= candidate.from && transaction.date <= candidate.to)
    if (bucket) {
      bucket.spent += spendOf(transaction)
      bucket.count += 1
    }
  }
  let running = 0
  return buckets.map((bucket) => (running += bucket.spent))
}

/** Month-to-date compares with all of last month, so the days to come show where it ended. */
export function buildSeries(window: PeriodWindow, asOf: IsoDate, transactions: Transaction[], comparable: boolean) {
  const spends = transactions.filter(isSpend)
  const within = (range: DateRange) => spends.filter((transaction) => inRange(transaction.date, range))

  const buckets = bucketsFor(window.chart, window.granularity, asOf)
  const totals = fill(buckets, within(window.range))

  // Day-by-day periods are single months: compare with the whole month before.
  const previousRange =
    window.granularity === 'day' ? { from: window.previous.from, to: endOfMonth(window.previous.from) } : window.previous
  const before = bucketsFor(previousRange, window.granularity, previousRange.to)
  const previousTotals = comparable ? fill(before, within(previousRange)) : []

  return buckets.map((bucket, i) => ({
    ...bucket,
    total: bucket.future ? null : (totals[i] ?? null),
    previous: previousTotals[i] ?? null,
  }))
}

export function buildTrend(transactions: DashboardTransaction[], asOf: IsoDate): TrendPoint[] {
  const months = monthsBetween(startOfMonth(addMonths(asOf, -11)), asOf)
  return months.map((month) => ({
    month,
    label: formatMonthShort(month),
    spent: sum(transactions.filter((transaction) => isSpend(transaction) && monthKey(transaction.date) === month).map(spendOf)),
    partial: month === monthKey(asOf),
  }))
}
