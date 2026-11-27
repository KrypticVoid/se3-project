import {
  addDays,
  addMonths,
  dayOfMonth,
  daysBetween,
  daysInMonth,
  endOfMonth,
  formatDay,
  formatDayYear,
  formatMonthShort,
  formatRange,
  inRange,
  isWeekend,
  monthKey,
  monthsBetween,
  startOfMonth,
  toDate,
  weekday,
  type DateRange,
  type IsoDate,
  type MonthKey,
} from '~/lib/dates'
import { formatMoneyWhole, formatPercent } from '~/lib/money'
import {
  CATEGORY_LABELS,
  DISCRETIONARY,
  isSpendingCategory,
  SPENDING_CATEGORIES,
  type Category,
  type SpendingCategory,
} from './categories'
import type { MerchantHint } from './classify'
import { periodWindow, type Granularity, type PeriodWindow } from './periods'
import type { Account, Budget, Budgets, Goal, Goals, Overrides, Period, Statement, Transaction } from './schema'

// Pure functions: transactions in, dashboard view model out. The server runs
// this after decrypting the customer's vault (see src/server/spending.functions.ts),
// so the browser only ever receives the summary it needs to render.

export type Delta = {
  current: number
  /** Null when the device doesn't hold enough history to compare. */
  previous: number | null
  /** (current − previous) / previous, or null when there's nothing to compare against. */
  change: number | null
}

export type SeriesBucket = {
  key: string
  label: string
  from: IsoDate
  to: IsoDate
  spent: number
  count: number
  /** Days after today in a month-to-date chart: drawn as empty slots. */
  future: boolean
  /** Spent from the start of the period to the end of this step; null for days still to come. */
  total: number | null
  /** The same running total at the matching step of the period before; null when there's nothing to compare. */
  previous: number | null
}

export type CategoryRow = {
  category: SpendingCategory
  spent: number
  share: number
  previous: number | null
  change: number | null
  count: number
}

export type MerchantRow = { merchant: string; category: Category; spent: number; count: number }

export type RecurringPayment = {
  merchant: string
  category: SpendingCategory
  amount: number
  /** Set when the latest charge differs from the one before it. */
  previousAmount: number | null
  lastDate: IsoDate
  nextDate: IsoDate
  kind: 'subscription' | 'bill'
}

export type CancelledPayment = { merchant: string; amount: number; lastDate: IsoDate }

export type BudgetStatus = 'ok' | 'near' | 'over'

export type BudgetRow = {
  id: string
  name: string
  category: SpendingCategory | null
  /** The saved definition, for editing. */
  budget: Budget
  /** The stretch of dates being counted now: this month, or the budget's own dates. */
  window: DateRange
  phase: 'upcoming' | 'active' | 'ended'
  periodLabel: string
  limit: number
  spent: number
  /** Spend expected by the end of the window: what's spent, plus the day-to-day pace for the days left. */
  projected: number
  ratio: number
  remaining: number
  daysLeft: number
  status: BudgetStatus
}

export type GoalStatus = 'done' | 'on-track' | 'behind' | 'open'

export type GoalRow = {
  goal: Goal
  /** Savings: in the pot now. Debt: still owed. */
  current: number
  /** 0–1 towards the goal (for debt: share of the starting balance paid off). */
  progress: number
  /** Savings: still to save. Debt: still owed. */
  remaining: number
  /** Progress made this calendar month (negative if it went backwards). */
  thisMonth: number
  /** With a due date: what it takes per month from now to get there. */
  monthlyNeeded: number | null
  status: GoalStatus
  lastActivity: IsoDate | null
}

export type InsightTone = 'positive' | 'warning' | 'neutral'

export type Insight = {
  id: string
  tone: InsightTone
  title: string
  body: string
  category?: SpendingCategory
}

export type TrendPoint = { month: MonthKey; label: string; spent: number; partial: boolean }

