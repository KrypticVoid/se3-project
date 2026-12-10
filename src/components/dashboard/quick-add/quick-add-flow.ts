// Only types come from React modules, so `node --test` can load this file without a bundler.
import type { IconName } from '~/components/ui/Icon'
import { addDays, formatDay, formatDayYear, inRange, isoDateSchema, todayIso, type IsoDate } from '~/lib/dates'
import { formatMoney, formatMoneyInput, formatMoneyWhole, formatMoneyWholeOrCents, parseRandsToCents } from '~/lib/money'
import { accountLabel as labelAccount, MANUAL_ACCOUNT_ID } from '~/lib/spending/accounts'
import { CATEGORY_LABELS, isSpendingCategory, type SpendingCategory } from '~/lib/spending/categories'
import { AUTO_PICK, suggestCategories, type MerchantHint, type Suggestion } from '~/lib/spending/classify'
import { linkStatus, statusLine } from '~/lib/spending/goal-links'
import { countsToward, goalEffect, withGoalLink, type BudgetRow, type Dashboard, type DashboardTransaction } from '~/lib/spending/insights'
import { transactionSchema, type Account, type Goal, type Transaction } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import type { MessagePart } from '~/paraglide/runtime.js'
import type { Direction, QuickAddKind, QuickAddPreset } from './quick-add-context'

/** The four things the customer can add, in the order they're offered. */
type KindInfo = {
  readonly id: QuickAddKind
  readonly label: string
  readonly hint: string
  readonly icon: IconName
  /** The amount question for this kind. */
  readonly question: string
}

// Getters, so each read gives the words in the current language (the overview's add tile reads them too).
const kindInfoOf = (id: QuickAddKind, icon: IconName, label: () => string, hint: () => string, question: () => string): KindInfo => ({
  id,
  icon,
  get label() { return label() },
  get hint() { return hint() },
  get question() { return question() },
})

const SPENT = kindInfoOf('spent', 'shopping', messages.quick_add_kind_spent_label, messages.quick_add_kind_spent_hint, messages.quick_add_question_amount_spent)

export const QUICK_ADD_KINDS: readonly KindInfo[] = [
  SPENT,
  kindInfoOf('received', 'income', messages.quick_add_kind_received_label, messages.quick_add_kind_received_hint, messages.quick_add_question_amount_received),
  kindInfoOf('saved', 'savings', messages.quick_add_kind_saved_label, messages.quick_add_kind_saved_hint, messages.quick_add_question_amount_saved),
  kindInfoOf('debt', 'debt', messages.quick_add_kind_debt_label, messages.quick_add_kind_debt_hint, messages.quick_add_question_amount_debt),
]

export const kindInfo = (kind: QuickAddKind) => QUICK_ADD_KINDS.find((info) => info.id === kind) ?? SPENT

export const DIRECTION_LABELS: Record<'saved' | 'debt', Record<Direction, () => string>> = {
  saved: { toward: messages.quick_add_direction_saved_toward, away: messages.quick_add_direction_saved_away },
  debt: { toward: messages.quick_add_direction_debt_toward, away: messages.quick_add_direction_debt_away },
}

/** Limits from transactionSchema, checked as the customer goes rather than at the end. */
export const MAX_MERCHANT = 80
export const MAX_NOTE = 120
/** R100 million, the most one amount can hold anywhere in the app. */
export const MAX_AMOUNT = 100_000_000_00

export type StepId = 'kind' | 'amount' | 'where' | 'category' | 'goal' | 'link' | 'details' | 'review'

/** Every step a kind can ask, in order; a path is always a subsequence of its kind's order. */
export const STEP_ORDERS: Record<QuickAddKind, readonly StepId[]> = {
  spent: ['kind', 'amount', 'where', 'category', 'details', 'review'],
  received: ['kind', 'amount', 'where', 'details', 'review'],
  saved: ['kind', 'goal', 'link', 'amount', 'details', 'review'],
  debt: ['kind', 'goal', 'link', 'amount', 'details', 'review'],
}

