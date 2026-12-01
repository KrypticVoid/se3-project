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
import { formatMoneyWhole, formatPercent, roundCents, roundDownCents, roundUpCents } from '~/lib/money'
import {
  CATEGORY_LABELS,
  DISCRETIONARY,
  FOOD_CATEGORIES,
  isSpendingCategory,
  SPENDING_CATEGORIES,
  type Category,
  type SpendingCategory,
} from './categories'
import type { MerchantHint } from './classify'
import { categoryLine, type LineId, type LineKind } from './lines'
import { periodWindow, type Granularity, type PeriodWindow } from './periods'
import type { Account, Budget, Budgets, Goal, GoalLinks, Goals, HiddenTransaction, Overrides, Period, Statement, Transaction } from './schema'

// Pure functions: transactions in, dashboard view model out. The browser runs
// this after opening the customer's vault with their key (src/lib/spending/client.ts);
// no server ever sees the transactions.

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

/**
 * One line the overview chart can draw, step for step with the series buckets.
 * Running totals (kind 'total') start at 0 and can sit beside the period
 * before; balances (kind 'balance') say where something stood at each step's end.
 */
export type ChartLine = {
  id: LineId
  kind: LineKind
  /** Where the line stands at the chart's left edge: 0 for totals; for balances the day before, or null if nothing was tracked yet. */
  start: number | null
  /** At the end of each step; null for steps still to come and, for balances, before tracking began. */
  values: (number | null)[]
  /** Totals only: the same running total at the matching step of the period before; null when there's nothing to compare. */
  previous: (number | null)[] | null
  /** Totals only: what each step added (can be negative for "left over"). */
  steps: number[] | null
  /** Spending and money in: how many transactions made each step. */
  counts: number[] | null
  /** Balances: goals that started being tracked inside the chart, at the step they joined. */
  joins: { index: number; name: string }[]
  /** Balances: the day the earliest goal started being tracked. */
  since: IsoDate | null
}

/** The lines on offer this period, by id. A line with nothing to show (no food bought, no debt tracked) is absent. */
export type ChartLines = Partial<Record<LineId, ChartLine>>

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
  /**
   * Each day of the window so far, from its first day to today (or to its last
   * day once it's over): what counted towards it. Empty before it starts.
   */
  days: BudgetDay[]
  /** How many days the window has, both ends included. */
  windowDays: number
  /** What can go each day from today to the end, today included; null when it isn't running or nothing is left. */
  perDay: number | null
  /** The regular payments (debit orders, subscriptions) already in `spent`; the rest is day-to-day spending. */
  fixed: number
  /** Where most of it went: up to two merchants, most first. */
  topMerchants: { merchant: string; spent: number }[]
  /** Monthly budgets: what counted towards it over the whole month before; null for dated budgets or without that month's history. */
  lastMonth: number | null
}

