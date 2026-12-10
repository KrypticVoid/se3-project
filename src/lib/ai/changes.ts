import { daysBetween, formatDayYear } from '~/lib/dates'
import { randsToCents } from '~/lib/money'
import { MANUAL_ACCOUNT_ID } from '~/lib/spending/accounts'
import { CATEGORY_LABELS, isSpendingCategory, type SpendingCategory } from '~/lib/spending/categories'
import { AUTO_PICK, suggestCategories } from '~/lib/spending/classify'
import { newManualId } from '~/lib/spending/client'
import { linkStatus, statusLine } from '~/lib/spending/goal-links'
import type { Dashboard, DashboardTransaction } from '~/lib/spending/insights'
import { MAX_INTEREST_RATE } from '~/lib/spending/interest'
import { historyStart } from '~/lib/spending/periods'
import { BUDGET_MAX_DAYS, budgetDateBounds, latestGoalDate, newId, sameName } from '~/lib/spending/plan-rules'
import { budgetSchema, goalSchema, transactionSchema, type Budget, type Goal, type Statement, type Transaction } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import type { AddTransactionInput, CountTowardsGoalInput, RecategorizeTransactionsInput, SaveBudgetInput, SaveGoalInput } from './tools'

// Each change Ask ORORA proposes, worked out once for both the approval card and the save.

/** Why a change can't be made, in words for the customer and the model. */
export class ToolProblem extends Error {}

const ASK_AGAIN = {
  budget: 'There’s no budget with that id. Look again with get_budgets_and_goals.',
  goal: 'There’s no goal with that id. Look again with get_budgets_and_goals.',
  transactions: 'None of those transactions are here. Find them again with find_transactions.',
  statement: 'There’s no statement with that id. Look again with get_accounts_and_settings.',
  account: 'That account can’t take transactions. Look again with get_accounts_and_settings.',
}

function valid<T>(parsed: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }): T {
  if (parsed.success) return parsed.data
  throw new ToolProblem(parsed.error.issues[0]?.message ?? messages.ai_problem_invalid())
}

export function budgetToSave(input: SaveBudgetInput, d: Pick<Dashboard, 'budgets' | 'asOf'>) {
  const rows = d.budgets.rows
  let before: Budget | null = null
  if (input.budgetId) {
    before = rows.find((r) => r.id === input.budgetId)?.budget ?? null
    if (!before) throw new ToolProblem(ASK_AGAIN.budget)
  } else if (input.category && !input.from && !input.to) {
    before = rows.find((r) => r.category === input.category && r.budget.period.kind === 'monthly')?.budget ?? null
  }

  const category = input.category ?? before?.category ?? null
  const name = (input.name ?? before?.name ?? '').trim()
  const limit = input.limit !== undefined ? randsToCents(input.limit) : before?.limit
  if (!limit) throw new ToolProblem(messages.ai_problem_budget_limit())

  let period: Budget['period'] = before?.period ?? { kind: 'monthly' }
  if (input.from || input.to) {
    const from = input.from ?? (before?.period.kind === 'dates' ? before.period.from : d.asOf)
    const to = input.to ?? (before?.period.kind === 'dates' ? before.period.to : undefined)
    const { earliest, latest } = budgetDateBounds(d.asOf)
    if (!to) throw new ToolProblem(messages.ai_problem_budget_end())
    if (from > to) throw new ToolProblem(messages.ai_problem_budget_order())
    if (from < earliest) throw new ToolProblem(messages.ai_problem_budget_earliest({ date: formatDayYear(earliest) }))
    if (to > latest) throw new ToolProblem(messages.ai_problem_budget_latest({ date: formatDayYear(latest) }))
    if (daysBetween(from, to) > BUDGET_MAX_DAYS) throw new ToolProblem(messages.ai_problem_budget_too_long())
    period = { kind: 'dates', from, to }
  }
  if (period.kind === 'monthly' && category) {
    const taken = rows.find((r) => r.category === category && r.budget.period.kind === 'monthly' && r.id !== before?.id)
    if (taken) throw new ToolProblem(messages.ai_problem_budget_taken({ category: CATEGORY_LABELS[category], id: taken.id }))
  }
  const budget = valid(budgetSchema.safeParse({ id: before?.id ?? newId('bud'), name, category, limit, period }))
  return { budget, before }
}

export function budgetToDelete(budgetId: string, d: Pick<Dashboard, 'budgets'>): Budget {
  const budget = d.budgets.rows.find((r) => r.id === budgetId)?.budget
  if (!budget) throw new ToolProblem(ASK_AGAIN.budget)
  return budget
}