export type DashboardTransaction = Transaction & {
  /** The category the bank assigned, before any change by the customer. */
  bankCategory: Category
  recategorized: boolean
}

export type Dashboard = {
  period: Period
  asOf: IsoDate
  window: PeriodWindow
  comparable: boolean
  totals: { spent: Delta; income: Delta; dailyAverage: Delta; purchases: Delta }
  /**
   * How spending built up over the period, a day, week or month at a time,
   * beside the period before. Recurring payments are included, so the last
   * running total is the headline figure.
   */
  series: { granularity: Granularity; buckets: SeriesBucket[]; recurring: number }
  categories: CategoryRow[]
  merchants: MerchantRow[]
  recurring: { payments: RecurringPayment[]; monthlyTotal: number; cancelled: CancelledPayment[] }
  budgets: {
    month: MonthKey
    day: number
    daysInMonth: number
    rows: BudgetRow[]
    /** This month's spend for every category, budgeted or not. */
    monthSpent: Record<SpendingCategory, number>
    /** Average of the last three full months, rounded up to the next R100. */
    suggestions: Partial<Record<SpendingCategory, number>>
  }
  goals: GoalRow[]
  trend: TrendPoint[]
  insights: Insight[]
  /** Transactions in the period, newest first. */
  transactions: DashboardTransaction[]
  /** Latest transactions regardless of period, for "recent activity". */
  recent: DashboardTransaction[]
  /** Known merchants and the category they land in, for classifying new transactions. */
  merchantIndex: MerchantHint[]
  accounts: Account[]
  /** Uploaded statements, newest first. */
  statements: Statement[]
}

export type DashboardInput = {
  period: Period
  asOf: IsoDate
  /** First day of the history held on the device. */
  historyFrom: IsoDate
  transactions: Transaction[]
  budgets: Budgets
  goals: Goals
  overrides: Overrides
  accounts: Account[]
  statements?: Statement[]
}

/** Money spent on something. Moving money into savings or paying debt isn't spending. */
const isSpend = (t: Pick<Transaction, 'amount' | 'category'>) => t.amount < 0 && isSpendingCategory(t.category)
/** Money earned. Taking money out of savings or borrowing isn't income. */
const isIncome = (t: Pick<Transaction, 'amount' | 'category'>) => t.amount > 0 && t.category === 'income'
const spendOf = (t: Transaction) => -t.amount
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const label = (category: Category) => CATEGORY_LABELS[category]
const R100 = 10_000

function delta(current: number, previous: number, comparable: boolean): Delta {
  if (!comparable) return { current, previous: null, change: null }
  return { current, previous, change: previous > 0 ? (current - previous) / previous : null }
}

