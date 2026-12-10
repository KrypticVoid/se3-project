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
  const value = (amount: number) => (money ? rand(amount) : amount)
  return { now: value(delta.current), before: delta.previous === null ? null : value(delta.previous), changePercent: percent(delta.change) }
}

export function spendingSummary(dashboard: Dashboard) {
  return {
    period: PERIOD_OPTIONS.find((option) => option.id === dashboard.period)?.label ?? dashboard.period,
    dates: { from: dashboard.window.range.from, to: dashboard.window.range.to },
    comparedWith: dashboard.comparable ? dashboard.window.previousLabel : 'nothing (not enough history on this device)',
    today: dashboard.asOf,
    totals: {
      spent: compared(dashboard.totals.spent),
      income: compared(dashboard.totals.income),
      dailyAverage: compared(dashboard.totals.dailyAverage),
      purchases: compared(dashboard.totals.purchases, false),
    },
    categories: dashboard.categories
      .filter((categoryRow) => categoryRow.spent > 0)
      .map((categoryRow) => ({
        category: label(categoryRow.category),
        spent: rand(categoryRow.spent),
        sharePercent: percent(categoryRow.share),
        before: categoryRow.previous === null ? null : rand(categoryRow.previous),
        changePercent: percent(categoryRow.change),
        purchases: categoryRow.count,
      })),
    topMerchants: dashboard.merchants.slice(0, 10).map((merchantRow) => ({ merchant: merchantRow.merchant, category: label(merchantRow.category), spent: rand(merchantRow.spent), purchases: merchantRow.count })),
    notesShownInTheApp: dashboard.insights.map((insight) => ({ tone: insight.tone, title: insight.title, detail: insight.body })),
    lastTwelveMonths: dashboard.trend.map((point) => ({ month: point.label, spent: rand(point.spent), ...(point.partial ? { monthSoFar: true } : {}) })),
  }
}

const BUDGET_STATUS: Record<BudgetStatus, string> = { ok: 'on track', near: 'close to the limit', over: 'over the limit' }
const GOAL_STATUS: Record<GoalStatus, string> = { done: 'reached', 'on-track': 'on track', behind: 'behind', open: 'no due date' }

/** In Budgets & goals' words ("Mar 2027", or more than ten years away); null when done or stalled. */
function around(goal: GoalRow): string | null {
  if (goal.projectedDate) return formatMonthYearShort(monthKey(goal.projectedDate))
  return goal.remaining > 0 && goal.pace !== null && goal.pace > 0 ? 'more than ten years away' : null
}

export function budgetsAndGoals(dashboard: Dashboard) {
  const budgets = dashboard.budgets
  return {
    today: dashboard.asOf,
    dayOfMonth: `${budgets.day} of ${budgets.daysInMonth}`,
    budgets: budgets.rows.map((budget) => ({
      id: budget.id,
      name: budget.name,
      category: budget.category ? label(budget.category) : null,
      period: budget.periodLabel,
      phase: budget.phase,
      limit: rand(budget.limit),
      spent: rand(budget.spent),
      left: rand(budget.remaining),
      projectedByTheEnd: rand(budget.projected),
      daysLeft: budget.daysLeft,
      /** Per day from today to the end, today included; null when not running or nothing's left. */
      perDayFromToday: randOrNull(budget.perDay),
      /** Debit orders and subscriptions already in `spent`; the rest is day-to-day spending. */
      regularPaymentsInSpent: rand(budget.fixed),
      /** Monthly budgets only: the whole month before; null without that history. */
      spentLastMonth: randOrNull(budget.lastMonth),
      status: BUDGET_STATUS[budget.status],
    })),
    goals: dashboard.goals.map((goal) => ({
      id: goal.goal.id,
      name: goal.goal.name,
      kind: goal.goal.kind === 'save' ? 'savings' : 'paying off debt',
      target: rand(goal.goal.target),
      [goal.goal.kind === 'save' ? 'saved' : 'stillOwed']: rand(goal.current),
      left: rand(goal.remaining),
      progressPercent: percent(goal.progress),
      thisMonth: rand(goal.thisMonth),
      dueDate: goal.goal.dueDate ?? null,
      neededPerMonth: randOrNull(goal.monthlyNeeded),
      /** The last three months' average; negative when it went backwards, null under two weeks in. */
      pacePerMonthLately: randOrNull(goal.pace),
      [goal.goal.kind === 'save' ? 'readyAround' : 'paidOffAround']: around(goal),
      status: GOAL_STATUS[goal.status],
      debt: goal.goal.kind === 'debt' ? debtFacts(goal) : undefined,
    })),
    spentThisMonthByCategory: Object.fromEntries(
      SPENDING_CATEGORIES.filter((category) => budgets.monthSpent[category] > 0).map((category) => [label(category), rand(budgets.monthSpent[category])]),
    ),
    suggestedMonthlyLimits: Object.fromEntries(
      SPENDING_CATEGORIES.flatMap((category) => {
        const cents = budgets.suggestions[category]
        return cents ? [[label(category), rand(cents)]] : []
      }),
    ),
  }
}

