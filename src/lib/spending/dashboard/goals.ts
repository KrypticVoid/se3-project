import { addDays, addMonths, daysBetween, monthKey, type IsoDate } from '~/lib/dates'
import { roundCents, roundUpCents } from '~/lib/money'
import { isSpendingCategory } from '../categories'
import { debtInterest } from '../interest'
import type { Goal, GoalLinks, Goals, Transaction } from '../schema'
import { isIncome, isSpend, sum } from './shared'
import type { DashboardTransaction, GoalPoint, GoalRow, GoalStatus } from './types'

// Goals: what moves them, their pace and when they'll be reached.

/** The debt goal that counts this by itself, as it follows its account. Only for non-goal entries. */
export function followingGoal(
  transaction: Pick<Transaction, 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'>,
  goals: readonly Goal[],
): Goal | undefined {
  if (transaction.goalId !== undefined) return undefined
  return goals.find((goal) => goal.kind === 'debt' && goal.accountId !== undefined && goalEffect(transaction, goal) !== 0)
}

/** Two sides of one move between the customer's accounts: same size, opposite ways, days apart. */
export const mirrors = (
  a: Pick<Transaction, 'id' | 'accountId' | 'amount' | 'date'>,
  b: Pick<Transaction, 'id' | 'accountId' | 'amount' | 'date'>,
) =>
  a.id !== b.id &&
  a.accountId !== b.accountId &&
  a.amount === -b.amount &&
  Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 3 * 86_400_000

// If two devices linked both sides of a move, only the earlier counts, so one transfer never counts twice.
export function acceptedGoalLinks(
  transactions: readonly DashboardTransaction[],
  links: GoalLinks | undefined,
  goals: Goals,
): Map<string, Goal> {
  const accepted = new Map<string, Goal>()
  if (!links) return accepted
  const candidates = transactions
    .map((transaction) => ({ transaction, goal: linkedGoal(transaction, links, goals) }))
    .filter((candidate): candidate is { transaction: DashboardTransaction; goal: Goal } => candidate.goal !== undefined)
    .sort((a, b) => (a.transaction.date === b.transaction.date ? a.transaction.id.localeCompare(b.transaction.id) : a.transaction.date.localeCompare(b.transaction.date)))
  const bySize = new Map<number, DashboardTransaction[]>()
  for (const { transaction, goal } of candidates) {
    const size = Math.abs(transaction.amount)
    const same = bySize.get(size) ?? []
    if (same.some((other) => mirrors(other, transaction))) continue
    same.push(transaction)
    bySize.set(size, same)
    accepted.set(transaction.id, goal)
  }
  return accepted
}

export function linkedGoal(
  transaction: Pick<Transaction, 'id' | 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'>,
  links: GoalLinks | undefined,
  goals: readonly Goal[],
): Goal | undefined {
  const goalId = links?.[transaction.id]
  if (!goalId || transaction.goalId !== undefined) return undefined
  const goal = goals.find((candidate) => candidate.id === goalId)
  if (!goal) return undefined
  const follower = followingGoal(transaction, goals)
  if (follower && !(follower.id === goal.id && transaction.amount > 0)) return undefined
  return goal
}

/** Linked money out becomes savings or debt, as moving money into a goal isn't spending. */
export function withGoalLink<T extends DashboardTransaction>(transaction: T, goal: Pick<Goal, 'id' | 'kind'>): T {
  const moved = transaction.amount < 0 && isSpendingCategory(transaction.category)
  return { ...transaction, goalId: goal.id, goalLinked: true, ...(moved ? { category: goal.kind === 'save' ? 'savings' : 'debt' } : {}) }
}

// Cents of progress, negative for a step back; a linked transaction moves only its own goal, by its full size.
export function goalEffect(
  transaction: Pick<Transaction, 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'> & { goalLinked?: boolean },
  goal: Goal,
): number {
  if (transaction.goalLinked) return transaction.goalId === goal.id ? Math.abs(transaction.amount) : 0
  if (goal.kind === 'save') {
    if (transaction.goalId !== goal.id) return 0
    if (transaction.category === 'savings') return -transaction.amount
    if (isIncome(transaction)) return transaction.amount
    return 0
  }
  // "Owed right now" covers bank charges until set-up; later ones count, as do ones added from that day.
  const sinceStart = transaction.date > goal.createdAt || (transaction.source === 'manual' && transaction.date === goal.createdAt)
  const linkedAccount =
    transaction.goalId === undefined && goal.accountId !== undefined && transaction.accountId === goal.accountId && sinceStart
  if (transaction.goalId !== goal.id && !linkedAccount) return 0
  if (transaction.category === 'debt') return -transaction.amount
  if (isSpend(transaction)) return transaction.amount
  return 0
}

/** The average month, for turning a daily rate into a monthly one and back. */
export const DAYS_PER_MONTH = 30.44
/** A goal's pace looks back this many months at most, so an old burst doesn't speak for today. */
export const PACE_MONTHS = 3
/** Under two weeks of history says too little to project from. */
export const MIN_PACE_DAYS = 14
/** Further out than ten years isn't a date anyone plans by. */
export const MAX_PROJECTION_DAYS = 3653