export type BudgetDay = { spent: number; count: number }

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
  /** When tracking began: the day it was set up, or its first move if that came earlier. */
  since: IsoDate
  /**
   * Progress per month lately, in cents: the average over the last three months,
   * or since tracking began if that's shorter. Negative when it went backwards;
   * null with under two weeks to go on.
   */
  pace: number | null
  /** When it gets there at that pace; null when it's done, not moving, or more than ten years out. */
  projectedDate: IsoDate | null
  /** A goal that's done: the day of the move that got it there. */
  reachedOn: IsoDate | null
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
  /**
   * The customer counts it towards `goalId` (a goal link, src/lib/spending/goal-links.ts)
   * rather than it being an entry made for the goal. Money out it then moves
   * is filed as savings or debt, not spending.
   */
  goalLinked?: true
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
   * running total is the headline figure. `lines` holds every line the chart
   * can follow this period (all spending, food, a category, money in, debt…),
   * only those with something to show.
   */
  series: { granularity: Granularity; buckets: SeriesBucket[]; recurring: number; lines: ChartLines }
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
  /** No transactions at all, in any period (bank ones the customer removed don't count): nothing to show yet. */
  empty: boolean
  /** Bank transactions the customer removed from ORORA (their bank still has them), for "Bring back" on Accounts. */
  hidden: HiddenTransaction[]
  /** The goal links in effect (transaction id -> goal id); ones to a removed goal or a transaction that can't take one are left out. */
  goalLinks: GoalLinks
  /** Every transaction on the device up to today, newest first: for finding one to count towards a goal. */
  allTransactions: DashboardTransaction[]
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
  /** Bank transactions the customer removed; already left out of `transactions`, passed through for Accounts. */
  hidden?: HiddenTransaction[]
  /** Transactions the customer counts towards a goal (transaction id -> goal id). */
  goalLinks?: GoalLinks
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

  const shown: DashboardTransaction[] = input.transactions
    .filter((t) => t.date <= asOf)
    .map((t) => {
      const override = t.amount < 0 ? input.overrides[t.id] : undefined
      return override && override !== t.category
        ? { ...t, category: override, bankCategory: t.category, recategorized: true }
        : { ...t, bankCategory: t.category, recategorized: false }
    })
  // Goal links next, so every goal, budget and line below sees the transaction as it counts.
  const accepted = acceptedGoalLinks(shown, input.goalLinks, input.goals)
  const goalLinks: GoalLinks = {}
  const transactions: DashboardTransaction[] = shown
    .map((t) => {
      const linked = accepted.get(t.id)
      if (!linked) return t
      goalLinks[t.id] = linked.id
      return withGoalLink(t, linked)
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
    dailyAverage: delta(roundCents(spent / days), roundCents(previousSpent / previousDays), comparable),
    purchases: delta(currentSpends.length, previousSpends.length, comparable),
  }

  const recurring = detectRecurring(transactions, asOf)
  const recurringIds = new Set(recurring.chargeIds)
  const dayToDay = currentSpends.filter((t) => !recurringIds.has(t.id))
  const buckets = buildSeries(window, asOf, transactions, comparable)
  const series = {
    granularity: window.granularity,
    buckets,
    recurring: sum(currentSpends.filter((t) => recurringIds.has(t.id)).map(spendOf)),
    lines: buildLines(window, asOf, transactions, input.goals, comparable, buckets),
  }
  const categories = buildCategories(currentSpends, previousSpends, spent, comparable)
  // Debit orders already have their own list; merchants is about where purchases happen.
  const merchants = buildMerchants(dayToDay)
  const budgets = buildBudgets(transactions, input.budgets, asOf, recurringIds, input.historyFrom)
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
    empty: transactions.length === 0,
    hidden: input.hidden ?? [],
    goalLinks,
    allTransactions: transactions,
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

/* ----------------------------------------------------------- chart lines */

/** The step a date falls in (steps are sorted and don't overlap), or -1. A binary search, so every line is one pass. */
function stepIndex(buckets: Pick<SeriesBucket, 'from' | 'to'>[], date: IsoDate) {
  let low = 0
  let high = buckets.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const bucket = buckets[mid]!
    if (date < bucket.from) high = mid - 1
    else if (date > bucket.to) low = mid + 1
    else return mid
  }
  return -1
}

type Tally = { steps: number[]; counts: number[] }

/**
 * What every running-total line added at each step, in one pass over the
 * transactions in `range`: spending (all, by category, food), money in, what's
 * left over, net paid towards debt, and net put into savings goals.
 */
function tallyTotals(buckets: Pick<SeriesBucket, 'from' | 'to'>[], transactions: Transaction[], range: DateRange, saveGoals: Goal[]) {
  const tallies = new Map<LineId, Tally>()
  const add = (id: LineId, i: number, amount: number, counted: boolean) => {
    let tally = tallies.get(id)
    if (!tally) {
      tally = { steps: buckets.map(() => 0), counts: buckets.map(() => 0) }
      tallies.set(id, tally)
    }
    tally.steps[i]! += amount
    if (counted) tally.counts[i]! += 1
  }
  for (const t of transactions) {
    if (!inRange(t.date, range)) continue
    const i = stepIndex(buckets, t.date)
    if (i < 0) continue
    if (isSpend(t)) {
      const category = t.category as SpendingCategory
      add('spent', i, spendOf(t), true)
      add(categoryLine(category), i, spendOf(t), true)
      if (FOOD_CATEGORIES.includes(category)) add('food', i, spendOf(t), true)
      add('left', i, t.amount, false)
    } else if (isIncome(t)) {
      add('in', i, t.amount, true)
      add('left', i, t.amount, false)
    }
    // Paying debt off is a negative amount; borrowing more takes the line back down.
    if (t.category === 'debt') add('paid-debt', i, -t.amount, false)
    for (const goal of saveGoals) {
      const effect = goalEffect(t, goal)
      if (effect) add('saved-in', i, effect, false)
    }
  }
  return tallies
}