export function buildDashboard(input: DashboardInput): Dashboard {
  const { period, asOf } = input
  const window = periodWindow(period, asOf)
  const comparable = window.previous.from >= input.historyFrom

  const transactions: DashboardTransaction[] = input.transactions
    .filter((t) => t.date <= asOf)
    .map((t) => {
      const override = t.amount < 0 ? input.overrides[t.id] : undefined
      return override && override !== t.category
        ? { ...t, category: override, bankCategory: t.category, recategorized: true }
        : { ...t, bankCategory: t.category, recategorized: false }
    })
    .sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date)))

  const within = (range: DateRange) => transactions.filter((t) => inRange(t.date, range))
  const current = within(window.range)
  const previous = within(window.previous)
  const currentSpends = current.filter(isSpend)
  const previousSpends = previous.filter(isSpend)

  const spent = sum(currentSpends.map(spendOf))
  const previousSpent = sum(previousSpends.map(spendOf))
  const income = sum(current.filter(isIncome).map((t) => t.amount))
  const previousIncome = sum(previous.filter(isIncome).map((t) => t.amount))
  const days = daysBetween(window.range.from, window.range.to)
  const previousDays = daysBetween(window.previous.from, window.previous.to)

  const totals = {
    spent: delta(spent, previousSpent, comparable),
    income: delta(income, previousIncome, comparable),
    dailyAverage: delta(Math.round(spent / days), Math.round(previousSpent / previousDays), comparable),
    purchases: delta(currentSpends.length, previousSpends.length, comparable),
  }

  const recurring = detectRecurring(transactions, asOf)
  const recurringIds = new Set(recurring.chargeIds)
  const dayToDay = currentSpends.filter((t) => !recurringIds.has(t.id))
  const series = {
    granularity: window.granularity,
    buckets: buildSeries(window, asOf, transactions, comparable),
    recurring: sum(currentSpends.filter((t) => recurringIds.has(t.id)).map(spendOf)),
  }
  const categories = buildCategories(currentSpends, previousSpends, spent, comparable)
  // Debit orders already have their own list; merchants is about where purchases happen.
  const merchants = buildMerchants(dayToDay)
  const budgets = buildBudgets(transactions, input.budgets, asOf, recurringIds)
  const goals = buildGoals(transactions, input.goals, asOf)
  const trend = buildTrend(transactions, asOf)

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
    trend,
    insights: [],
    transactions: current,
    recent: transactions.slice(0, 40),
    merchantIndex: buildMerchantIndex(transactions),
    accounts: input.accounts,
    statements: [...(input.statements ?? [])].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
  }
  dashboard.insights = buildInsights(dashboard, currentSpends)
  return dashboard
}

