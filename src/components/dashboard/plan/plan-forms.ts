import { addDays, daysBetween, formatDayYear, isIsoDate } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import { formatMoney, formatMoneyInput, parseMoneyInput, type MoneyParseOptions } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { MAX_INTEREST_RATE } from '~/lib/spending/interest'
import { BUDGET_MAX_DAYS, budgetDateBounds, latestGoalDate, newId, sameName } from '~/lib/spending/plan-rules'
import type { Budget } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** Budget and goal names, as the schema stores them. */
export const NAME_MAX = 40

/** A money field's problem, with its own words for an empty field. */
export function amountProblem(text: string, empty: string, options: MoneyParseOptions = {}): { cents: number | null; error?: string } {
  const read = parseMoneyInput(text, options)
  if (read.error && text.trim() === '') return { cents: null, error: empty }
  return read
}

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
      setError(errorText(error, messages.plan_form_save_failed()))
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

export function checkBudget(draft: BudgetDraft, context: BudgetContext): { errors: BudgetErrors; limit: number | null } {
  const errors: BudgetErrors = {}
  const name = draft.name.trim()

  if (draft.repeat === 'monthly' && draft.category && context.categoryTaken) {
    errors.category = messages.plan_budget_category_taken({ category: CATEGORY_LABELS[draft.category] })
  }

  if (!draft.category && !name) errors.name = messages.plan_budget_error_name_required()
  else if (name.length > NAME_MAX) errors.name = messages.plan_form_error_name_max({ max: NAME_MAX })

  const limit = amountProblem(draft.amount, messages.plan_budget_error_limit_required())
  if (limit.error) errors.amount = limit.error

  if (draft.repeat === 'dates') {
    const { earliest, latest } = budgetDateBounds(context.today)
    const kept = context.initialDates
    if (context.unfinished?.from) errors.from = messages.plan_budget_error_from_unfinished()
    else if (!isIsoDate(draft.from)) errors.from = messages.plan_budget_error_from_required()
    else if (draft.from < earliest && draft.from !== kept?.from) errors.from = messages.plan_budget_error_from_early({ date: formatDayYear(earliest) })

    if (context.unfinished?.to) errors.to = messages.plan_budget_error_to_unfinished()
    else if (!isIsoDate(draft.to)) errors.to = messages.plan_budget_error_to_required()
    else if (draft.to > latest && draft.to !== kept?.to) errors.to = messages.plan_budget_error_to_late({ date: formatDayYear(latest) })

    if (!errors.from && !errors.to) {
      if (draft.to < draft.from) errors.to = messages.plan_budget_error_to_before_from()
      else if (daysBetween(draft.from, draft.to) > BUDGET_MAX_DAYS) errors.to = messages.plan_budget_error_too_long()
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
  /** Debt only: yearly interest in percent, as typed. */
  rate: string
  /** Debt only: what they mean to pay a month, as typed. */
  repayment: string
}

export type GoalField = 'name' | 'target' | 'start' | 'due' | 'account' | 'rate' | 'repayment'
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

/** Digits and one decimal mark only. */
export const tidyRate = (text: string) => text.replace(/[^\d.,]/g, '').replace(/^([^.,]*[.,])(.*)$/, (_, head: string, tail: string) => head + tail.replace(/[.,]/g, ''))

/** A yearly rate typed as "20.75", "20,75" or "7"; empty is fine (no rate). */
export function rateProblem(text: string): { rate: number | undefined; error?: string } {
  const clean = text.trim().replace('%', '').replace(',', '.')
  if (!clean) return { rate: undefined }
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return { rate: undefined, error: messages.plan_goal_error_rate_invalid() }
  const rate = Number(clean)
  if (rate > MAX_INTEREST_RATE) return { rate: undefined, error: messages.plan_goal_error_rate_max({ max: MAX_INTEREST_RATE }) }
  return { rate }
}

export function checkGoal(
  draft: GoalDraft,
  context: GoalContext,
): { errors: GoalErrors; target: number | null; start: number; rate: number | undefined; repayment: number | undefined } {
  const errors: GoalErrors = {}
  const saving = draft.kind === 'save'
  const name = draft.name.trim()

  if (!name) errors.name = saving ? messages.plan_goal_error_name_required_save() : messages.plan_goal_error_name_required_debt()
  else if (name.length > NAME_MAX) errors.name = messages.plan_form_error_name_max({ max: NAME_MAX })
  else if (context.otherNames.some((other) => sameName(other, name))) errors.name = messages.plan_goal_error_name_taken({ name })

  const target = amountProblem(draft.target, saving ? messages.plan_goal_error_target_required_save() : messages.plan_goal_error_target_required_debt())
  if (target.error) errors.target = target.error

  let start = 0
  if (saving) {
    const read = parseMoneyInput(draft.start, { required: false, allowZero: true })
    if (read.error) errors.start = read.error
    else if (read.cents !== null && target.cents !== null && !target.error && read.cents > target.cents)
      errors.start = messages.plan_goal_error_start_over({ amount: formatMoney(target.cents) })
    else start = read.cents ?? 0
  }

  if (context.dueUnfinished) errors.due = messages.plan_goal_error_due_unfinished()
  else if (draft.dueDate !== '') {
    const latest = latestGoalDate(context.today)
    const kept = draft.dueDate === context.initialDueDate
    if (!isIsoDate(draft.dueDate)) errors.due = messages.plan_goal_error_due_invalid()
    else if (draft.dueDate <= context.today && !kept) errors.due = messages.plan_goal_error_due_early({ date: formatDayYear(addDays(context.today, 1)) })
    else if (draft.dueDate > latest && !kept) errors.due = messages.plan_goal_error_due_late({ date: formatDayYear(latest) })
  }

  if (!saving && draft.accountId && !context.accountIds.includes(draft.accountId)) {
    errors.account = messages.plan_goal_error_account_gone()
  }

  let rate: number | undefined
  let repayment: number | undefined
  if (!saving) {
    const read = rateProblem(draft.rate)
    if (read.error) errors.rate = read.error
    else rate = read.rate
    const paying = parseMoneyInput(draft.repayment, { required: false })
    if (paying.error) errors.repayment = paying.error
    else repayment = paying.cents ?? undefined
  }

  return { errors, target: target.error ? null : target.cents, start, rate, repayment }
}

/** One suggested budget's amount: required and above R 0 once it's ticked. */
export const suggestionProblem = (text: string) => amountProblem(text, messages.plan_budget_error_limit_required())

/** Another monthly budget (not `self`) on this category: one per category keeps the totals honest. */
export function monthlyBudgetFor(dashboard: Pick<Dashboard, 'budgets'>, category: SpendingCategory | '', self?: string): Budget | undefined {
  if (!category) return undefined
  return dashboard.budgets.rows.find((budget) => budget.budget.period.kind === 'monthly' && budget.category === category && budget.id !== self)?.budget
}

/** Monthly category budgets from the customer's three-month averages, for categories without one. */
export function suggestedBudgets(dashboard: Dashboard): Budget[] {
  const covered = new Set(dashboard.budgets.rows.filter((budget) => budget.budget.period.kind === 'monthly').map((budget) => budget.category))
  return SPENDING_CATEGORIES.flatMap((category) => {
    const limit = dashboard.budgets.suggestions[category]
    if (!limit || covered.has(category)) return []
    return [{ id: newId('bud'), name: '', category, limit, period: { kind: 'monthly' as const } }]
  })
}