export type QuickAddDraft = {
  kind: QuickAddKind
  amountText: string
  merchant: string
  /** Chosen on the category step, or taken from a merchant picked from history. */
  pickedCategory: SpendingCategory | null
  /** Why, when the category came from a history pick rather than the customer's tap. */
  pickReason: string | null
  direction: Direction
  /** Saved/debt: the goal it moves. */
  goalId: string
  /** Received: an optional savings goal it goes towards. */
  incomeGoalId: string
  /** Spent: an optional custom budget it also counts towards. */
  budgetId: string
  accountId: string
  date: IsoDate
  /** Optional, kept in the transaction's description. */
  note: string
  /** Saved/debt: the transaction already here that this is (a goal link), instead of a new one. */
  linkId: string
  /** The link question was answered: a transaction picked, or "it's not there". */
  linkAnswered: boolean
}

export type FlowContext = {
  /** Accounts money can be paid from or into. Uploaded statements aren't one. */
  payable: Account[]
  savingsGoals: Goal[]
  debtGoals: Goal[]
  /** Budgets without a category (e.g. "Date nights"), which count only what's assigned to them. */
  customBudgets: BudgetRow[]
  merchantIndex: MerchantHint[]
  today: IsoDate
  /** First day of the history on this device; earlier dates fall outside every view. */
  historyFrom?: IsoDate
  /** Every goal, for saying which one a transaction already counts towards. */
  goals: Goal[]
  /** Every transaction on the device, newest first: the ones a saving or payment may already be. */
  transactions: DashboardTransaction[]
  /** Every account, statement ones too, for naming where a transaction happened. */
  accounts: Account[]
}

export type FieldKey = 'amount' | 'merchant' | 'category' | 'goal' | 'link' | 'date' | 'account' | 'note'
export type FieldErrors = Partial<Record<FieldKey, string>>

export function flowContext(
  dashboard: Pick<Dashboard, 'accounts' | 'goals' | 'budgets' | 'merchantIndex'> & Partial<Pick<Dashboard, 'allTransactions'>>,
  historyFrom?: IsoDate,
  today: IsoDate = todayIso(),
): FlowContext {
  return {
    payable: dashboard.accounts.filter((account) => account.origin !== 'statement'),
    savingsGoals: dashboard.goals.filter((goal) => goal.goal.kind === 'save').map((goal) => goal.goal),
    debtGoals: dashboard.goals.filter((goal) => goal.goal.kind === 'debt').map((goal) => goal.goal),
    customBudgets: dashboard.budgets.rows.filter((budget) => budget.category === null && budget.phase !== 'ended'),
    merchantIndex: dashboard.merchantIndex,
    today,
    historyFrom,
    goals: dashboard.goals.map((goal) => goal.goal),
    transactions: dashboard.allTransactions ?? [],
    accounts: dashboard.accounts,
  }
}

export function defaultAccountId(payable: Account[]): string {
  return payable.find((account) => account.kind === 'cheque')?.id ?? payable[0]?.id ?? MANUAL_ACCOUNT_ID
}

/** "Everyday cheque ·· 2411", or "Cash or other". */
export const accountLabel = (accountId: string, context: Pick<FlowContext, 'payable'>) => labelAccount(accountId, context.payable)

const accountOk = (accountId: string, context: FlowContext) =>
  accountId === MANUAL_ACCOUNT_ID ? context.payable.length === 0 : context.payable.some((account) => account.id === accountId)

/** Falls back to the default account if the chosen one went away mid-flow (another tab, a sync). */
export function withValidAccount(draft: QuickAddDraft, context: FlowContext): QuickAddDraft {
  return accountOk(draft.accountId, context) ? draft : { ...draft, accountId: defaultAccountId(context.payable) }
}

export function goalsFor(kind: QuickAddKind, context: Pick<FlowContext, 'savingsGoals' | 'debtGoals'>): Goal[] {
  return kind === 'saved' ? context.savingsGoals : kind === 'debt' ? context.debtGoals : []
}

/** Never guessed: the customer picks the goal, or arrives with it. */
export const goalOf = (draft: QuickAddDraft, context: FlowContext) => goalsFor(draft.kind, context).find((goal) => goal.id === draft.goalId)