/** The steps of a chart range: days, Monday-start weeks clipped to the range, or months. */
function bucketsFor(range: DateRange, granularity: Granularity, asOf: IsoDate): SeriesBucket[] {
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
function fill(buckets: SeriesBucket[], spends: Transaction[]) {
  for (const t of spends) {
    const bucket = buckets.find((b) => t.date >= b.from && t.date <= b.to)
    if (bucket) {
      bucket.spent += spendOf(t)
      bucket.count += 1
    }
  }
  let running = 0
  return buckets.map((b) => (running += b.spent))
}

/**
 * The period step by step with its running total, and the period before's
 * running total at the same step. Month-to-date compares with the whole of
 * last month, so the line for the days still to come shows where it ended.
 */
function buildSeries(window: PeriodWindow, asOf: IsoDate, transactions: Transaction[], comparable: boolean) {
  const spends = transactions.filter(isSpend)
  const within = (range: DateRange) => spends.filter((t) => inRange(t.date, range))

  const buckets = bucketsFor(window.chart, window.granularity, asOf)
  const totals = fill(buckets, within(window.range))

  // Day-by-day periods are single months: compare with the whole month before.
  const previousRange =
    window.granularity === 'day' ? { from: window.previous.from, to: endOfMonth(window.previous.from) } : window.previous
  const before = bucketsFor(previousRange, window.granularity, previousRange.to)
  const previousTotals = comparable ? fill(before, within(previousRange)) : []

  return buckets.map((b, i) => ({
    ...b,
    total: b.future ? null : (totals[i] ?? null),
    previous: previousTotals[i] ?? null,
  }))
}

function totalsByCategory(spends: Transaction[]) {
  const totals = new Map<SpendingCategory, { spent: number; count: number }>()
  for (const t of spends) {
    const category = t.category as SpendingCategory
    const entry = totals.get(category) ?? { spent: 0, count: 0 }
    entry.spent += spendOf(t)
    entry.count += 1
    totals.set(category, entry)
  }
  return totals
}

function buildCategories(current: Transaction[], previous: Transaction[], total: number, comparable: boolean) {
  const now = totalsByCategory(current)
  const before = totalsByCategory(previous)
  return SPENDING_CATEGORIES.map((category): CategoryRow => {
    const spent = now.get(category)?.spent ?? 0
    const prev = before.get(category)?.spent ?? 0
    const d = delta(spent, prev, comparable)
    return {
      category,
      spent,
      share: total > 0 ? spent / total : 0,
      previous: d.previous,
      change: d.change,
      count: now.get(category)?.count ?? 0,
    }
  })
    .filter((row) => row.spent > 0)
    .sort((a, b) => b.spent - a.spent)
}

function buildMerchants(spends: Transaction[]): MerchantRow[] {
  const merchants = new Map<string, MerchantRow>()
  for (const t of spends) {
    const row = merchants.get(t.merchant) ?? { merchant: t.merchant, category: t.category, spent: 0, count: 0 }
    row.spent += spendOf(t)
    row.count += 1
    merchants.set(t.merchant, row)
  }
  return [...merchants.values()].sort((a, b) => b.spent - a.spent).slice(0, 5)
}

/**
 * A payment is recurring when the same merchant charged exactly once in at
 * least three of the last four full months, at a similar amount. One with that
 * history that has gone quiet for 45 days counts as cancelled.
 */
function detectRecurring(transactions: DashboardTransaction[], asOf: IsoDate) {
  const windowStart = startOfMonth(addMonths(asOf, -11))
  const fullMonths = monthsBetween(startOfMonth(addMonths(asOf, -4)), endOfMonth(addMonths(asOf, -1)))
  const byMerchant = new Map<string, DashboardTransaction[]>()
  for (const t of transactions) {
    if (!isSpend(t) || t.date < windowStart) continue
    const list = byMerchant.get(t.merchant) ?? []
    list.push(t)
    byMerchant.set(t.merchant, list)
  }

  const payments: RecurringPayment[] = []
  const cancelled: CancelledPayment[] = []
  const chargeIds: string[] = []

  for (const [merchant, charges] of byMerchant) {
    const sorted = [...charges].sort((a, b) => a.date.localeCompare(b.date))
    const perMonth = new Map<MonthKey, DashboardTransaction[]>()
    for (const t of sorted) perMonth.set(monthKey(t.date), [...(perMonth.get(monthKey(t.date)) ?? []), t])
    const monthly = [...perMonth.values()].every((list) => list.length === 1)
    if (!monthly) continue

    const amounts = sorted.map(spendOf)
    const steady = Math.max(...amounts) / Math.min(...amounts) <= 1.35
    if (!steady) continue

    const last = sorted.at(-1)
    if (!last) continue
    const recentHits = fullMonths.filter((m) => perMonth.has(m)).length
    const quiet = last.date < addDays(asOf, -45)

    if (quiet && sorted.length >= 3 && last.category === 'subscriptions') {
      cancelled.push({ merchant, amount: spendOf(last), lastDate: last.date })
      continue
    }
    if (recentHits < 3 || quiet) continue

    // The most recent charge at a different price, if the price changed in the last six months.
    const before = [...sorted].reverse().find((t) => Math.abs(spendOf(t) - spendOf(last)) / spendOf(t) > 0.02)
    const changed = before !== undefined && before.date >= addMonths(asOf, -6)
    let nextDate = addMonths(last.date, 1)
    while (nextDate <= asOf) nextDate = addMonths(nextDate, 1)

    chargeIds.push(...sorted.map((t) => t.id))
    payments.push({
      merchant,
      category: last.category as SpendingCategory,
      amount: spendOf(last),
      previousAmount: changed && before ? spendOf(before) : null,
      lastDate: last.date,
      nextDate,
      kind: last.category === 'subscriptions' ? 'subscription' : 'bill',
    })
  }

  payments.sort((a, b) => b.amount - a.amount)
  cancelled.sort((a, b) => b.lastDate.localeCompare(a.lastDate))
  return { payments, cancelled, chargeIds, monthlyTotal: sum(payments.map((p) => p.amount)) }
}

/** A budget's display name: its own, or its category's. */
export const budgetName = (b: Budget) => b.name || (b.category ? CATEGORY_LABELS[b.category] : 'Budget')

/** The dates a budget is counting right now. */
export function budgetWindow(budget: Budget, asOf: IsoDate): DateRange {
  return budget.period.kind === 'monthly'
    ? { from: startOfMonth(asOf), to: endOfMonth(asOf) }
    : { from: budget.period.from, to: budget.period.to }
}

/** A purchase counts towards a budget when its category matches, or when it was assigned to it. */
export function countsToward(t: Pick<Transaction, 'amount' | 'category' | 'budgetId'>, budget: Budget) {
  return isSpend(t) && (t.budgetId === budget.id || (budget.category !== null && t.category === budget.category))
}

function buildBudgets(transactions: DashboardTransaction[], budgets: Budgets, asOf: IsoDate, recurringIds: Set<string>) {
  const month = monthKey(asOf)
  const date = toDate(asOf)
  const day = dayOfMonth(asOf)
  const length = daysInMonth(date.getUTCFullYear(), date.getUTCMonth())

  const monthSpent = Object.fromEntries(SPENDING_CATEGORIES.map((c) => [c, 0])) as Record<SpendingCategory, number>
  for (const t of transactions) {
    if (isSpend(t) && monthKey(t.date) === month) monthSpent[t.category as SpendingCategory] += spendOf(t)
  }

  const rows: BudgetRow[] = budgets.map((budget) => {
    const window = budgetWindow(budget, asOf)
    const phase = asOf < window.from ? 'upcoming' : asOf > window.to ? 'ended' : 'active'
    const counted = transactions.filter((t) => inRange(t.date, window) && countsToward(t, budget))
    const spent = sum(counted.map(spendOf))
    // Fixed charges (rent, subscriptions) are already in; only day-to-day spend is extrapolated.
    const variable = sum(counted.filter((t) => !recurringIds.has(t.id)).map(spendOf))
    const elapsed = phase === 'active' ? daysBetween(window.from, asOf) : 0
    const daysLeft = phase === 'active' ? daysBetween(asOf, window.to) - 1 : 0
    const projected = elapsed >= 3 ? spent + Math.round((variable / elapsed) * daysLeft) : spent
    const ratio = spent / budget.limit
    // "Near" means more spending is still likely: a budget of fixed charges already paid is simply done.
    const stillSpending = phase === 'active' && variable > 0
    const status: BudgetStatus =
      spent > budget.limit
        ? 'over'
        : phase === 'active' && (projected > budget.limit || (ratio >= 0.9 && stillSpending))
          ? 'near'
          : 'ok'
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
      remaining: budget.limit - spent,
      daysLeft,
      status,
    }
  })

  const lastThree = monthsBetween(startOfMonth(addMonths(asOf, -3)), endOfMonth(addMonths(asOf, -1)))
  const suggestions: Partial<Record<SpendingCategory, number>> = {}
  for (const category of SPENDING_CATEGORIES) {
    const total = sum(
      transactions
        .filter((t) => isSpend(t) && t.category === category && lastThree.includes(monthKey(t.date)))
        .map(spendOf),
    )
    if (total > 0) suggestions[category] = Math.ceil(total / lastThree.length / R100) * R100
  }

  return { month, day, daysInMonth: length, rows, monthSpent, suggestions }
}