/** Recent pace, the date it gets there at that pace, and for a finished goal the day it did. */
export function goalPace(goal: Goal, moves: { date: IsoDate; effect: number }[], remaining: number, asOf: IsoDate) {
  const sorted = [...moves].sort((a, b) => a.date.localeCompare(b.date))
  const first = sorted[0]
  const since = first && first.date < goal.createdAt ? first.date : goal.createdAt

  const lookback = addDays(addMonths(asOf, -PACE_MONTHS), 1)
  const from = since > lookback ? since : lookback
  const span = daysBetween(from, asOf)
  const moved = sum(sorted.filter((move) => move.date >= from).map((move) => move.effect))
  const pace = span >= MIN_PACE_DAYS ? roundCents((moved / span) * DAYS_PER_MONTH) : null

  let projectedDate: IsoDate | null = null
  if (remaining > 0 && pace !== null && pace > 0) {
    const days = Math.ceil((remaining / pace) * DAYS_PER_MONTH)
    if (days <= MAX_PROJECTION_DAYS) projectedDate = addDays(asOf, days)
  }

  // Replayed in date order: the last time it crossed the line is when it got there.
  let reachedOn: IsoDate | null = null
  if (remaining <= 0) {
    const reached = (level: number) => (goal.kind === 'save' ? goal.startAmount + level >= goal.target : goal.target - level <= 0)
    let level = 0
    let wasReached = reached(0)
    reachedOn = wasReached ? since : null
    for (const move of sorted) {
      level += move.effect
      const now = reached(level)
      if (now && !wasReached) reachedOn = move.date
      wasReached = now
    }
    reachedOn ??= since
  }
  return { since, pace, projectedDate, reachedOn }
}

/** The goal's level after each day's moves: never below nothing, and a debt never paid off past its total. */
export function goalHistory(goal: Goal, moves: { date: IsoDate; effect: number }[]): GoalPoint[] {
  const level = (moved: number) => (goal.kind === 'save' ? Math.max(0, goal.startAmount + moved) : Math.max(0, Math.min(goal.target, moved)))
  const history: GoalPoint[] = []
  let moved = 0
  for (const move of [...moves].sort((a, b) => a.date.localeCompare(b.date))) {
    moved += move.effect
    const last = history.at(-1)
    if (last?.date === move.date) {
      last.level = level(moved)
      last.moves += 1
    } else history.push({ date: move.date, level: level(moved), moves: 1 })
  }
  return history
}

export function buildGoals(transactions: DashboardTransaction[], goals: Goals, asOf: IsoDate): GoalRow[] {
  const month = monthKey(asOf)
  return goals.map((goal) => {
    let moved = 0
    let thisMonth = 0
    let lastActivity: IsoDate | null = null
    const moves: { date: IsoDate; effect: number }[] = []
    for (const transaction of transactions) {
      const effect = goalEffect(transaction, goal)
      if (!effect) continue
      moved += effect
      moves.push({ date: transaction.date, effect })
      if (monthKey(transaction.date) === month) thisMonth += effect
      if (!lastActivity || transaction.date > lastActivity) lastActivity = transaction.date
    }

    const saving = goal.kind === 'save'
    const current = saving ? Math.max(0, goal.startAmount + moved) : Math.max(0, goal.target - moved)
    const progress = saving ? Math.min(1, current / goal.target) : Math.min(1, Math.max(0, 1 - current / goal.target))
    const remaining = saving ? Math.max(0, goal.target - current) : current

    let status: GoalStatus = remaining <= 0 ? 'done' : 'open'
    let monthlyNeeded: number | null = null
    if (goal.dueDate && remaining > 0) {
      const monthsLeft = Math.max(1, Math.round(daysBetween(asOf, goal.dueDate) / 30.44))
      monthlyNeeded = roundUpCents(remaining / monthsLeft, 100)
      // Where an even pace from the start date would be by now.
      const span = daysBetween(goal.createdAt, goal.dueDate)
      const elapsed = Math.min(1, Math.max(0, daysBetween(goal.createdAt, asOf) / Math.max(span, 1)))
      const startedAt = saving ? goal.startAmount / goal.target : 0
      const expected = startedAt + (1 - startedAt) * elapsed
      status = asOf > goal.dueDate || progress + 0.05 < expected ? 'behind' : 'on-track'
    }
    const paced = goalPace(goal, moves, remaining, asOf)
    const interest = debtInterest(goal, remaining, paced.pace, asOf)
    // With interest, clearing by the date takes more than the balance split evenly.
    if (interest?.toClearByDue) monthlyNeeded = interest.toClearByDue
    return { goal, current, progress, remaining, thisMonth, monthlyNeeded, status, lastActivity, ...paced, interest, history: goalHistory(goal, moves) }
  })
}