export function goalToSave(input: SaveGoalInput, d: Pick<Dashboard, 'goals' | 'accounts' | 'asOf'>) {
  const goals = d.goals.map((g) => g.goal)
  const before = input.goalId ? (goals.find((g) => g.id === input.goalId) ?? null) : null
  if (input.goalId && !before) throw new ToolProblem(ASK_AGAIN.goal)

  const kind = input.kind ?? before?.kind
  if (!kind) throw new ToolProblem(messages.ai_problem_goal_kind())
  if (before && kind !== before.kind) throw new ToolProblem(messages.ai_problem_goal_switch())
  const name = (input.name ?? before?.name ?? '').trim()
  if (!name) throw new ToolProblem(messages.ai_problem_goal_name())
  if (goals.some((g) => g.id !== before?.id && sameName(g.name, name))) throw new ToolProblem(messages.ai_problem_goal_name_taken({ name }))
  // A debt's target is what was owed when tracking began, less what's counted since; the customer says what's owed now.
  const row = before ? d.goals.find((g) => g.goal.id === before.id) : undefined
  const counted = kind === 'debt' && before && row ? before.target - row.remaining : 0
  const target = input.target !== undefined ? randsToCents(input.target) + counted : before?.target
  if (!target) throw new ToolProblem(kind === 'save' ? messages.ai_problem_goal_target() : messages.ai_problem_debt_owed())

  const startAmount = kind === 'save' ? (input.alreadySaved !== undefined ? randsToCents(input.alreadySaved) : (before?.startAmount ?? 0)) : 0
  if (startAmount > target) throw new ToolProblem(messages.ai_problem_goal_saved_over())

  const dueDate = input.removeDueDate ? undefined : (input.dueDate ?? before?.dueDate)
  if (input.dueDate && !input.removeDueDate) {
    const latest = latestGoalDate(d.asOf)
    if (input.dueDate <= d.asOf) throw new ToolProblem(messages.ai_problem_goal_date_past())
    if (input.dueDate > latest) throw new ToolProblem(messages.ai_problem_goal_date_latest({ date: formatDayYear(latest) }))
  }

  const debt = kind === 'debt'
  const interestRate = debt ? (input.interestRate ?? before?.interestRate) : undefined
  if (interestRate !== undefined && (interestRate < 0 || interestRate > MAX_INTEREST_RATE)) throw new ToolProblem(messages.ai_problem_rate_max({ max: MAX_INTEREST_RATE }))
  const repayment = debt ? (input.monthlyRepayment !== undefined ? randsToCents(input.monthlyRepayment) : before?.repayment) : undefined
  const accountId = debt ? (input.cardAccountId ?? before?.accountId) : undefined
  if (input.cardAccountId && !d.accounts.some((a) => a.id === input.cardAccountId && a.kind === 'credit')) {
    throw new ToolProblem('That isn’t one of the customer’s credit card accounts. Look again with get_accounts_and_settings.')
  }

  const goal = valid(
    goalSchema.safeParse({
      id: before?.id ?? newId('goal'),
      name,
      kind,
      target,
      startAmount,
      ...(dueDate ? { dueDate } : {}),
      ...(accountId ? { accountId } : {}),
      ...(interestRate !== undefined ? { interestRate } : {}),
      ...(repayment !== undefined ? { repayment } : {}),
      createdAt: before?.createdAt ?? d.asOf,
    }),
  )
  /** What the card and the toast show: the amount to reach, or what a debt will have owing. */
  const amount = goal.target - counted
  return { goal, before, amount }
}

export function goalToDelete(goalId: string, d: Pick<Dashboard, 'goals'>): Goal {
  const goal = d.goals.find((g) => g.goal.id === goalId)?.goal
  if (!goal) throw new ToolProblem(ASK_AGAIN.goal)
  return goal
}