export function initialDraft(preset: QuickAddPreset, context: FlowContext): QuickAddDraft {
  const presetGoal = [...context.savingsGoals, ...context.debtGoals].find((goal) => goal.id === preset.goalId)
  return {
    kind: preset.kind ?? (presetGoal ? (presetGoal.kind === 'save' ? 'saved' : 'debt') : 'spent'),
    amountText: '',
    merchant: '',
    pickedCategory: null,
    pickReason: null,
    direction: preset.direction ?? 'toward',
    goalId: preset.goalId ?? '',
    incomeGoalId: '',
    budgetId: '',
    accountId: defaultAccountId(context.payable),
    date: context.today,
    note: '',
    linkId: '',
    linkAnswered: false,
  }
}

export function isDirty(draft: QuickAddDraft): boolean {
  return Boolean(
    draft.amountText.trim() ||
      draft.merchant.trim() ||
      draft.note.trim() ||
      draft.pickedCategory ||
      draft.budgetId ||
      draft.incomeGoalId ||
      draft.linkId,
  )
}

/** Whether to ask "Is it already in your transactions?": only for money into savings or off a debt. */
export function asksLink(draft: Pick<QuickAddDraft, 'kind' | 'direction'>, context: Pick<FlowContext, 'transactions'>): boolean {
  return (draft.kind === 'saved' || draft.kind === 'debt') && draft.direction === 'toward' && context.transactions.some((transaction) => transaction.goalId === undefined)
}

/** The transaction picked on the link step, while that step is asked and it still exists. */
export function linkOf(draft: QuickAddDraft, context: Pick<FlowContext, 'transactions'>): DashboardTransaction | undefined {
  if (!draft.linkId || !asksLink(draft, context)) return undefined
  return context.transactions.find((transaction) => transaction.id === draft.linkId)
}

/** The picked transaction, and how it would count towards the goal once linked. */
export function buildLink(draft: QuickAddDraft, context: FlowContext): { transaction: DashboardTransaction; goal: Goal; counted: DashboardTransaction } | null {
  const transaction = linkOf(draft, context)
  const goal = goalOf(draft, context)
  if (!transaction || !goal || !linkStatus(transaction, goal, context.goals, context.transactions).ok) return null
  return { transaction, goal, counted: withGoalLink(transaction, goal) }
}

export type CategoryGuess = {
  category: SpendingCategory | null
  /** Why ORORA chose it, in a sentence; null when the customer chose it themselves. */
  reason: string | null
  /** ORORA chose it (history or a clear keyword), so the category question can be skipped. */
  confident: boolean
  /** Ranked suggestions for what's typed, offered first on the category step. */
  suggestions: Suggestion[]
}

export function categoryFor(draft: QuickAddDraft, context: Pick<FlowContext, 'merchantIndex'>): CategoryGuess {
  if (draft.kind !== 'spent') return { category: null, reason: null, confident: false, suggestions: [] }
  const suggestions = suggestCategories(draft.merchant, context.merchantIndex)
  if (draft.pickedCategory) {
    return { category: draft.pickedCategory, reason: draft.pickReason, confident: draft.pickReason !== null, suggestions }
  }
  const auto = suggestions[0] && suggestions[0].confidence >= AUTO_PICK ? suggestions[0] : undefined
  return { category: auto?.category ?? null, reason: auto?.reason ?? null, confident: Boolean(auto), suggestions }
}

/** Typing over a merchant picked from history drops the category that came with it. */
export function typeMerchant(value: string, draft: Pick<QuickAddDraft, 'pickReason'>): Partial<QuickAddDraft> {
  return draft.pickReason ? { merchant: value, pickedCategory: null, pickReason: null } : { merchant: value }
}

/** A merchant from history brings its category, and its last amount if none is typed. */
export function pickFromHistory(hint: MerchantHint, draft: Pick<QuickAddDraft, 'amountText'>): Partial<QuickAddDraft> {
  return {
    merchant: hint.merchant,
    pickedCategory: hint.category,
    pickReason: messages.quick_add_category_reason_history({ count: hint.count, merchant: hint.merchant }),
    ...(draft.amountText.trim() ? {} : { amountText: formatMoneyInput(hint.lastAmount) }),
  }
}

