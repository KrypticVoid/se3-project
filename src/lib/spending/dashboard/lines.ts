import { addDays, endOfMonth, inRange, type DateRange, type IsoDate } from '~/lib/dates'
import { FOOD_CATEGORIES, SPENDING_CATEGORIES, type SpendingCategory } from '../categories'
import { categoryLine, type LineId } from '../chart-lines'
import type { PeriodWindow } from '../periods'
import type { Goal, Goals, Transaction } from '../schema'
import { goalEffect } from './goals'
import { bucketsFor } from './series'
import { isIncome, isSpend, spendOf } from './shared'
import type { ChartLine, ChartLines, SeriesBucket } from './types'

// The overview chart's lines: running totals per category, balances and goals.

/* ----------------------------------------------------------- chart lines */

/** The step a date falls in, or -1. Steps are sorted and disjoint, so a binary search works. */
export function stepIndex(buckets: Pick<SeriesBucket, 'from' | 'to'>[], date: IsoDate) {
  let low = 0
  let high = buckets.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const bucket = buckets[mid]
    if (!bucket) return -1
    if (date < bucket.from) high = mid - 1
    else if (date > bucket.to) low = mid + 1
    else return mid
  }
  return -1
}

export type Tally = { steps: number[]; counts: number[] }

/** Every running-total line's step amounts, in one pass over the transactions in `range`. */
export function tallyTotals(buckets: Pick<SeriesBucket, 'from' | 'to'>[], transactions: Transaction[], range: DateRange, saveGoals: Goal[]) {
  const tallies = new Map<LineId, Tally>()
  const add = (id: LineId, i: number, amount: number, counted: boolean) => {
    let tally = tallies.get(id)
    if (!tally) {
      tally = { steps: buckets.map(() => 0), counts: buckets.map(() => 0) }
      tallies.set(id, tally)
    }
    tally.steps[i] = (tally.steps[i] ?? 0) + amount
    if (counted) tally.counts[i] = (tally.counts[i] ?? 0) + 1
  }
  for (const transaction of transactions) {
    if (!inRange(transaction.date, range)) continue
    const i = stepIndex(buckets, transaction.date)
    if (i < 0) continue
    if (isSpend(transaction)) {
      const category = transaction.category as SpendingCategory
      add('spent', i, spendOf(transaction), true)
      add(categoryLine(category), i, spendOf(transaction), true)
      if (FOOD_CATEGORIES.includes(category)) add('food', i, spendOf(transaction), true)
      add('left', i, transaction.amount, false)
    } else if (isIncome(transaction)) {
      add('in', i, transaction.amount, true)
      add('left', i, transaction.amount, false)
    }
    // Paying debt off is a negative amount; borrowing more takes the line back down.
    if (transaction.category === 'debt') add('paid-debt', i, -transaction.amount, false)
    for (const goal of saveGoals) {
      const effect = goalEffect(transaction, goal)
      if (effect) add('saved-in', i, effect, false)
    }
  }
  return tallies
}

export const running = (steps: number[]) => {
  let total = 0
  return steps.map((step) => (total += step))
}

