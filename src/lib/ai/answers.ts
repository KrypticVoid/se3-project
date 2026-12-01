import { formatMonthYearShort, monthKey } from '~/lib/dates'
import { roundCents } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type Category } from '~/lib/spending/categories'
import type { BudgetStatus, Dashboard, DashboardTransaction, Delta, GoalRow, GoalStatus } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Account } from '~/lib/spending/schema'

/*
 * What Ask ORORA's read tools hand back to the model (see ./tools.ts): small,
 * plain summaries of the dashboard the browser has already worked out. Amounts
 * are rand (the app keeps cents), percentages are whole-ish numbers, and labels
 * are the ones on screen, so the model's answer matches what the customer sees.
 */

/** Cents to rand, rounded to the cent the bank way first (lib/money: half away from zero). */
const rand = (cents: number) => roundCents(cents) / 100
const randOrNull = (cents: number | null) => (cents === null ? null : rand(cents))
const percent = (ratio: number | null) => (ratio === null ? null : Math.round(ratio * 1000) / 10)
const label = (category: Category) => CATEGORY_LABELS[category]

function compared(delta: Delta, money = true) {
  const value = (n: number) => (money ? rand(n) : n)
  return { now: value(delta.current), before: delta.previous === null ? null : value(delta.previous), changePercent: percent(delta.change) }
}

export function spendingSummary(d: Dashboard) {
  return {
    period: PERIOD_OPTIONS.find((p) => p.id === d.period)?.label ?? d.period,
    dates: { from: d.window.range.from, to: d.window.range.to },
    comparedWith: d.comparable ? d.window.previousLabel : 'nothing (not enough history on this device)',
    today: d.asOf,
    totals: {
      spent: compared(d.totals.spent),
      income: compared(d.totals.income),
      dailyAverage: compared(d.totals.dailyAverage),
      purchases: compared(d.totals.purchases, false),
    },
    categories: d.categories
      .filter((c) => c.spent > 0)
      .map((c) => ({
        category: label(c.category),
        spent: rand(c.spent),
        sharePercent: percent(c.share),
        before: c.previous === null ? null : rand(c.previous),
        changePercent: percent(c.change),
        purchases: c.count,
      })),
    topMerchants: d.merchants.slice(0, 10).map((m) => ({ merchant: m.merchant, category: label(m.category), spent: rand(m.spent), purchases: m.count })),
    notesShownInTheApp: d.insights.map((i) => ({ tone: i.tone, title: i.title, detail: i.body })),
    lastTwelveMonths: d.trend.map((t) => ({ month: t.label, spent: rand(t.spent), ...(t.partial ? { monthSoFar: true } : {}) })),
  }
}

const BUDGET_STATUS: Record<BudgetStatus, string> = { ok: 'on track', near: 'close to the limit', over: 'over the limit' }
const GOAL_STATUS: Record<GoalStatus, string> = { done: 'reached', 'on-track': 'on track', behind: 'behind', open: 'no due date' }

/**
 * When a goal gets there at the pace of the last three months, in the words the
 * Budgets & goals page uses (src/lib/spending/plan-words.ts): "Mar 2027", or
 * more than ten years away. Null when it's done, or not moving forward yet.
 */
function around(g: GoalRow): string | null {
  if (g.projectedDate) return formatMonthYearShort(monthKey(g.projectedDate))
  return g.remaining > 0 && g.pace !== null && g.pace > 0 ? 'more than ten years away' : null
}