/** The steps where the customer actually has a choice; obvious answers are skipped. */
export function pathFor(draft: QuickAddDraft, context: FlowContext, preset: QuickAddPreset = {}): StepId[] {
  // Kind stays in the path even when an entry point chose it, so Back reaches it.
  const path: StepId[] = ['kind']
  const choosesAccount = context.payable.length > 1
  switch (draft.kind) {
    case 'spent':
      path.push('amount', 'where')
      if (!categoryFor(draft, context).confident) path.push('category')
      if (choosesAccount || context.customBudgets.length > 0) path.push('details')
      break
    case 'received':
      path.push('amount', 'where')
      if (choosesAccount || context.savingsGoals.length > 0) path.push('details')
      break
    case 'saved':
    case 'debt': {
      const arrivedWithGoal = Boolean(preset.goalId && preset.direction && draft.goalId === preset.goalId && goalOf(draft, context))
      if (!arrivedWithGoal) path.push('goal')
      if (asksLink(draft, context)) path.push('link')
      // A transaction that's already here brings its own amount and date.
      if (!linkOf(draft, context)) path.push('amount')
      break
    }
  }
  path.push('review')
  return path
}

/** The kind question, or the one after it when an entry point already chose the kind. */
export function startStep(preset: QuickAddPreset, draft: QuickAddDraft, context: FlowContext): StepId {
  if (!preset.kind && !preset.goalId) return 'kind'
  return stepAfter('kind', pathFor(draft, context, preset), draft.kind)
}

const rank = (step: StepId, kind: QuickAddKind) => STEP_ORDERS[kind].indexOf(step)

/** Goes by the kind's order, not the path: the current step may be off it (opened from the review). */
export function stepAfter(step: StepId, path: readonly StepId[], kind: QuickAddKind): StepId {
  return path.find((later) => rank(later, kind) > rank(step, kind)) ?? 'review'
}

export function stepBefore(step: StepId, path: readonly StepId[], kind: QuickAddKind): StepId | null {
  return [...path].reverse().find((earlier) => rank(earlier, kind) < rank(step, kind)) ?? null
}

const DETAILS_QUESTIONS: Record<QuickAddKind, () => string> = {
  spent: messages.quick_add_question_details_spent,
  received: messages.quick_add_question_details_received,
  saved: messages.quick_add_question_details_date,
  debt: messages.quick_add_question_details_date,
}

const AMOUNT_QUESTIONS: Record<'saved' | 'debt', Record<Direction, () => string>> = {
  saved: { toward: messages.quick_add_question_amount_saved_in, away: messages.quick_add_question_amount_saved_out },
  debt: { toward: messages.quick_add_question_amount_debt_paid, away: messages.quick_add_question_amount_debt_borrowed },
}

export function questionFor(step: StepId, draft: QuickAddDraft, context: FlowContext): string {
  switch (step) {
    case 'kind':
      return messages.quick_add_question_kind()
    case 'amount':
      return draft.kind === 'saved' || draft.kind === 'debt' ? AMOUNT_QUESTIONS[draft.kind][draft.direction]() : kindInfo(draft.kind).question
    case 'link':
      return messages.quick_add_question_link()
    case 'where':
      return draft.kind === 'received' ? messages.quick_add_question_where_received() : messages.quick_add_question_where_spent()
    case 'category':
      return messages.quick_add_question_category()
    case 'goal':
      return draft.kind === 'debt' ? messages.quick_add_question_goal_debt() : messages.quick_add_question_goal_saved()
    case 'details':
      return (draft.kind === 'spent' || draft.kind === 'received') && context.payable.length > 1 ? DETAILS_QUESTIONS[draft.kind]() : messages.quick_add_question_details_date()
    case 'review':
      return messages.quick_add_question_review()
  }
}