/**
 * How far a transaction moves a goal, in cents. Positive is progress: money into
 * a savings pot, or debt paid down. Negative is a step back: savings taken out,
 * money borrowed, or a purchase made on a linked credit account.
 */
export function goalEffect(
  t: Pick<Transaction, 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'>,
  goal: Goal,
): number {
  if (goal.kind === 'save') {
    if (t.goalId !== goal.id) return 0
    if (t.category === 'savings') return -t.amount
    if (isIncome(t)) return t.amount
    return 0
  }
  // "Owed right now" already includes the bank's charges up to the day the goal was set up,
  // so only later bank charges count; ones the customer adds from that day on count too.
  const sinceStart = t.date > goal.createdAt || (t.source === 'manual' && t.date === goal.createdAt)
  const linkedAccount =
    t.goalId === undefined && goal.accountId !== undefined && t.accountId === goal.accountId && sinceStart
  if (t.goalId !== goal.id && !linkedAccount) return 0
  if (t.category === 'debt') return -t.amount
  if (isSpend(t)) return t.amount
  return 0
}

function buildGoals(transactions: DashboardTransaction[], goals: Goals, asOf: IsoDate): GoalRow[] {
  const month = monthKey(asOf)
  return goals.map((goal) => {
    let moved = 0
    let thisMonth = 0
    let lastActivity: IsoDate | null = null
    for (const t of transactions) {
      const effect = goalEffect(t, goal)
      if (!effect) continue
      moved += effect
      if (monthKey(t.date) === month) thisMonth += effect
      if (!lastActivity || t.date > lastActivity) lastActivity = t.date
    }

    const saving = goal.kind === 'save'
    const current = saving ? Math.max(0, goal.startAmount + moved) : Math.max(0, goal.target - moved)
    const progress = saving ? Math.min(1, current / goal.target) : Math.min(1, Math.max(0, 1 - current / goal.target))
    const remaining = saving ? Math.max(0, goal.target - current) : current

    let status: GoalStatus = remaining <= 0 ? 'done' : 'open'
    let monthlyNeeded: number | null = null
    if (goal.dueDate && remaining > 0) {
      const monthsLeft = Math.max(1, Math.round(daysBetween(asOf, goal.dueDate) / 30.44))
      monthlyNeeded = Math.ceil(remaining / monthsLeft / 100) * 100
      // Where an even pace from the start date would be by now.
      const span = daysBetween(goal.createdAt, goal.dueDate)
      const elapsed = Math.min(1, Math.max(0, daysBetween(goal.createdAt, asOf) / Math.max(span, 1)))
      const startedAt = saving ? goal.startAmount / goal.target : 0
      const expected = startedAt + (1 - startedAt) * elapsed
      status = asOf > goal.dueDate || progress + 0.05 < expected ? 'behind' : 'on-track'
    }
    return { goal, current, progress, remaining, thisMonth, monthlyNeeded, status, lastActivity }
  })
}