/** By the goals list's rules: a goal counts from the day it was set up; a debt never goes below 0. */
export function buildBalance(
  kind: Goal['kind'],
  id: 'owed' | 'saved',
  goals: Goals,
  transactions: Transaction[],
  window: PeriodWindow,
  asOf: IsoDate,
  buckets: SeriesBucket[],
): ChartLine | undefined {
  const tracked = goals.filter((goal) => goal.kind === kind)
  if (!tracked.length) return undefined

  // Each goal's moves in date order, swept once as the dates move forward.
  const sweeps = tracked.map((goal) => ({
    goal,
    moves: transactions
      .flatMap((transaction) => {
        const effect = goalEffect(transaction, goal)
        return effect ? [{ date: transaction.date, effect }] : []
      })
      .sort((a, b) => a.date.localeCompare(b.date)),
    at: 0,
    moved: 0,
  }))
  const levelAt = (date: IsoDate) => {
    let level: number | null = null
    for (const sweep of sweeps) {
      // Every move up to this date that the sweep hasn't counted yet.
      for (let move = sweep.moves[sweep.at]; move && move.date <= date; move = sweep.moves[++sweep.at]) sweep.moved += move.effect
      if (sweep.goal.createdAt > date) continue
      const { goal, moved } = sweep
      level = (level ?? 0) + (kind === 'save' ? Math.max(0, goal.startAmount + moved) : Math.max(0, goal.target - moved))
    }
    return level
  }

  const start = levelAt(addDays(window.chart.from, -1))
  const values = buckets.map((bucket) => (bucket.future ? null : levelAt(bucket.to < asOf ? bucket.to : asOf)))
  const joins = tracked
    .filter((goal) => inRange(goal.createdAt, window.chart))
    .map((goal) => ({ index: stepIndex(buckets, goal.createdAt), name: goal.name }))
    .filter((join) => join.index >= 0 && values[join.index] !== null)
    .sort((a, b) => a.index - b.index)
  const since = tracked.map((goal) => goal.createdAt).sort()[0] ?? null
  return { id, kind: 'balance', start, values, previous: null, steps: null, counts: null, joins, since }
}

/** Built from the same recategorised transactions as everything else, so the lines always agree. */
export function buildLines(
  window: PeriodWindow,
  asOf: IsoDate,
  transactions: Transaction[],
  goals: Goals,
  comparable: boolean,
  buckets: SeriesBucket[],
): ChartLines {
  const saveGoals = goals.filter((goal) => goal.kind === 'save')
  const debtGoals = goals.filter((goal) => goal.kind === 'debt')
  const now = tallyTotals(buckets, transactions, window.range, saveGoals)

  const previousRange =
    window.granularity === 'day' ? { from: window.previous.from, to: endOfMonth(window.previous.from) } : window.previous
  const beforeBuckets = bucketsFor(previousRange, window.granularity, previousRange.to)
  const before = tallyTotals(beforeBuckets, transactions, previousRange, saveGoals)

  const total = (id: LineId, counted: boolean): ChartLine => {
    const steps = now.get(id)?.steps ?? buckets.map(() => 0)
    const sums = running(steps)
    // The period before has its own step count (30 days against 31); past its end there's no partner.
    const previousSums = running(before.get(id)?.steps ?? beforeBuckets.map(() => 0))
    return {
      id,
      kind: 'total',
      start: 0,
      values: buckets.map((bucket, i) => (bucket.future ? null : (sums[i] ?? null))),
      previous: comparable ? buckets.map((_, i) => previousSums[i] ?? null) : null,
      steps,
      counts: counted ? (now.get(id)?.counts ?? buckets.map(() => 0)) : null,
      joins: [],
      since: null,
    }
  }
  const either = (id: LineId) => now.has(id) || before.has(id)

  const lines: ChartLines = { spent: total('spent', true) }
  if (either('food')) lines.food = total('food', true)
  if (either('in')) lines.in = total('in', true)
  // Without money in, "left over" would only mirror spending below zero.
  if (now.has('in')) lines.left = total('left', false)
  if (debtGoals.length || either('paid-debt')) lines['paid-debt'] = total('paid-debt', false)
  if (saveGoals.length) lines['saved-in'] = total('saved-in', false)
  for (const category of SPENDING_CATEGORIES) {
    const id = categoryLine(category)
    if (either(id)) lines[id] = total(id, true)
  }
  const owed = buildBalance('debt', 'owed', goals, transactions, window, asOf, buckets)
  if (owed) lines.owed = owed
  const saved = buildBalance('save', 'saved', goals, transactions, window, asOf, buckets)
  if (saved) lines.saved = saved
  return lines
}