export function validateStep(step: StepId, draft: QuickAddDraft, context: FlowContext): FieldErrors {
  const errors: FieldErrors = {}
  switch (step) {
    case 'amount': {
      const cents = parseRandsToCents(draft.amountText)
      if (cents === null || cents <= 0) errors.amount = messages.quick_add_error_amount_invalid()
      else if (cents > MAX_AMOUNT) errors.amount = messages.quick_add_error_amount_too_large()
      break
    }
    case 'where':
      if (draft.merchant.trim().length > MAX_MERCHANT) errors.merchant = messages.quick_add_error_merchant_long({ max: MAX_MERCHANT })
      break
    case 'category':
      if (draft.kind === 'spent' && !categoryFor(draft, context).category) errors.category = messages.quick_add_error_category_required()
      break
    case 'goal':
      if ((draft.kind === 'saved' || draft.kind === 'debt') && !goalOf(draft, context)) errors.goal = messages.quick_add_error_goal_required()
      break
    case 'link': {
      if (!asksLink(draft, context)) break
      const picked = draft.linkId ? context.transactions.find((transaction) => transaction.id === draft.linkId) : undefined
      const goal = goalOf(draft, context)
      if (!draft.linkId && !draft.linkAnswered) errors.link = messages.quick_add_error_link_required()
      else if (draft.linkId && !picked) errors.link = messages.quick_add_error_link_gone()
      else if (picked && goal) {
        const status = linkStatus(picked, goal, context.goals, context.transactions)
        if (!status.ok) errors.link = messages.quick_add_error_link_blocked({ reason: statusLine(status) ?? '' })
      }
      break
    }
    case 'details':
      if (!isoDateSchema.safeParse(draft.date).success) errors.date = messages.quick_add_error_date_required()
      else if (draft.date > context.today) errors.date = messages.quick_add_error_date_future()
      else if (context.historyFrom && draft.date < context.historyFrom) errors.date = messages.quick_add_error_date_before_history({ date: formatDayYear(context.historyFrom) })
      if (!accountOk(draft.accountId, context)) errors.account = messages.quick_add_error_account_required()
      if (draft.note.trim().length > MAX_NOTE) errors.note = messages.quick_add_error_note_long({ max: MAX_NOTE })
      break
  }
  return errors
}

/** Every step whose answers the kind needs, skipped or not. */
function stepsToCheck(draft: QuickAddDraft, context: FlowContext): StepId[] {
  switch (draft.kind) {
    case 'spent':
      return ['amount', 'where', 'category', 'details']
    case 'received':
      return ['amount', 'where', 'details']
    case 'saved':
    case 'debt':
      // A transaction that's already here needs no amount or date of its own.
      return linkOf(draft, context) ? ['goal', 'link'] : ['goal', 'link', 'amount', 'details']
  }
}

/** The first step with a problem, or null when the transaction (or the link) can be added as it is. */
export function validateAll(draft: QuickAddDraft, context: FlowContext): { step: StepId; errors: FieldErrors } | null {
  for (const step of stepsToCheck(draft, context)) {
    const errors = validateStep(step, draft, context)
    if (Object.keys(errors).length) return { step, errors }
  }
  return null
}

/** Id 'draft' (the caller gives it a real one); null while something it needs is missing. */
export function buildTransaction(draft: QuickAddDraft, context: FlowContext): Transaction | null {
  // A transaction that's already here is linked (buildLink), not added again.
  if (linkOf(draft, context)) return null
  const amount = parseRandsToCents(draft.amountText)
  if (!amount || amount <= 0) return null
  const note = draft.note.trim()
  const base = { id: 'draft', date: draft.date, accountId: draft.accountId, source: 'manual' as const }
  switch (draft.kind) {
    case 'spent': {
      const { category } = categoryFor(draft, context)
      if (!category) return null
      const budget = context.customBudgets.find((candidate) => candidate.id === draft.budgetId)
      return {
        ...base,
        merchant: draft.merchant.trim() || CATEGORY_LABELS[category],
        description: note,
        category,
        amount: -amount,
        ...(budget ? { budgetId: budget.id } : {}),
      }
    }
    case 'received': {
      const target = context.savingsGoals.find((goal) => goal.id === draft.incomeGoalId)
      return {
        ...base,
        merchant: draft.merchant.trim() || messages.quick_add_received_merchant_default(),
        description: note || (target ? messages.quick_add_received_goal_description({ goal: target.name }) : ''),
        category: 'income',
        amount,
        ...(target ? { goalId: target.id } : {}),
      }
    }
    case 'saved':
    case 'debt': {
      const goal = goalOf(draft, context)
      if (!goal) return null
      return {
        ...base,
        merchant: goal.name,
        description: note || DIRECTION_LABELS[draft.kind][draft.direction](),
        category: draft.kind === 'saved' ? 'savings' : 'debt',
        amount: draft.direction === 'toward' ? -amount : amount,
        goalId: goal.id,
      }
    }
  }
}

