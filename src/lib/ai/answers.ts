import { addMonths, formatMonthYearShort, monthKey } from '~/lib/dates'
import { randsToCents, roundCents } from '~/lib/money'
import type { Preferences } from '~/lib/preferences'
import { bankName } from '~/lib/spending/accounts'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type Category } from '~/lib/spending/categories'
import type { BudgetStatus, Dashboard, DashboardTransaction, Delta, GoalRow, GoalStatus } from '~/lib/spending/insights'
import { monthlyInterest, monthsUntil, payMore, payoff, paymentToClear, type Payoff } from '~/lib/spending/interest'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Account, Period } from '~/lib/spending/schema'
import type { ThemePreference } from '~/lib/theme'
import type { AiChoices } from './mode'
import type { GetSafeToSpendInput, PlanDebtPayoffInput } from './tools'

// Amounts are rand and labels the on-screen ones, so the model's answers match what people see.

/** Cents to rand, rounded half away from zero first. */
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

/** In Budgets & goals' words ("Mar 2027", or more than ten years away); null when done or stalled. */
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
      id: r.id,
      name: r.name,
      category: r.category ? label(r.category) : null,
      period: r.periodLabel,
      phase: r.phase,
      limit: rand(r.limit),
      spent: rand(r.spent),
      left: rand(r.remaining),
      projectedByTheEnd: rand(r.projected),
      daysLeft: r.daysLeft,
      /** Per day from today to the end, today included; null when not running or nothing's left. */
      perDayFromToday: randOrNull(r.perDay),
      /** Debit orders and subscriptions already in `spent`; the rest is day-to-day spending. */
      regularPaymentsInSpent: rand(r.fixed),
      /** Monthly budgets only: the whole month before; null without that history. */
      spentLastMonth: randOrNull(r.lastMonth),
      status: BUDGET_STATUS[r.status],
    })),
    goals: d.goals.map((g) => ({
      id: g.goal.id,
      name: g.goal.name,
      kind: g.goal.kind === 'save' ? 'savings' : 'paying off debt',
      target: rand(g.goal.target),
      [g.goal.kind === 'save' ? 'saved' : 'stillOwed']: rand(g.current),
      left: rand(g.remaining),
      progressPercent: percent(g.progress),
      thisMonth: rand(g.thisMonth),
      dueDate: g.goal.dueDate ?? null,
      neededPerMonth: randOrNull(g.monthlyNeeded),
      /** The last three months' average; negative when it went backwards, null under two weeks in. */
      pacePerMonthLately: randOrNull(g.pace),
      [g.goal.kind === 'save' ? 'readyAround' : 'paidOffAround']: around(g),
      status: GOAL_STATUS[g.status],
      debt: g.goal.kind === 'debt' ? debtFacts(g) : undefined,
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

/** A debt's interest, as the Budgets & goals page shows it. */
function debtFacts(g: GoalRow) {
  const i = g.interest
  return {
    interestRatePerYear: g.goal.interestRate ?? null,
    plannedRepayment: g.goal.repayment !== undefined ? rand(g.goal.repayment) : null,
    linkedCard: g.goal.accountId ?? null,
    ...(i
      ? {
          interestThisMonth: rand(i.perMonth),
          paymentUsed: i.payment === null ? null : { amount: rand(i.payment), from: i.paymentFrom === 'planned' ? 'their plan' : 'their recent pace' },
          clearsAround: i.clearsOn ? formatMonthYearShort(monthKey(i.clearsOn)) : i.payment === null ? null : 'never: the payment doesn’t cover the interest',
          interestStillToPay: i.payoff ? rand(i.payoff.interest) : null,
        }
      : {}),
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

const SOURCE_WORDS = { bank: 'bank', manual: 'added by them', statement: 'imported statement' } as const

/** `all` may be in any order and hold duplicates. */
export function findTransactions(all: DashboardTransaction[], accounts: Account[], query: TransactionQuery, goals: GoalRow[] = []) {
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
  const goalName = new Map(goals.map((g) => [g.goal.id, g.goal.name]))
  const dates = all.map((t) => t.date).sort()
  return {
    searched: { from: dates[0] ?? null, to: dates.at(-1) ?? null },
    count: matches.length,
    total: rand(matches.reduce((sum, t) => sum + t.amount, 0)),
    listed: matches.slice(0, query.limit ?? 15).map((t) => ({
      id: t.id,
      date: t.date,
      merchant: t.merchant,
      category: label(t.category),
      amount: rand(t.amount),
      account: accountName.get(t.accountId) ?? null,
      from: SOURCE_WORDS[t.source ?? 'bank'],
      ...(t.goalId ? { countsTowards: goalName.get(t.goalId) ?? 'a goal' } : {}),
    })),
  }
}

export type AppSettings = {
  theme: ThemePreference
  defaultPeriod: Period
  /** Null: not answered yet. */
  overviewRead: boolean | null
  sortStatementsWithAi: boolean
  addShortcut: boolean
}

export const appSettings = (theme: ThemePreference, prefs: Pick<Preferences, 'defaultPeriod' | 'shortcuts'>, choices: AiChoices): AppSettings => ({
  theme,
  defaultPeriod: prefs.defaultPeriod,
  overviewRead: choices.read,
  sortStatementsWithAi: choices.sort,
  addShortcut: prefs.shortcuts,
})

export function accountsAndSettings(d: Dashboard, settings: AppSettings) {
  return {
    accounts: d.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind,
      lastFour: a.mask,
      bank: bankName(a.institution),
      from: a.origin === 'statement' ? 'an uploaded statement' : 'a connected bank',
      balance: a.balance === null ? null : rand(a.balance),
    })),
    statements: d.statements.map((s) => ({
      id: s.id,
      fileName: s.fileName,
      account: s.account.name,
      from: s.from,
      to: s.to,
      transactions: s.imported,
      uploaded: s.uploadedAt.slice(0, 10),
    })),
    settings: { ...settings, defaultPeriod: PERIOD_OPTIONS.find((p) => p.id === settings.defaultPeriod)?.label ?? settings.defaultPeriod },
  }
}

export function safeToSpend(d: Dashboard, input: GetSafeToSpendInput) {
  const s = d.safeToSpend
  const budget = input.category ? d.budgets.rows.find((r) => r.category === input.category && r.phase === 'active') : undefined
  const asked = input.amount !== undefined ? randsToCents(input.amount) : null
  return {
    today: d.asOf,
    safeToSpend: s
      ? {
          everydayBalance: rand(s.balance),
          accounts: s.accounts,
          until: s.until,
          untilWhat: s.payday ? `payday (${s.payday.from})` : 'the end of the month (no regular salary found)',
          debitOrdersStillToGo: s.bills.map((b) => ({ merchant: b.merchant, amount: rand(b.amount), due: b.date })),
          debitOrdersTotal: rand(s.billsTotal),
          safe: rand(s.safe),
          perDay: randOrNull(s.perDay),
          daysLeft: s.days,
        }
      : 'unknown: no everyday account with a balance from a bank',
    ...(asked !== null
      ? {
          check: {
            amount: rand(asked),
            leftAfter: s ? rand(s.safe - asked) : null,
            perDayAfter: s && s.safe - asked > 0 ? rand(roundCents((s.safe - asked) / s.days)) : null,
            fits: s ? s.safe - asked >= 0 : null,
            budget: budget ? { name: budget.name, left: rand(budget.remaining), leftAfter: rand(budget.remaining - asked) } : null,
          },
        }
      : {}),
  }
}

function payoffWords(p: Payoff | null, asOf: string) {
  return p ? { months: p.months, clearsAround: formatMonthYearShort(monthKey(addMonths(asOf, p.months))), interest: rand(p.interest) } : 'never clears'
}

/** Every figure comes from the interest module, so the model never does the arithmetic. */
export function planDebtPayoff(d: Dashboard, input: PlanDebtPayoffInput) {
  const debts = d.goals.filter((g) => g.goal.kind === 'debt' && g.remaining > 0)
  if (!input.goalId && input.owed === undefined) {
    return {
      debts: debts
        .map((g) => ({
          id: g.goal.id,
          name: g.goal.name,
          owed: rand(g.remaining),
          interestRatePerYear: g.goal.interestRate ?? null,
          interestThisMonth: g.interest ? rand(g.interest.perMonth) : null,
        }))
        .sort((a, b) => (b.interestRatePerYear ?? -1) - (a.interestRatePerYear ?? -1)),
      note: 'Highest rate first: extra money cleared off the top one saves the most interest. Debts without a rate need one for figures.',
    }
  }
  const goal = input.goalId ? debts.find((g) => g.goal.id === input.goalId) : undefined
  if (input.goalId && !goal) return { problem: 'No debt goal with that id still owing. Look again with get_budgets_and_goals.' }
  const rate = input.interestRate ?? goal?.goal.interestRate
  if (rate === undefined) return { problem: 'No interest rate for this debt. Ask the customer for it (it is on their statement), then save it on the goal.' }
  const owed = input.owed !== undefined ? randsToCents(input.owed) : (goal?.remaining ?? 0)
  // A debt saved without a rate has no interest figures yet, but may have its planned or recent payment.
  const recent = goal?.pace && goal.pace > 0 ? goal.pace : null
  const payment = input.monthlyPayment !== undefined ? randsToCents(input.monthlyPayment) : (goal?.interest?.payment ?? goal?.goal.repayment ?? recent)
  const extra = input.extraPerMonth !== undefined ? randsToCents(input.extraPerMonth) : 0
  const lumpSum = input.lumpSum !== undefined ? randsToCents(input.lumpSum) : 0
  const change = payment !== null && (extra || lumpSum) ? payMore(owed, rate, payment, { extra, lumpSum }) : null
  return {
    today: d.asOf,
    ...(goal ? { goal: goal.goal.name } : {}),
    owed: rand(owed),
    interestRatePerYear: rate,
    interestThisMonth: rand(monthlyInterest(owed, rate)),
    monthlyPayment: payment === null ? null : rand(payment),
    atThatPayment: payment === null ? null : payoffWords(payoff(owed, rate, payment), d.asOf),
    ...(change
      ? {
          payingMore: {
            extraPerMonth: rand(extra),
            lumpSumNow: rand(lumpSum),
            result: payoffWords(change.after, d.asOf),
            monthsSooner: change.monthsSooner,
            interestSaved: change.interestSaved === null ? null : rand(change.interestSaved),
          },
        }
      : {}),
    ...(input.clearBy && input.clearBy > d.asOf ? { toClearBy: { date: input.clearBy, monthlyPayment: rand(paymentToClear(owed, rate, monthsUntil(d.asOf, input.clearBy))) } } : {}),
    toClearInAYear: rand(paymentToClear(owed, rate, 12)),
  }
}
