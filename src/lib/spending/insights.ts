// The dashboard's numbers, built in the browser from ./dashboard/*; the rest of the app imports them from here.
import { daysBetween, inRange, type DateRange } from '~/lib/dates'
import { roundCents } from '~/lib/money'
import { buildCategories, buildMerchantIndex, buildMerchants, detectRecurring } from './dashboard/breakdown'
import { buildBudgets } from './dashboard/budgets'
import { acceptedGoalLinks, buildGoals, withGoalLink } from './dashboard/goals'
import { buildLines } from './dashboard/lines'
import { buildInsights } from './dashboard/notes'
import { buildSeries, buildTrend } from './dashboard/series'
import { delta, isIncome, isSpend, spendOf, sum } from './dashboard/shared'
import type { Dashboard, DashboardInput, DashboardTransaction } from './dashboard/types'
import { periodWindow } from './periods'
import { safeToSpend } from './safe-to-spend'
import type { GoalLinks } from './schema'

export type {
  BudgetDay,
  BudgetRow,
  BudgetStatus,
  CancelledPayment,
  CategoryRow,
  ChartLine,
  ChartLines,
  Dashboard,
  DashboardInput,
  DashboardTransaction,
  Delta,
  GoalRow,
  GoalStatus,
  Insight,
  InsightTone,
  MerchantRow,
  RecurringPayment,
  SeriesBucket,
  TrendPoint,
} from './dashboard/types'
export { budgetName, budgetWindow, countsToward } from './dashboard/budgets'
export { followingGoal, goalEffect, linkedGoal, mirrors, withGoalLink } from './dashboard/goals'

export function buildDashboard(input: DashboardInput): Dashboard {
  const { period, asOf } = input
  const window = periodWindow(period, asOf)
  const comparable = window.previous.from >= input.historyFrom

  const shown: DashboardTransaction[] = input.transactions
    .filter((transaction) => transaction.date <= asOf)
    .map((transaction) => {
      const override = transaction.amount < 0 ? input.overrides[transaction.id] : undefined
      return override && override !== transaction.category
        ? { ...transaction, category: override, bankCategory: transaction.category, recategorized: true }
        : { ...transaction, bankCategory: transaction.category, recategorized: false }
    })
  // Goal links next, so every goal, budget and line below sees the transaction as it counts.
  const accepted = acceptedGoalLinks(shown, input.goalLinks, input.goals)
  const goalLinks: GoalLinks = {}
  const transactions: DashboardTransaction[] = shown
    .map((transaction) => {
      const linked = accepted.get(transaction.id)
      if (!linked) return transaction
      goalLinks[transaction.id] = linked.id
      return withGoalLink(transaction, linked)
    })
    .sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date)))

  const within = (range: DateRange) => transactions.filter((transaction) => inRange(transaction.date, range))
  const current = within(window.range)
  const previous = within(window.previous)
  const currentSpends = current.filter(isSpend)
  const previousSpends = previous.filter(isSpend)

  const spent = sum(currentSpends.map(spendOf))
  const previousSpent = sum(previousSpends.map(spendOf))
  const income = sum(current.filter(isIncome).map((transaction) => transaction.amount))
  const previousIncome = sum(previous.filter(isIncome).map((transaction) => transaction.amount))
  const days = daysBetween(window.range.from, window.range.to)
  const previousDays = daysBetween(window.previous.from, window.previous.to)

  const totals = {
    spent: delta(spent, previousSpent, comparable),
    income: delta(income, previousIncome, comparable),
    dailyAverage: delta(roundCents(spent / days), roundCents(previousSpent / previousDays), comparable),
    purchases: delta(currentSpends.length, previousSpends.length, comparable),
  }

  const recurring = detectRecurring(transactions, asOf)
  const recurringIds = new Set(recurring.chargeIds)
  const dayToDay = currentSpends.filter((transaction) => !recurringIds.has(transaction.id))
  const buckets = buildSeries(window, asOf, transactions, comparable)
  const series = {
    granularity: window.granularity,
    buckets,
    recurring: sum(currentSpends.filter((transaction) => recurringIds.has(transaction.id)).map(spendOf)),
    lines: buildLines(window, asOf, transactions, input.goals, comparable, buckets),
  }
  const categories = buildCategories(currentSpends, previousSpends, spent, comparable)
  // Debit orders already have their own list; merchants is about where purchases happen.
  const merchants = buildMerchants(dayToDay)
  const budgets = buildBudgets(transactions, input.budgets, asOf, recurringIds, input.historyFrom)
  const goals = buildGoals(transactions, input.goals, asOf)
  const trend = buildTrend(transactions, asOf)
  const safe = safeToSpend(input.accounts, recurring.payments, transactions, asOf)

  const dashboard: Dashboard = {
    period,
    asOf,
    window,
    comparable,
    totals,
    series,
    categories,
    merchants,
    recurring: { payments: recurring.payments, monthlyTotal: recurring.monthlyTotal, cancelled: recurring.cancelled },
    budgets,
    goals,
    safeToSpend: safe,
    trend,
    insights: [],
    transactions: current,
    recent: transactions.slice(0, 40),
    merchantIndex: buildMerchantIndex(transactions),
    accounts: input.accounts,
    statements: [...(input.statements ?? [])].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    empty: transactions.length === 0,
    hidden: input.hidden ?? [],
    goalLinks,
    allTransactions: transactions,
  }
  dashboard.insights = buildInsights(dashboard, currentSpends)
  return dashboard
}