/** The step to revisit if the stored schema would reject it: one bad entry hides them all on load. */
export function invalidStepOf(transaction: Transaction): StepId | null {
  const result = transactionSchema.safeParse(transaction)
  if (result.success) return null
  const field = result.error.issues[0]?.path[0]
  if (field === 'amount') return 'amount'
  if (field === 'merchant') return 'where'
  if (field === 'category') return 'category'
  if (field === 'goalId') return 'goal'
  return 'details'
}

/** The toast after adding. */
export function summarize(transaction: Transaction, goalName?: string): string {
  const money = formatMoney(Math.abs(transaction.amount))
  switch (transaction.category) {
    case 'income':
      return transaction.goalId && goalName
        ? messages.quick_add_toast_received_goal({ amount: money, merchant: transaction.merchant, goal: goalName })
        : messages.quick_add_toast_received({ amount: money, merchant: transaction.merchant })
    case 'savings':
      return transaction.amount < 0 ? messages.quick_add_toast_saved_in({ amount: money, goal: transaction.merchant }) : messages.quick_add_toast_saved_out({ amount: money, goal: transaction.merchant })
    case 'debt':
      return transaction.amount < 0 ? messages.quick_add_toast_debt_paid({ amount: money, debt: transaction.merchant }) : messages.quick_add_toast_debt_borrowed({ amount: money, debt: transaction.merchant })
    default:
      return messages.quick_add_toast_spent({ amount: money, merchant: transaction.merchant, category: CATEGORY_LABELS[transaction.category] })
  }
}

export type EffectTone = 'good' | 'warn' | 'bad' | 'neutral'

export type Effect = { key: string; icon: IconName; label: string; from: string; to: string; tone: EffectTone }

// Whole rands unless that would read 'R 0', so a 30-cent overspend still says what it is.
const leftOrOver = (cents: number) =>
  cents >= 0 ? messages.quick_add_effect_left({ amount: formatMoneyWholeOrCents(cents) }) : messages.quick_add_effect_over({ amount: formatMoneyWholeOrCents(-cents) })

/** What saving this transaction would do to every budget and goal it touches. */
export function effectsOf(transaction: Transaction, dashboard: Pick<Dashboard, 'budgets' | 'goals'>): Effect[] {
  const effects: Effect[] = []
  for (const row of dashboard.budgets.rows) {
    if (!inRange(transaction.date, row.window) || !countsToward(transaction, row.budget)) continue
    const after = row.remaining - Math.abs(transaction.amount)
    effects.push({
      key: `budget-${row.id}`,
      icon: row.category ?? 'flag',
      label: messages.quick_add_budget_label({ name: row.name }),
      from: leftOrOver(row.remaining),
      to: leftOrOver(after),
      tone: after < 0 ? 'bad' : after < row.limit * 0.1 ? 'warn' : 'neutral',
    })
  }
  for (const row of dashboard.goals) {
    const move = goalEffect(transaction, row.goal)
    if (!move) continue
    if (row.goal.kind === 'save') {
      const after = Math.max(0, row.current + move)
      effects.push({
        key: `goal-${row.goal.id}`,
        icon: 'savings',
        label: row.goal.name,
        from: messages.quick_add_effect_saved({ amount: formatMoneyWhole(row.current) }),
        to: messages.quick_add_effect_saved({ amount: formatMoneyWhole(after) }),
        tone: move > 0 ? 'good' : 'warn',
      })
    } else {
      const after = Math.max(0, row.current - move)
      effects.push({
        key: `goal-${row.goal.id}`,
        icon: 'debt',
        label: row.goal.name,
        from: messages.quick_add_effect_owed({ amount: formatMoneyWhole(row.current) }),
        to: messages.quick_add_effect_owed({ amount: formatMoneyWhole(after) }),
        tone: move > 0 ? 'good' : 'bad',
      })
    }
  }
  return effects
}