/** Every merchant the customer has paid, with the category its latest purchase sits in. */
function buildMerchantIndex(transactions: DashboardTransaction[]): MerchantHint[] {
  const hints = new Map<string, MerchantHint>()
  // Newest first, so the first sighting carries the current category and last amount.
  for (const t of transactions) {
    if (!isSpend(t)) continue
    const key = t.merchant.trim().toLowerCase()
    const hint = hints.get(key)
    if (hint) hint.count += 1
    else hints.set(key, { merchant: t.merchant, category: t.category as SpendingCategory, count: 1, lastAmount: spendOf(t) })
  }
  return [...hints.values()].sort((a, b) => b.count - a.count).slice(0, 400)
}

function buildTrend(transactions: DashboardTransaction[], asOf: IsoDate): TrendPoint[] {
  const months = monthsBetween(startOfMonth(addMonths(asOf, -11)), asOf)
  return months.map((month) => ({
    month,
    label: formatMonthShort(month),
    spent: sum(transactions.filter((t) => isSpend(t) && monthKey(t.date) === month).map(spendOf)),
    partial: month === monthKey(asOf),
  }))
}

function buildInsights(d: Dashboard, spends: Transaction[]): Insight[] {
  const candidates: (Insight & { score: number })[] = []
  const comparedTo = d.period === 'this-month' ? 'the same days last month' : `in ${d.window.previousLabel}`

  // Budget alerts: one insight per kind, so they don't crowd out everything else.
  const active = d.budgets.rows.filter((r) => r.phase === 'active')
  const over = active.filter((r) => r.status === 'over').sort((a, b) => b.spent - b.limit - (a.spent - a.limit))
  const heading = active.filter((r) => r.status === 'near' && r.projected > r.limit)
  const listOf = (names: string[]) =>
    names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
  const [worst] = over
  if (worst && over.length === 1) {
    candidates.push({
      id: `budget-over-${worst.id}`,
      tone: 'warning',
      title: `${worst.name} is over budget`,
      body: `You've spent ${formatMoneyWhole(worst.spent)} of your ${formatMoneyWhole(worst.limit)} budget${worst.budget.period.kind === 'monthly' ? ' this month' : ''}.`,
      category: worst.category ?? undefined,
      score: 100,
    })
  } else if (worst) {
    candidates.push({
      id: 'budget-over',
      tone: 'warning',
      title: `${over.length} budgets are over`,
      body: `${listOf(over.map((r) => `${r.name} (${formatMoneyWhole(r.spent - r.limit)} over)`))}.`,
      category: worst.category ?? undefined,
      score: 100,
    })
  }
  const [next] = heading
  if (next) {
    candidates.push({
      id: 'budget-near',
      tone: 'warning',
      title: heading.length === 1 ? `${next.name} could go over budget` : `${heading.length} budgets could go over`,
      body:
        heading.length === 1
          ? `At this pace you'll spend about ${formatMoneyWhole(next.projected)} by ${formatDay(next.window.to)}, ${formatMoneyWhole(next.projected - next.limit)} more than your ${formatMoneyWhole(next.limit)} budget.`
          : `At this pace, ${listOf(heading.map((r) => r.name))} will pass their limits.`,
      category: next.category ?? undefined,
      score: 90,
    })
  }

  for (const row of d.goals) {
    const { goal } = row
    const saving = goal.kind === 'save'
    if (row.status === 'done') {
      candidates.push({
        id: `goal-done-${goal.id}`,
        tone: 'positive',
        title: saving ? `You reached ${goal.name}` : `${goal.name} is paid off`,
        body: saving
          ? `${formatMoneyWhole(row.current)} saved of ${formatMoneyWhole(goal.target)}. Time to set the next one?`
          : `All ${formatMoneyWhole(goal.target)} of it. Nicely done.`,
        score: 85,
      })
    } else if (row.status === 'behind' && row.monthlyNeeded && goal.dueDate) {
      candidates.push({
        id: `goal-behind-${goal.id}`,
        tone: 'warning',
        title: `${goal.name} is falling behind`,
        body: saving
          ? `To reach ${formatMoneyWhole(goal.target)} by ${formatDayYear(goal.dueDate)}, put away about ${formatMoneyWhole(row.monthlyNeeded)} a month.`
          : `To clear it by ${formatDayYear(goal.dueDate)}, pay about ${formatMoneyWhole(row.monthlyNeeded)} a month.`,
        score: 80,
      })
    } else if (row.thisMonth > 0) {
      candidates.push({
        id: `goal-progress-${goal.id}`,
        tone: 'positive',
        title: saving
          ? `${formatMoneyWhole(row.thisMonth)} into ${goal.name} this month`
          : `${formatMoneyWhole(row.thisMonth)} off ${goal.name} this month`,
        body: `You're ${formatPercent(row.progress)} of the way there.`,
        score: 50,
      })
    }
  }

  const total = d.totals.spent
  if (total.change !== null && total.previous !== null && Math.abs(total.change) >= 0.05) {
    const difference = Math.abs(total.current - total.previous)
    const up = total.change > 0
    candidates.push({
      id: 'total-change',
      tone: up ? 'warning' : 'positive',
      title: `Spending is ${up ? 'up' : 'down'} ${formatPercent(Math.abs(total.change))}`,
      body: `That's ${formatMoneyWhole(difference)} ${up ? 'more' : 'less'} than ${comparedTo}.`,
      score: 60 + Math.min(30, Math.abs(total.change) * 100),
    })
  }

  const movers = d.categories
    .filter((c) => c.previous !== null && c.previous > 0 && c.change !== null)
    .map((c) => ({ ...c, difference: c.spent - (c.previous ?? 0) }))
    .filter((c) => Math.abs(c.difference) >= 30_000 && Math.abs(c.change ?? 0) >= 0.15)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
  const mover = movers[0]
  if (mover && mover.change !== null) {
    const up = mover.difference > 0
    const top = topMerchant(spends, mover.category)
    candidates.push({
      id: `mover-${mover.category}`,
      tone: up ? 'warning' : 'positive',
      title: `${label(mover.category)} is ${up ? 'up' : 'down'} ${formatPercent(Math.abs(mover.change))}`,
      body: `${formatMoneyWhole(Math.abs(mover.difference))} ${up ? 'more' : 'less'} than ${comparedTo}${up && top ? `, mostly at ${top}` : ''}.`,
      category: mover.category,
      score: 70,
    })
  }

  for (const p of d.recurring.payments) {
    if (p.previousAmount !== null && p.amount > p.previousAmount) {
      candidates.push({
        id: `price-${p.merchant}`,
        tone: 'warning',
        title: `${p.merchant} went up to ${formatMoneyWhole(p.amount)}`,
        body: `It was ${formatMoneyWhole(p.previousAmount)} a month: ${formatMoneyWhole((p.amount - p.previousAmount) * 12)} more a year.`,
        category: p.category,
        score: 75,
      })
    }
  }

  const subscriptions = d.recurring.payments.filter((p) => p.kind === 'subscription')
  if (subscriptions.length >= 2) {
    const names = subscriptions.map((p) => p.merchant)
    const shown = names.slice(0, 3).join(', ')
    candidates.push({
      id: 'subscriptions',
      tone: 'neutral',
      title: `${formatMoneyWhole(sum(subscriptions.map((p) => p.amount)))} a month on ${subscriptions.length} subscriptions`,
      body: names.length > 3 ? `${shown} and ${names.length - 3} more.` : `${shown}.`,
      category: 'subscriptions',
      score: 40,
    })
  }

  const cancelled = d.recurring.cancelled[0]
  if (cancelled) {
    candidates.push({
      id: `cancelled-${cancelled.merchant}`,
      tone: 'positive',
      title: `No more ${cancelled.merchant}`,
      body: `Its last charge was on ${formatDay(cancelled.lastDate)}, which saves you ${formatMoneyWhole(cancelled.amount)} a month.`,
      category: 'subscriptions',
      score: 45,
    })
  }

  const discretionary = spends.filter((t) => DISCRETIONARY.has(t.category as SpendingCategory))
  const discretionaryTotal = sum(discretionary.map(spendOf))
  if (discretionaryTotal >= 50_000) {
    const share = sum(discretionary.filter((t) => isWeekend(t.date)).map(spendOf)) / discretionaryTotal
    if (share >= 0.4) {
      candidates.push({
        id: 'weekends',
        tone: 'neutral',
        title: 'Weekends cost the most',
        body: `${formatPercent(share)} of your eating out, shopping, entertainment and travel spending happened on a Saturday or Sunday.`,
        score: 30,
      })
    }
  }

  const biggest = [...spends].sort((a, b) => spendOf(b) - spendOf(a)).find((t) => t.category !== 'home')
  if (biggest) {
    candidates.push({
      id: 'biggest',
      tone: 'neutral',
      title: `Biggest purchase: ${formatMoneyWhole(spendOf(biggest))}`,
      body: `${biggest.merchant} on ${formatDay(biggest.date)}, in ${label(biggest.category).toLowerCase()}.`,
      category: biggest.category === 'income' ? undefined : (biggest.category as SpendingCategory),
      score: 20,
    })
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ score: _score, ...insight }) => insight)
}

function topMerchant(spends: Transaction[], category: SpendingCategory) {
  const totals = new Map<string, number>()
  for (const t of spends) if (t.category === category) totals.set(t.merchant, (totals.get(t.merchant) ?? 0) + spendOf(t))
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}