/** A debt's interest, as the Budgets & goals page shows it. */
function debtFacts(goal: GoalRow) {
  const interest = goal.interest
  return {
    interestRatePerYear: goal.goal.interestRate ?? null,
    plannedRepayment: goal.goal.repayment !== undefined ? rand(goal.goal.repayment) : null,
    linkedCard: goal.goal.accountId ?? null,
    ...(interest
      ? {
          interestThisMonth: rand(interest.perMonth),
          paymentUsed: interest.payment === null ? null : { amount: rand(interest.payment), from: interest.paymentFrom === 'planned' ? 'their plan' : 'their recent pace' },
          clearsAround: interest.clearsOn ? formatMonthYearShort(monthKey(interest.clearsOn)) : interest.payment === null ? null : 'never: the payment doesn’t cover the interest',
          interestStillToPay: interest.payoff ? rand(interest.payoff.interest) : null,
        }
      : {}),
  }
}

export function recurringPayments(dashboard: Dashboard) {
  const recurring = dashboard.recurring
  return {
    today: dashboard.asOf,
    monthlyTotal: rand(recurring.monthlyTotal),
    payments: recurring.payments.map((payment) => ({
      merchant: payment.merchant,
      kind: payment.kind,
      category: label(payment.category),
      amount: rand(Math.abs(payment.amount)),
      ...(payment.previousAmount !== null ? { previousAmount: rand(Math.abs(payment.previousAmount)) } : {}),
      lastCharged: payment.lastDate,
      nextDue: payment.nextDate,
    })),
    stopped: recurring.cancelled.map((payment) => ({ merchant: payment.merchant, amount: rand(Math.abs(payment.amount)), lastCharged: payment.lastDate })),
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
  const matches = all.filter((transaction) => {
    if (seen.has(transaction.id)) return false
    seen.add(transaction.id)
    if (direction === 'out' && transaction.amount >= 0) return false
    if (direction === 'in' && transaction.amount <= 0) return false
    if (query.category && transaction.category !== query.category) return false
    if (query.from && transaction.date < query.from) return false
    if (query.to && transaction.date > query.to) return false
    if (text && !transaction.merchant.toLowerCase().includes(text) && !transaction.description.toLowerCase().includes(text)) return false
    return true
  })
  matches.sort((a, b) =>
    query.sort === 'largest' ? Math.abs(b.amount) - Math.abs(a.amount) || (b.date < a.date ? -1 : 1) : b.date < a.date ? -1 : b.date > a.date ? 1 : 0,
  )
  const accountName = new Map(accounts.map((account) => [account.id, account.name]))
  const goalName = new Map(goals.map((goal) => [goal.goal.id, goal.goal.name]))
  const dates = all.map((transaction) => transaction.date).sort()
  return {
    searched: { from: dates[0] ?? null, to: dates.at(-1) ?? null },
    count: matches.length,
    total: rand(matches.reduce((sum, transaction) => sum + transaction.amount, 0)),
    listed: matches.slice(0, query.limit ?? 15).map((transaction) => ({
      id: transaction.id,
      date: transaction.date,
      merchant: transaction.merchant,
      category: label(transaction.category),
      amount: rand(transaction.amount),
      account: accountName.get(transaction.accountId) ?? null,
      from: SOURCE_WORDS[transaction.source ?? 'bank'],
      ...(transaction.goalId ? { countsTowards: goalName.get(transaction.goalId) ?? 'a goal' } : {}),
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

export function accountsAndStatements(dashboard: Dashboard) {
  return {
    accounts: dashboard.accounts.map((account) => ({
      id: account.id,
      name: account.name,
      kind: account.kind,
      lastFour: account.mask,
      bank: bankName(account.institution),
      from: account.origin === 'statement' ? 'an uploaded statement' : 'a connected bank',
      balance: account.balance === null ? null : rand(account.balance),
    })),
    statements: dashboard.statements.map((statement) => ({
      id: statement.id,
      fileName: statement.fileName,
      account: statement.account.name,
      from: statement.from,
      to: statement.to,
      transactions: statement.imported,
      uploaded: statement.uploadedAt.slice(0, 10),
    })),
  }
}

export function accountsAndSettings(dashboard: Dashboard, settings: AppSettings) {
  return {
    ...accountsAndStatements(dashboard),
    settings: { ...settings, defaultPeriod: PERIOD_OPTIONS.find((option) => option.id === settings.defaultPeriod)?.label ?? settings.defaultPeriod },
  }
}

export function safeToSpend(dashboard: Dashboard, input: GetSafeToSpendInput) {
  const safe = dashboard.safeToSpend
  const budget = input.category ? dashboard.budgets.rows.find((row) => row.category === input.category && row.phase === 'active') : undefined
  const asked = input.amount !== undefined ? randsToCents(input.amount) : null
  return {
    today: dashboard.asOf,
    safeToSpend: safe
      ? {
          everydayBalance: rand(safe.balance),
          accounts: safe.accounts,
          until: safe.until,
          untilWhat: safe.payday ? `payday (${safe.payday.from})` : 'the end of the month (no regular salary found)',
          debitOrdersStillToGo: safe.bills.map((bill) => ({ merchant: bill.merchant, amount: rand(bill.amount), due: bill.date })),
          debitOrdersTotal: rand(safe.billsTotal),
          safe: rand(safe.safe),
          perDay: randOrNull(safe.perDay),
          daysLeft: safe.days,
        }
      : 'unknown: no everyday account with a balance from a bank',
    ...(asked !== null
      ? {
          check: {
            amount: rand(asked),
            leftAfter: safe ? rand(safe.safe - asked) : null,
            perDayAfter: safe && safe.safe - asked > 0 ? rand(roundCents((safe.safe - asked) / safe.days)) : null,
            fits: safe ? safe.safe - asked >= 0 : null,
            budget: budget ? { name: budget.name, left: rand(budget.remaining), leftAfter: rand(budget.remaining - asked) } : null,
          },
        }
      : {}),
  }
}

function payoffWords(payoff: Payoff | null, asOf: string) {
  return payoff ? { months: payoff.months, clearsAround: formatMonthYearShort(monthKey(addMonths(asOf, payoff.months))), interest: rand(payoff.interest) } : 'never clears'
}

/** Every figure comes from the interest module, so the model never does the arithmetic. */
export function planDebtPayoff(dashboard: Dashboard, input: PlanDebtPayoffInput) {
  const debts = dashboard.goals.filter((row) => row.goal.kind === 'debt' && row.remaining > 0)
  if (!input.goalId && input.owed === undefined) {
    return {
      debts: debts
        .map((row) => ({
          id: row.goal.id,
          name: row.goal.name,
          owed: rand(row.remaining),
          interestRatePerYear: row.goal.interestRate ?? null,
          interestThisMonth: row.interest ? rand(row.interest.perMonth) : null,
        }))
        .sort((a, b) => (b.interestRatePerYear ?? -1) - (a.interestRatePerYear ?? -1)),
      note: 'Highest rate first: extra money cleared off the top one saves the most interest. Debts without a rate need one for figures.',
    }
  }
  const goal = input.goalId ? debts.find((row) => row.goal.id === input.goalId) : undefined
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
    today: dashboard.asOf,
    ...(goal ? { goal: goal.goal.name } : {}),
    owed: rand(owed),
    interestRatePerYear: rate,
    interestThisMonth: rand(monthlyInterest(owed, rate)),
    monthlyPayment: payment === null ? null : rand(payment),
    atThatPayment: payment === null ? null : payoffWords(payoff(owed, rate, payment), dashboard.asOf),
    ...(change
      ? {
          payingMore: {
            extraPerMonth: rand(extra),
            lumpSumNow: rand(lumpSum),
            result: payoffWords(change.after, dashboard.asOf),
            monthsSooner: change.monthsSooner,
            interestSaved: change.interestSaved === null ? null : rand(change.interestSaved),
          },
        }
      : {}),
    ...(input.clearBy && input.clearBy > dashboard.asOf ? { toClearBy: { date: input.clearBy, monthlyPayment: rand(paymentToClear(owed, rate, monthsUntil(dashboard.asOf, input.clearBy))) } } : {}),
    toClearInAYear: rand(paymentToClear(owed, rate, 12)),
  }
}