/** What linking would do: the goal it moves, and the spending it stops counting as, if any. */
export function linkEffects(link: NonNullable<ReturnType<typeof buildLink>>, dashboard: Pick<Dashboard, 'budgets' | 'goals'>): { effects: Effect[]; spending: string | null } {
  const { transaction, counted } = link
  const spent = transaction.amount < 0 && isSpendingCategory(transaction.category)
  return {
    effects: effectsOf(counted, dashboard),
    spending: spent ? messages.quick_add_effect_stops_spending({ category: CATEGORY_LABELS[transaction.category].toLowerCase() }) : null,
  }
}

/** The quiet line on the review when nothing the customer tracks changes. */
/** What adding it changes when no budget or goal moves; the category is already in the details above. */
export function noEffectLine(transaction: Transaction): string {
  if (transaction.category === 'income') return messages.quick_add_effect_none_income()
  if (transaction.amount < 0 && transaction.category !== 'savings' && transaction.category !== 'debt') return messages.quick_add_effect_none_budget()
  return messages.quick_add_effect_none_goal()
}

/** The answers the review names for screen readers ("Change amount, R 250,00"). */
export type ReviewAnswer = 'type' | 'amount' | 'where' | 'payer' | 'category' | 'budget' | 'account' | 'date' | 'transaction' | 'goal' | 'debt'

export type ReviewPart = {
  text: string
  /** Set on the customer's answers: tapping one reopens this step, at the `focus` control. */
  step?: StepId
  focus?: string
  /** Which answer it is, named for screen readers. */
  what?: ReviewAnswer
}

/** "today", "yesterday", "3 Nov", or "3 Nov 2025" for another year. */
export function dayLabel(date: IsoDate, today: IsoDate): string {
  if (date === today) return messages.quick_add_day_today()
  if (date === addDays(today, -1)) return messages.quick_add_day_yesterday()
  return date.slice(0, 4) === today.slice(0, 4) ? formatDay(date) : formatDayYear(date)
}

