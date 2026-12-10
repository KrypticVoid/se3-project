import type { DateRange, IsoDate, MonthKey } from '~/lib/dates'
import type { Category, SpendingCategory } from '../categories'
import type { LineId, LineKind } from '../chart-lines'
import type { MerchantHint } from '../classify'
import type { DebtInterest } from '../interest'
import type { Granularity, PeriodWindow } from '../periods'
import type { SafeToSpend } from '../safe-to-spend'
import type {
  Account,
  Budget,
  Budgets,
  Goal,
  GoalLinks,
  Goals,
  HiddenTransaction,
  Overrides,
  Period,
  Statement,
  Transaction,
} from '../schema'

// The shapes the dashboard is built from and built into.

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
  /** The same running total at the matching step of the period before; null with nothing to compare. */
  previous: number | null
}

/** Totals start at 0 and can sit beside the period before; balances say where something stood. */
export type ChartLine = {
  id: LineId
  kind: LineKind
  /** At the left edge: 0 for totals; for balances the day before, or null if nothing was tracked. */
  start: number | null
  /** At each step's end; null for steps to come and, for balances, before tracking began. */
  values: (number | null)[]
  /** Totals only: the period before at the matching step; null with nothing to compare. */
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

/** A line with nothing to show (no food bought, no debt tracked) is absent. */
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
  /** The account the latest charge came from. */
  accountId: string
}

export type CancelledPayment = { merchant: string; amount: number; lastDate: IsoDate }

export type BudgetStatus = 'ok' | 'near' | 'over'

export type BudgetRow = {
  id: string
  name: string
  category: SpendingCategory | null
  budget: Budget
  /** The stretch of dates being counted now: this month, or the budget's own dates. */
  window: DateRange
  phase: 'upcoming' | 'active' | 'ended'
  periodLabel: string
  limit: number
  spent: number
  /** By the window's end: what's spent, plus the day-to-day pace for the days left. */
  projected: number
  ratio: number
  remaining: number
  daysLeft: number
  status: BudgetStatus
  /** Each day from the window's first to today (or its last, once over); empty before it starts. */
  days: BudgetDay[]
  /** How many days the window has, both ends included. */
  windowDays: number
  /** Per day from today to the end, today included; null when not running or nothing's left. */
  perDay: number | null
  /** Debit orders and subscriptions already in `spent`; the rest is day-to-day spending. */
  fixed: number
  /** Where most of it went: up to two merchants, most first. */
  topMerchants: { merchant: string; spent: number }[]
  /** Monthly budgets only: the whole month before; null without that month's history. */
  lastMonth: number | null
}

/** `fixed`: how much of `spent` was regular payments. */
export type BudgetDay = { spent: number; count: number; fixed: number }

export type GoalStatus = 'done' | 'on-track' | 'behind' | 'open'

/** Where a goal stood after a day's moves. `level`: savings in the pot, or the part of a debt paid off. */
export type GoalPoint = { date: IsoDate; level: number; moves: number }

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
  /** Cents a month over the last three months (or since tracking began); null under two weeks in. */
  pace: number | null
  /** When it gets there at that pace; null when it's done, not moving, or more than ten years out. */
  projectedDate: IsoDate | null
  /** A goal that's done: the day of the move that got it there. */
  reachedOn: IsoDate | null
  /** Debts with an interest rate: what it costs and how soon it clears. */
  interest: DebtInterest | null
  /** Each day something moved it, oldest first. */
  history: GoalPoint[]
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
  /** Counts towards `goalId` via a link, not as its own entry; money out is then savings or debt. */
  goalLinked?: true
}

export type Dashboard = {
  period: Period
  asOf: IsoDate
  window: PeriodWindow
  comparable: boolean
  totals: { spent: Delta; income: Delta; dailyAverage: Delta; purchases: Delta }
  /** Includes recurring payments, so the last running total is the headline figure. */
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
  /** Until payday, from the everyday accounts' balance; null without one the bank reports. */
  safeToSpend: SafeToSpend | null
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
  /** No transactions in any period (removed bank ones don't count): nothing to show yet. */
  empty: boolean
  /** Removed bank transactions, for "Bring back" on Accounts. */
  hidden: HiddenTransaction[]
  /** In effect only: links to a removed goal or a transaction that can't take one are left out. */
  goalLinks: GoalLinks
  /** Everything up to today, newest first, for finding one to count towards a goal. */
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
  /** Already left out of `transactions`; passed through for Accounts. */
  hidden?: HiddenTransaction[]
  /** Transactions the customer counts towards a goal (transaction id -> goal id). */
  goalLinks?: GoalLinks
}
