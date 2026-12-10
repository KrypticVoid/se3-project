import {
  addMonths,
  dayOfMonth,
  daysBetween,
  daysInMonth,
  endOfMonth,
  formatRange,
  inRange,
  monthKey,
  monthsBetween,
  startOfMonth,
  toDate,
  type DateRange,
  type IsoDate,
} from '~/lib/dates'
import { roundCents, roundDownCents, roundUpCents } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '../categories'
import type { Budget, Budgets, Transaction } from '../schema'
import { R100, isSpend, spendOf, sum } from './shared'
import type { BudgetDay, BudgetRow, BudgetStatus, DashboardTransaction } from './types'

// Budgets: their windows, what counts towards them, and how each is doing.

export const budgetName = (budget: Budget) => budget.name || (budget.category ? CATEGORY_LABELS[budget.category] : messages.plan_budget_name_fallback())

export function budgetWindow(budget: Budget, asOf: IsoDate): DateRange {
  return budget.period.kind === 'monthly'
    ? { from: startOfMonth(asOf), to: endOfMonth(asOf) }
    : { from: budget.period.from, to: budget.period.to }
}

export function countsToward(transaction: Pick<Transaction, 'amount' | 'category' | 'budgetId'>, budget: Budget) {
  return isSpend(transaction) && (transaction.budgetId === budget.id || (budget.category !== null && transaction.category === budget.category))
}

export function topMerchantsOf(spends: Transaction[]) {
  const totals = new Map<string, number>()
  for (const transaction of spends) totals.set(transaction.merchant, (totals.get(transaction.merchant) ?? 0) + spendOf(transaction))
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([merchant, spent]) => ({ merchant, spent }))
}

export function buildBudgets(
  transactions: DashboardTransaction[],
  budgets: Budgets,
  asOf: IsoDate,
  recurringIds: Set<string>,
  historyFrom: IsoDate,
) {
  const month = monthKey(asOf)
  const date = toDate(asOf)
  const day = dayOfMonth(asOf)
  const length = daysInMonth(date.getUTCFullYear(), date.getUTCMonth())
  const lastMonthRange = { from: startOfMonth(addMonths(asOf, -1)), to: endOfMonth(addMonths(asOf, -1)) }
  // A month the device only holds part of would understate it.
  const lastMonthKnown = lastMonthRange.from >= historyFrom

  const monthSpent = Object.fromEntries(SPENDING_CATEGORIES.map((category) => [category, 0])) as Record<SpendingCategory, number>
  for (const transaction of transactions) {
    if (isSpend(transaction) && monthKey(transaction.date) === month) monthSpent[transaction.category as SpendingCategory] += spendOf(transaction)
  }

  const rows: BudgetRow[] = budgets.map((budget) => {
    const window = budgetWindow(budget, asOf)
    const phase = asOf < window.from ? 'upcoming' : asOf > window.to ? 'ended' : 'active'
    const counted = transactions.filter((transaction) => inRange(transaction.date, window) && countsToward(transaction, budget))
    const spent = sum(counted.map(spendOf))
    // Fixed charges (rent, subscriptions) are already in; only day-to-day spend is extrapolated.
    const variable = sum(counted.filter((transaction) => !recurringIds.has(transaction.id)).map(spendOf))
    const elapsed = phase === 'active' ? daysBetween(window.from, asOf) : 0
    const daysLeft = phase === 'active' ? daysBetween(asOf, window.to) - 1 : 0
    const projected = elapsed >= 3 ? spent + roundCents((variable / elapsed) * daysLeft) : spent
    const ratio = spent / budget.limit
    // "Near" means more spending is likely; a budget of fixed charges already paid is simply done.
    const stillSpending = phase === 'active' && variable > 0
    const status: BudgetStatus =
      spent > budget.limit
        ? 'over'
        : phase === 'active' && (projected > budget.limit || (ratio >= 0.9 && stillSpending))
          ? 'near'
          : 'ok'

    // Day by day up to today (the whole window once it's over), for the budget's pace chart.
    const shown = phase === 'upcoming' ? 0 : phase === 'ended' ? daysBetween(window.from, window.to) : elapsed
    const days: BudgetDay[] = Array.from({ length: shown }, () => ({ spent: 0, count: 0, fixed: 0 }))
    for (const transaction of counted) {
      const slot = days[daysBetween(window.from, transaction.date) - 1]
      if (!slot) continue
      slot.spent += spendOf(transaction)
      slot.count += 1
      if (recurringIds.has(transaction.id)) slot.fixed += spendOf(transaction)
    }
    const remaining = budget.limit - spent
    return {
      id: budget.id,
      name: budgetName(budget),
      category: budget.category,
      budget,
      window,
      phase,
      periodLabel: budget.period.kind === 'monthly' ? 'Every month' : formatRange(window),
      limit: budget.limit,
      spent,
      projected,
      ratio,
      remaining,
      daysLeft,
      status,
      days,
      windowDays: daysBetween(window.from, window.to),
      // Today counts, as today's buys are in `spent`. An allowance, so it rounds down.
      perDay: phase === 'active' && remaining > 0 ? roundDownCents(remaining / (daysLeft + 1)) : null,
      fixed: spent - variable,
      topMerchants: topMerchantsOf(counted),
      lastMonth:
        budget.period.kind === 'monthly' && lastMonthKnown
          ? sum(transactions.filter((transaction) => inRange(transaction.date, lastMonthRange) && countsToward(transaction, budget)).map(spendOf))
          : null,
    }
  })

  const lastThree = monthsBetween(startOfMonth(addMonths(asOf, -3)), endOfMonth(addMonths(asOf, -1)))
  const suggestions: Partial<Record<SpendingCategory, number>> = {}
  for (const category of SPENDING_CATEGORIES) {
    const total = sum(
      transactions
        .filter((transaction) => isSpend(transaction) && transaction.category === category && lastThree.includes(monthKey(transaction.date)))
        .map(spendOf),
    )
    if (total > 0) suggestions[category] = roundUpCents(total / lastThree.length, R100)
  }

  return { month, day, daysInMonth: length, rows, monthSpent, suggestions }
}