/** The review, kept short: what happened, then the other answers as a row of details. */
export type ReviewSummary = {
  /** "Spent R 250,00 at Woolworths" */
  headline: ReviewPart[]
  /** "Groceries · Everyday cheque ·· 2411 · Today" */
  details: ReviewPart[]
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Turns a review sentence into parts: each answer it marks ({#amount}…{/amount}) opens its step. */
function readSentence(parts: MessagePart[], goal: 'goal' | 'debt' = 'goal'): ReviewPart[] {
  const answers: Record<string, { step: StepId; what: ReviewAnswer }> = {
    kind: { step: 'kind', what: 'type' },
    amount: { step: 'amount', what: 'amount' },
    where: { step: 'where', what: 'where' },
    payer: { step: 'where', what: 'payer' },
    goal: { step: 'goal', what: goal },
    transaction: { step: 'link', what: 'transaction' },
  }
  const read: ReviewPart[] = []
  let open: ReviewPart | null = null
  for (const part of parts) {
    if (part.type === 'markup-start') {
      open = { text: '', ...answers[part.name] }
      read.push(open)
    } else if (part.type === 'markup-end') open = null
    else if (part.type === 'text') {
      if (open) open.text += part.value
      else read.push({ text: part.value })
    }
  }
  return read
}

export function reviewSummary(draft: QuickAddDraft, context: FlowContext): ReviewSummary {
  const amount = parseRandsToCents(draft.amountText)
  const money = amount ? formatMoney(amount) : messages.quick_add_review_amount_missing()
  const goalWhat = draft.kind === 'saved' ? 'goal' : 'debt'
  const goalName = () => goalOf(draft, context)?.name ?? (draft.kind === 'saved' ? messages.quick_add_review_goal_missing() : messages.quick_add_review_debt_missing())
  const details: ReviewPart[] = []
  const detail = (text: string, step: StepId, what: ReviewAnswer, focus?: string) => details.push({ text, step, what, ...(focus ? { focus } : {}) })

  // A linked transaction brings its amount and day: only the two choices made here are answers.
  const linked = linkOf(draft, context)
  if (linked) {
    const headline = readSentence(messages.quick_add_review_link.parts({ merchant: linked.merchant, goal: goalName() }), goalWhat)
    details.push({ text: formatMoney(Math.abs(linked.amount)) }, { text: capitalize(dayLabel(linked.date, context.today)) })
    return { headline, details }
  }

  const merchant = draft.merchant.trim()
  const choosesAccount = context.payable.length > 1
  let headline: ReviewPart[] = []

  switch (draft.kind) {
    case 'spent': {
      const { category } = categoryFor(draft, context)
      headline = readSentence(merchant ? messages.quick_add_review_spent_at.parts({ amount: money, merchant }) : messages.quick_add_review_spent.parts({ amount: money }))
      detail(category ? CATEGORY_LABELS[category] : messages.quick_add_review_no_category(), 'category', 'category')
      const budget = context.customBudgets.find((candidate) => candidate.id === draft.budgetId)
      if (budget) detail(messages.quick_add_budget_label({ name: budget.name }), 'details', 'budget', 'budget')
      if (choosesAccount) detail(accountLabel(draft.accountId, context), 'details', 'account', 'account')
      break
    }
    case 'received': {
      headline = readSentence(merchant ? messages.quick_add_review_received_from.parts({ amount: money, merchant }) : messages.quick_add_review_received.parts({ amount: money }))
      if (choosesAccount) detail(accountLabel(draft.accountId, context), 'details', 'account', 'account')
      const target = context.savingsGoals.find((goal) => goal.id === draft.incomeGoalId)
      if (target) detail(messages.quick_add_review_income_goal({ goal: target.name }), 'details', 'goal', 'income-goal')
      break
    }
    case 'saved':
    case 'debt': {
      const toward = draft.direction === 'toward'
      const sentence =
        draft.kind === 'saved'
          ? toward
            ? messages.quick_add_review_saved_in
            : messages.quick_add_review_saved_out
          : toward
            ? messages.quick_add_review_debt_paid
            : messages.quick_add_review_debt_borrowed
      headline = readSentence(sentence.parts({ amount: money, goal: goalName() }), goalWhat)
      break
    }
  }
  detail(capitalize(dayLabel(draft.date, context.today)), 'details', 'date', 'date')
  return { headline, details }
}

/** The answers before this step ("Spent · R 250,00 · Woolworths"), in place of a progress bar. */
export function answerTrail(draft: QuickAddDraft, context: FlowContext, step: StepId): string[] {
  if (step === 'review') return []
  const before = (other: StepId) => rank(other, draft.kind) >= 0 && rank(other, draft.kind) < rank(step, draft.kind)
  const trail: string[] = []
  if (before('kind')) trail.push(kindInfo(draft.kind).label)
  const spentOrReceived = draft.kind === 'spent' || draft.kind === 'received'
  if (!spentOrReceived && before('goal')) {
    const goal = goalOf(draft, context)
    if (goal) trail.push(goal.name)
  }
  const amount = parseRandsToCents(draft.amountText)
  if (before('amount') && amount && amount > 0) trail.push(formatMoney(amount))
  if (spentOrReceived && before('where') && draft.merchant.trim()) trail.push(draft.merchant.trim())
  if (draft.kind === 'spent' && before('category')) {
    const { category } = categoryFor(draft, context)
    if (category) trail.push(CATEGORY_LABELS[category])
  }
  return trail
}