const running = (steps: number[]) => {
  let total = 0
  return steps.map((step) => (total += step))
}

/**
 * Where the customer's debts or savings goals stood at the day before the chart
 * starts and at the end of every step, by the same rules as the goals list:
 * a goal counts from the day it was set up, a debt never goes below zero.
 */
function buildBalance(
  kind: Goal['kind'],
  id: 'owed' | 'saved',
  goals: Goals,
  transactions: Transaction[],
  window: PeriodWindow,
  asOf: IsoDate,
  buckets: SeriesBucket[],
): ChartLine | undefined {
  const tracked = goals.filter((g) => g.kind === kind)
  if (!tracked.length) return undefined

  // Each goal's moves in date order, swept once as the dates move forward.
  const sweeps = tracked.map((goal) => ({
    goal,
    moves: transactions
      .flatMap((t) => {
        const effect = goalEffect(t, goal)
        return effect ? [{ date: t.date, effect }] : []
      })
      .sort((a, b) => a.date.localeCompare(b.date)),
    at: 0,
    moved: 0,
  }))
  const levelAt = (date: IsoDate) => {
    let level: number | null = null
    for (const sweep of sweeps) {
      while (sweep.at < sweep.moves.length && sweep.moves[sweep.at]!.date <= date) sweep.moved += sweep.moves[sweep.at++]!.effect
      if (sweep.goal.createdAt > date) continue
      const { goal, moved } = sweep
      level = (level ?? 0) + (kind === 'save' ? Math.max(0, goal.startAmount + moved) : Math.max(0, goal.target - moved))
    }
    return level
  }

  const start = levelAt(addDays(window.chart.from, -1))
  const values = buckets.map((b) => (b.future ? null : levelAt(b.to < asOf ? b.to : asOf)))
  const joins = tracked
    .filter((g) => inRange(g.createdAt, window.chart))
    .map((g) => ({ index: stepIndex(buckets, g.createdAt), name: g.name }))
    .filter((j) => j.index >= 0 && values[j.index] !== null)
    .sort((a, b) => a.index - b.index)
  const since = tracked.map((g) => g.createdAt).sort()[0] ?? null
  return { id, kind: 'balance', start, values, previous: null, steps: null, counts: null, joins, since }
}

/**
 * Every line the overview chart can follow this period, step for step with
 * `buckets`. Built from the same transactions as everything else (with the
 * customer's category changes), so a purchase moved to Groceries moves into
 * Food too. Running totals line up with the period before exactly as the
 * all-spending series does.
 */