export function transactionToAdd(input: AddTransactionInput, d: Pick<Dashboard, 'accounts' | 'goals' | 'merchantIndex' | 'asOf'>): Transaction {
  const date = input.date ?? d.asOf
  const from = historyStart(d.asOf)
  if (date > d.asOf) throw new ToolProblem(messages.ai_problem_date_future())
  if (date < from) throw new ToolProblem(messages.ai_problem_date_earliest({ date: formatDayYear(from) }))

  // Statements aren't accounts money moves through; with none connected, it goes to the manual one.
  const payableAccounts = d.accounts.filter((a) => a.origin !== 'statement')
  const accountId = input.accountId ?? payableAccounts.find((a) => a.kind === 'cheque')?.id ?? payableAccounts[0]?.id ?? MANUAL_ACCOUNT_ID
  const accountOk = accountId === MANUAL_ACCOUNT_ID ? payableAccounts.length === 0 : payableAccounts.some((a) => a.id === accountId)
  if (!accountOk) throw new ToolProblem(ASK_AGAIN.account)

  const goal = input.goalId ? d.goals.find((g) => g.goal.id === input.goalId)?.goal : undefined
  if (input.goalId && !goal) throw new ToolProblem(ASK_AGAIN.goal)
  const amount = randsToCents(input.amount)
  const merchant = input.merchant?.trim() ?? ''
  const note = input.note?.trim() ?? ''
  const base = { id: newManualId(), date, accountId, source: 'manual' as const }

  let transaction: Transaction
  switch (input.type) {
    case 'spent': {
      const guess = merchant ? suggestCategories(merchant, d.merchantIndex)[0] : undefined
      const category: SpendingCategory = input.category ?? (guess && guess.confidence >= AUTO_PICK ? guess.category : 'other')
      transaction = { ...base, merchant: merchant || CATEGORY_LABELS[category], description: note, category, amount: -amount }
      break
    }
    case 'received': {
      if (goal && goal.kind !== 'save') throw new ToolProblem(messages.ai_problem_received_goal())
      const description = note || (goal ? messages.ai_added_towards_goal({ goal: goal.name }) : '')
      transaction = { ...base, merchant: merchant || messages.ai_added_money_in(), description, category: 'income', amount, ...(goal ? { goalId: goal.id } : {}) }
      break
    }
    case 'saved':
    case 'paid_debt': {
      const kind = input.type === 'saved' ? 'save' : 'debt'
      if (!goal || goal.kind !== kind) throw new ToolProblem(kind === 'save' ? messages.ai_problem_saved_goal() : messages.ai_problem_paid_debt())
      const description = note || (kind === 'save' ? messages.ai_added_saved() : messages.ai_added_paid_debt())
      transaction = { ...base, merchant: goal.name, description, category: kind === 'save' ? 'savings' : 'debt', amount: -amount, goalId: goal.id }
      break
    }
  }
  return valid(transactionSchema.safeParse(transaction))
}

function transactionsById(ids: readonly string[], d: Pick<Dashboard, 'allTransactions'>): DashboardTransaction[] {
  const wanted = new Set(ids)
  const found = d.allTransactions.filter((t) => wanted.has(t.id))
  if (!found.length) throw new ToolProblem(ASK_AGAIN.transactions)
  return found
}

/** A null category puts them back in the bank's own; `skipped` counts what can't take one. */
export function transactionsToRecategorize(input: RecategorizeTransactionsInput, d: Pick<Dashboard, 'allTransactions'>) {
  const rows = transactionsById(input.transactionIds, d).filter((t) => t.amount < 0 && isSpendingCategory(t.category))
  if (!rows.length) throw new ToolProblem(messages.ai_problem_purchases_only())
  const category = input.category === 'bank' ? null : input.category
  return { rows, category, skipped: new Set(input.transactionIds).size - rows.length }
}

/** `own` ones are deleted; the bank keeps `bank` ones, so they're only left out. */
export function transactionsToRemove(ids: readonly string[], d: Pick<Dashboard, 'allTransactions'>) {
  const found = transactionsById(ids, d)
  return {
    own: found.filter((t) => t.source === 'manual' || t.source === 'statement'),
    bank: found.filter((t) => (t.source ?? 'bank') === 'bank'),
  }
}

/** A null goal stops it counting towards `before`. */
export function transactionToCount(input: CountTowardsGoalInput, d: Pick<Dashboard, 'allTransactions' | 'goals'>) {
  const [t] = transactionsById([input.transactionId], d)
  if (!t) throw new ToolProblem(ASK_AGAIN.transactions)
  const goals = d.goals.map((g) => g.goal)
  const before = t.goalLinked ? (goals.find((g) => g.id === t.goalId) ?? null) : null
  if (input.goalId === null) {
    if (!before) throw new ToolProblem(messages.ai_problem_not_linked())
    return { t, goal: null, before }
  }
  const goal = goals.find((g) => g.id === input.goalId)
  if (!goal) throw new ToolProblem(ASK_AGAIN.goal)
  const status = linkStatus(t, goal, goals, d.allTransactions)
  if (!status.ok) throw new ToolProblem(messages.ai_problem_cannot_count({ goal: goal.name, reason: statusLine(status) ?? messages.ai_problem_already_counted() }))
  return { t, goal, before }
}

export function statementToRemove(statementId: string, d: Pick<Dashboard, 'statements'>): Statement {
  const statement = d.statements.find((s) => s.id === statementId)
  if (!statement) throw new ToolProblem(ASK_AGAIN.statement)
  return statement
}