export function budgetsAndGoals(d: Dashboard) {
  const b = d.budgets
  return {
    today: d.asOf,
    dayOfMonth: `${b.day} of ${b.daysInMonth}`,
    budgets: b.rows.map((r) => ({
      name: r.name,
      category: r.category ? label(r.category) : null,
      period: r.periodLabel,
      phase: r.phase,
      limit: rand(r.limit),
      spent: rand(r.spent),
      left: rand(r.remaining),
      projectedByTheEnd: rand(r.projected),
      daysLeft: r.daysLeft,
      /** What can go each day from today to the end, today included; null when it isn't running or nothing is left. */
      perDayFromToday: randOrNull(r.perDay),
      /** The regular payments (debit orders, subscriptions) already in `spent`; the rest is day-to-day spending. */
      regularPaymentsInSpent: rand(r.fixed),
      /** Monthly budgets: what counted towards it over the whole month before; null for dated budgets or without that history. */
      spentLastMonth: randOrNull(r.lastMonth),
      status: BUDGET_STATUS[r.status],
    })),
    goals: d.goals.map((g) => ({
      name: g.goal.name,
      kind: g.goal.kind === 'save' ? 'savings' : 'paying off debt',
      target: rand(g.goal.target),
      [g.goal.kind === 'save' ? 'saved' : 'stillOwed']: rand(g.current),
      left: rand(g.remaining),
      progressPercent: percent(g.progress),
      thisMonth: rand(g.thisMonth),
      dueDate: g.goal.dueDate ?? null,
      neededPerMonth: randOrNull(g.monthlyNeeded),
      /** Progress a month lately (the last three months' average); negative when it went backwards, null with under two weeks to go on. */
      pacePerMonthLately: randOrNull(g.pace),
      [g.goal.kind === 'save' ? 'readyAround' : 'paidOffAround']: around(g),
      status: GOAL_STATUS[g.status],
    })),
    spentThisMonthByCategory: Object.fromEntries(
      SPENDING_CATEGORIES.filter((c) => b.monthSpent[c] > 0).map((c) => [label(c), rand(b.monthSpent[c])]),
    ),
    suggestedMonthlyLimits: Object.fromEntries(
      SPENDING_CATEGORIES.flatMap((c) => {
        const cents = b.suggestions[c]
        return cents ? [[label(c), rand(cents)]] : []
      }),
    ),
  }
}

export function recurringPayments(d: Dashboard) {
  const r = d.recurring
  return {
    today: d.asOf,
    monthlyTotal: rand(r.monthlyTotal),
    payments: r.payments.map((p) => ({
      merchant: p.merchant,
      kind: p.kind,
      category: label(p.category),
      amount: rand(Math.abs(p.amount)),
      ...(p.previousAmount !== null ? { previousAmount: rand(Math.abs(p.previousAmount)) } : {}),
      lastCharged: p.lastDate,
      nextDue: p.nextDate,
    })),
    stopped: r.cancelled.map((c) => ({ merchant: c.merchant, amount: rand(Math.abs(c.amount)), lastCharged: c.lastDate })),
  }
}

export type TransactionQuery = {
  text?: string
  category?: Category
  from?: string
  to?: string
  direction?: 'out' | 'in' | 'any'
  sort?: 'newest' | 'largest'
  limit?: number
}

/** Search the given transactions (any order, duplicates allowed) the way the model asked. */
export function findTransactions(all: DashboardTransaction[], accounts: Account[], query: TransactionQuery) {
  const direction = query.direction ?? 'out'
  const text = query.text?.trim().toLowerCase()
  const seen = new Set<string>()
  const matches = all.filter((t) => {
    if (seen.has(t.id)) return false
    seen.add(t.id)
    if (direction === 'out' && t.amount >= 0) return false
    if (direction === 'in' && t.amount <= 0) return false
    if (query.category && t.category !== query.category) return false
    if (query.from && t.date < query.from) return false
    if (query.to && t.date > query.to) return false
    if (text && !t.merchant.toLowerCase().includes(text) && !t.description.toLowerCase().includes(text)) return false
    return true
  })
  matches.sort((a, b) =>
    query.sort === 'largest' ? Math.abs(b.amount) - Math.abs(a.amount) || (b.date < a.date ? -1 : 1) : b.date < a.date ? -1 : b.date > a.date ? 1 : 0,
  )
  const accountName = new Map(accounts.map((a) => [a.id, a.name]))
  const dates = all.map((t) => t.date).sort()
  return {
    searched: { from: dates[0] ?? null, to: dates.at(-1) ?? null },
    count: matches.length,
    total: rand(matches.reduce((sum, t) => sum + t.amount, 0)),
    listed: matches.slice(0, query.limit ?? 15).map((t) => ({
      date: t.date,
      merchant: t.merchant,
      category: label(t.category),
      amount: rand(t.amount),
      account: accountName.get(t.accountId) ?? null,
    })),
  }
}