function buildLines(
  window: PeriodWindow,
  asOf: IsoDate,
  transactions: Transaction[],
  goals: Goals,
  comparable: boolean,
  buckets: SeriesBucket[],
): ChartLines {
  const saveGoals = goals.filter((g) => g.kind === 'save')
  const debtGoals = goals.filter((g) => g.kind === 'debt')
  const now = tallyTotals(buckets, transactions, window.range, saveGoals)

  const previousRange =
    window.granularity === 'day' ? { from: window.previous.from, to: endOfMonth(window.previous.from) } : window.previous
  const beforeBuckets = bucketsFor(previousRange, window.granularity, previousRange.to)
  const before = tallyTotals(beforeBuckets, transactions, previousRange, saveGoals)

  const total = (id: LineId, counted: boolean): ChartLine => {
    const steps = now.get(id)?.steps ?? buckets.map(() => 0)
    const sums = running(steps)
    // The period before has its own number of steps (30 days against 31); past its end there's no partner.
    const previousSums = running(before.get(id)?.steps ?? beforeBuckets.map(() => 0))
    return {
      id,
      kind: 'total',
      start: 0,
      values: buckets.map((b, i) => (b.future ? null : (sums[i] ?? null))),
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

/** The two merchants with the most spend among these purchases, most first. */
function topMerchantsOf(spends: Transaction[]) {
  const totals = new Map<string, number>()
  for (const t of spends) totals.set(t.merchant, (totals.get(t.merchant) ?? 0) + spendOf(t))
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([merchant, spent]) => ({ merchant, spent }))
}

function buildBudgets(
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
    const projected = elapsed >= 3 ? spent + roundCents((variable / elapsed) * daysLeft) : spent
    const ratio = spent / budget.limit
    // "Near" means more spending is still likely: a budget of fixed charges already paid is simply done.
    const stillSpending = phase === 'active' && variable > 0
    const status: BudgetStatus =
      spent > budget.limit
        ? 'over'
        : phase === 'active' && (projected > budget.limit || (ratio >= 0.9 && stillSpending))
          ? 'near'
          : 'ok'

    // Day by day up to today (the whole window once it's over), for the budget's pace chart.
    const shown = phase === 'upcoming' ? 0 : phase === 'ended' ? daysBetween(window.from, window.to) : elapsed
    const days: BudgetDay[] = Array.from({ length: shown }, () => ({ spent: 0, count: 0 }))
    for (const t of counted) {
      const slot = days[daysBetween(window.from, t.date) - 1]
      if (!slot) continue
      slot.spent += spendOf(t)
      slot.count += 1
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
      // Today counts: what's bought today is already in `spent`. An allowance, so it rounds down (lib/money).
      perDay: phase === 'active' && remaining > 0 ? roundDownCents(remaining / (daysLeft + 1)) : null,
      fixed: spent - variable,
      topMerchants: topMerchantsOf(counted),
      lastMonth:
        budget.period.kind === 'monthly' && lastMonthKnown
          ? sum(transactions.filter((t) => inRange(t.date, lastMonthRange) && countsToward(t, budget)).map(spendOf))
          : null,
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
    if (total > 0) suggestions[category] = roundUpCents(total / lastThree.length, R100)
  }

  return { month, day, daysInMonth: length, rows, monthSpent, suggestions }
}

/**
 * The debt goal that already counts this transaction by itself, because it
 * follows the transaction's account (a credit card's purchases add to what's
 * owed). Only for transactions not made for a goal.
 */
export function followingGoal(
  t: Pick<Transaction, 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'>,
  goals: readonly Goal[],
): Goal | undefined {
  if (t.goalId !== undefined) return undefined
  return goals.find((goal) => goal.kind === 'debt' && goal.accountId !== undefined && goalEffect(t, goal) !== 0)
}

/**
 * The goal a transaction counts towards through a goal link, or undefined when
 * the link doesn't apply:
 * - the goal no longer exists;
 * - the transaction was made for a goal of its own (an entry added for it);
 * - a debt goal already counts it because it follows its account. A link never
 *   takes a transaction away from that goal; money in on that account (a
 *   payment) may be linked to that same goal, and then counts once, as a payment.
 */
/** Two sides of one move between the customer's own accounts: the same size, opposite ways, a few days apart. */
export const mirrors = (
  a: Pick<Transaction, 'id' | 'accountId' | 'amount' | 'date'>,
  b: Pick<Transaction, 'id' | 'accountId' | 'amount' | 'date'>,
) =>
  a.id !== b.id &&
  a.accountId !== b.accountId &&
  a.amount === -b.amount &&
  Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 3 * 86_400_000

/**
 * The links that count, by transaction id. The app never offers the second side
 * of a move once the first counts, but two devices working from older copies
 * could still link both; then only the earlier side (by date, then id) counts,
 * so one transfer can never move a goal twice.
 */
function acceptedGoalLinks(
  transactions: readonly DashboardTransaction[],
  links: GoalLinks | undefined,
  goals: Goals,
): Map<string, Goal> {
  const accepted = new Map<string, Goal>()
  if (!links) return accepted
  const candidates = transactions
    .map((t) => ({ t, goal: linkedGoal(t, links, goals) }))
    .filter((c): c is { t: DashboardTransaction; goal: Goal } => c.goal !== undefined)
    .sort((a, b) => (a.t.date === b.t.date ? a.t.id.localeCompare(b.t.id) : a.t.date.localeCompare(b.t.date)))
  const bySize = new Map<number, DashboardTransaction[]>()
  for (const { t, goal } of candidates) {
    const size = Math.abs(t.amount)
    const same = bySize.get(size) ?? []
    if (same.some((other) => mirrors(other, t))) continue
    same.push(t)
    bySize.set(size, same)
    accepted.set(t.id, goal)
  }
  return accepted
}

export function linkedGoal(
  t: Pick<Transaction, 'id' | 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'>,
  links: GoalLinks | undefined,
  goals: readonly Goal[],
): Goal | undefined {
  const goalId = links?.[t.id]
  if (!goalId || t.goalId !== undefined) return undefined
  const goal = goals.find((g) => g.id === goalId)
  if (!goal) return undefined
  const follower = followingGoal(t, goals)
  if (follower && !(follower.id === goal.id && t.amount > 0)) return undefined
  return goal
}

/**
 * A transaction as it counts once linked to a goal: it points at the goal, and
 * money out that was filed as spending becomes savings (or debt) instead, as
 * moving money into a goal isn't spending. Money in keeps its category.
 */
export function withGoalLink<T extends DashboardTransaction>(t: T, goal: Pick<Goal, 'id' | 'kind'>): T {
  const moved = t.amount < 0 && isSpendingCategory(t.category)
  return { ...t, goalId: goal.id, goalLinked: true, ...(moved ? { category: goal.kind === 'save' ? 'savings' : 'debt' } : {}) }
}

/**
 * How far a transaction moves a goal, in cents. Positive is progress: money into
 * a savings pot, or debt paid down. Negative is a step back: savings taken out,
 * money borrowed, or a purchase made on a linked credit account.
 *
 * A transaction linked to a goal (`goalLinked`) is progress by its whole size,
 * whichever way it went: money moved into the pot, or a payment off the debt
 * (from the account that paid, or arriving on the card). It moves that goal
 * only, and once: no other goal's rules see it.
 */
export function goalEffect(
  t: Pick<Transaction, 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source'> & { goalLinked?: boolean },
  goal: Goal,
): number {
  if (t.goalLinked) return t.goalId === goal.id ? Math.abs(t.amount) : 0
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

/** The average month, for turning a daily rate into a monthly one and back. */
const DAYS_PER_MONTH = 30.44
/** A goal's pace looks back this many months at most, so an old burst doesn't speak for today. */
const PACE_MONTHS = 3
/** Under two weeks of history says too little to project from. */
const MIN_PACE_DAYS = 14
/** Further out than ten years isn't a date anyone plans by. */
const MAX_PROJECTION_DAYS = 3653

/**
 * How a goal has been moving lately and where that leads: progress per month
 * over the last three months (or since tracking began, if that's shorter), the
 * date it gets there at that pace, and, for a goal that's done, the day it did.
 */
function goalPace(goal: Goal, moves: { date: IsoDate; effect: number }[], remaining: number, asOf: IsoDate) {
  const sorted = [...moves].sort((a, b) => a.date.localeCompare(b.date))
  const first = sorted[0]
  const since = first && first.date < goal.createdAt ? first.date : goal.createdAt

  const lookback = addDays(addMonths(asOf, -PACE_MONTHS), 1)
  const from = since > lookback ? since : lookback
  const span = daysBetween(from, asOf)
  const moved = sum(sorted.filter((m) => m.date >= from).map((m) => m.effect))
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
    for (const m of sorted) {
      level += m.effect
      const now = reached(level)
      if (now && !wasReached) reachedOn = m.date
      wasReached = now
    }
    reachedOn ??= since
  }
  return { since, pace, projectedDate, reachedOn }
}

function buildGoals(transactions: DashboardTransaction[], goals: Goals, asOf: IsoDate): GoalRow[] {
  const month = monthKey(asOf)
  return goals.map((goal) => {
    let moved = 0
    let thisMonth = 0
    let lastActivity: IsoDate | null = null
    const moves: { date: IsoDate; effect: number }[] = []
    for (const t of transactions) {
      const effect = goalEffect(t, goal)
      if (!effect) continue
      moved += effect
      moves.push({ date: t.date, effect })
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
      monthlyNeeded = roundUpCents(remaining / monthsLeft, 100)
      // Where an even pace from the start date would be by now.
      const span = daysBetween(goal.createdAt, goal.dueDate)
      const elapsed = Math.min(1, Math.max(0, daysBetween(goal.createdAt, asOf) / Math.max(span, 1)))
      const startedAt = saving ? goal.startAmount / goal.target : 0
      const expected = startedAt + (1 - startedAt) * elapsed
      status = asOf > goal.dueDate || progress + 0.05 < expected ? 'behind' : 'on-track'
    }
    return { goal, current, progress, remaining, thisMonth, monthlyNeeded, status, lastActivity, ...goalPace(goal, moves, remaining, asOf) }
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
