import { addDays, addMonths, daysBetween, formatDayYear, isIsoDate } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import { formatMoney, formatMoneyInput, parseMoneyInput, type MoneyParseOptions } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { Budget } from '~/lib/spending/schema'

/** Budget and goal names, as the schema stores them. */
export const NAME_MAX = 40
/** A budget between dates runs a year at most; a monthly budget suits anything longer. */
export const BUDGET_MAX_DAYS = 366
/** How far back a budget between dates may start (a trip just taken), in months. */
export const BUDGET_START_BACK_MONTHS = 12
/** How far ahead it may end, in months. */
export const BUDGET_END_AHEAD_MONTHS = 24
/** How far ahead a goal's date may be, in years (a home loan's term). */
export const GOAL_DUE_AHEAD_YEARS = 40

/** A money field's problem, with its own words for an empty field. */
export function amountProblem(text: string, empty: string, options: MoneyParseOptions = {}): { cents: number | null; error?: string } {
  const read = parseMoneyInput(text, options)
  if (read.error && text.trim() === '') return { cents: null, error: empty }
  return read
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('en-ZA') === b.trim().toLocaleLowerCase('en-ZA')

export const SAVE_FAILED = 'That didn’t save. Please try again.'

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`

/** A saved amount as the text its field starts with, to the cent (1 234,56). */
export const toRands = (cents: number) => formatMoneyInput(cents)

/** Deletes the edited item and closes the dialog, or shows why not; null when nothing to delete. */
export function removerFor<T>(
  initial: T | undefined,
  onDelete: ((item: T) => Promise<void>) | undefined,
  onClose: () => void,
  setBusy: (busy: boolean) => void,
  setError: (message: string | null) => void,
) {
  if (!initial || !onDelete) return null
  return async () => {
    setBusy(true)
    setError(null)
    try {
      await onDelete(initial)
      onClose()
    } catch (error) {
      setError(errorText(error, SAVE_FAILED))
    } finally {
      setBusy(false)
    }
  }
}

export type BudgetDraft = {
  category: SpendingCategory | ''
  name: string
  amount: string
  repeat: 'monthly' | 'dates'
  from: string
  to: string
}

export type BudgetField = 'category' | 'name' | 'amount' | 'from' | 'to'
export type BudgetErrors = Partial<Record<BudgetField, string>>

export type BudgetContext = {
  today: string
  /** The category already has another monthly budget. */
  categoryTaken: boolean
  /** The dates the budget had before this edit: kept dates aren't held to today's limits. */
  initialDates?: { from: string; to: string }
  /** A date input holds a half-typed date. */
  unfinished?: { from?: boolean; to?: boolean }
}

/** Earliest start and latest end a budget between dates can have, from today. */
export const budgetDateBounds = (today: string) => ({
  earliest: addMonths(today, -BUDGET_START_BACK_MONTHS),
  latest: addMonths(today, BUDGET_END_AHEAD_MONTHS),
})

export function checkBudget(draft: BudgetDraft, ctx: BudgetContext): { errors: BudgetErrors; limit: number | null } {
  const errors: BudgetErrors = {}
  const name = draft.name.trim()

  if (draft.repeat === 'monthly' && draft.category && ctx.categoryTaken) {
    errors.category = `${CATEGORY_LABELS[draft.category]} already has a monthly budget.`
  }

  if (!draft.category && !name) errors.name = 'Name it, e.g. “Date nights”, or pick a category.'
  else if (name.length > NAME_MAX) errors.name = `Keep the name to ${NAME_MAX} characters.`

  const limit = amountProblem(draft.amount, 'Enter a limit, like 3 000.')
  if (limit.error) errors.amount = limit.error

  if (draft.repeat === 'dates') {
    const { earliest, latest } = budgetDateBounds(ctx.today)
    const kept = ctx.initialDates
    if (ctx.unfinished?.from) errors.from = 'Finish the start date: day, month and year.'
    else if (!isIsoDate(draft.from)) errors.from = 'Pick a start date.'
    else if (draft.from < earliest && draft.from !== kept?.from) errors.from = `Pick a start date from ${formatDayYear(earliest)} on.`

    if (ctx.unfinished?.to) errors.to = 'Finish the end date: day, month and year.'
    else if (!isIsoDate(draft.to)) errors.to = 'Pick an end date.'
    else if (draft.to > latest && draft.to !== kept?.to) errors.to = `Pick an end date by ${formatDayYear(latest)}.`

    if (!errors.from && !errors.to) {
      if (draft.to < draft.from) errors.to = 'The end date can’t be before the start date.'
      else if (daysBetween(draft.from, draft.to) > BUDGET_MAX_DAYS) errors.to = 'Keep it to a year or less. For longer, a monthly budget fits better.'
    }
  }

  return { errors, limit: limit.error ? null : limit.cents }
}

export type GoalDraft = {
  kind: 'save' | 'debt'
  name: string
  target: string
  start: string
  dueDate: string
  accountId: string
}

export type GoalField = 'name' | 'target' | 'start' | 'due' | 'account'
export type GoalErrors = Partial<Record<GoalField, string>>

export type GoalContext = {
  today: string
  /** Names of the other goals, so a transaction's goal is never ambiguous. */
  otherNames: string[]
  /** Cards a debt can be linked to. */
  accountIds: string[]
  /** The date before this edit: a date that has passed can stay while other things change. */
  initialDueDate?: string
  /** The due date input holds a half-typed date. */
  dueUnfinished?: boolean
}

export const latestGoalDate = (today: string) => addMonths(today, GOAL_DUE_AHEAD_YEARS * 12)

export function checkGoal(draft: GoalDraft, ctx: GoalContext): { errors: GoalErrors; target: number | null; start: number } {
  const errors: GoalErrors = {}
  const saving = draft.kind === 'save'
  const name = draft.name.trim()

  if (!name) errors.name = saving ? 'Name it, e.g. “Holiday fund”.' : 'Name it, e.g. “Credit card”.'
  else if (name.length > NAME_MAX) errors.name = `Keep the name to ${NAME_MAX} characters.`
  else if (ctx.otherNames.some((other) => sameName(other, name))) errors.name = `You already have a goal called “${name}”.`

  const target = amountProblem(draft.target, saving ? 'How much do you want to save?' : 'How much do you owe right now?')
  if (target.error) errors.target = target.error

  let start = 0
  if (saving) {
    const read = parseMoneyInput(draft.start, { required: false, allowZero: true })
    if (read.error) errors.start = read.error
    else if (read.cents !== null && target.cents !== null && !target.error && read.cents > target.cents)
      errors.start = `That’s more than the goal of ${formatMoney(target.cents)}.`
    else start = read.cents ?? 0
  }

  if (ctx.dueUnfinished) errors.due = 'Finish the date (day, month and year), or clear it.'
  else if (draft.dueDate !== '') {
    const latest = latestGoalDate(ctx.today)
    const kept = draft.dueDate === ctx.initialDueDate
    if (!isIsoDate(draft.dueDate)) errors.due = 'Pick a real date, or leave it empty.'
    else if (draft.dueDate <= ctx.today && !kept) errors.due = `Pick a date from ${formatDayYear(addDays(ctx.today, 1))} on.`
    else if (draft.dueDate > latest && !kept) errors.due = `Pick a date by ${formatDayYear(latest)}.`
  }

  if (!saving && draft.accountId && !ctx.accountIds.includes(draft.accountId)) {
    errors.account = 'That card isn’t connected any more. Pick another, or don’t link one.'
  }

  return { errors, target: target.error ? null : target.cents, start }
}

/** One suggested budget's amount: required and above R 0 once it's ticked. */
export const suggestionProblem = (text: string) => amountProblem(text, 'Enter a limit, like 3 000.')

/** Another monthly budget (not `self`) on this category: one per category keeps the totals honest. */
export function monthlyBudgetFor(d: Pick<Dashboard, 'budgets'>, category: SpendingCategory | '', self?: string): Budget | undefined {
  if (!category) return undefined
  return d.budgets.rows.find((r) => r.budget.period.kind === 'monthly' && r.category === category && r.id !== self)?.budget
}

/** Monthly category budgets from the customer's three-month averages, for categories without one. */
export function suggestedBudgets(d: Dashboard): Budget[] {
  const covered = new Set(d.budgets.rows.filter((r) => r.budget.period.kind === 'monthly').map((r) => r.category))
  return SPENDING_CATEGORIES.flatMap((category) => {
    const limit = d.budgets.suggestions[category]
    if (!limit || covered.has(category)) return []
    return [{ id: newId('bud'), name: '', category, limit, period: { kind: 'monthly' as const } }]
  })
}
