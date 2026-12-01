// "Add a transaction" as a flow of questions, kept free of React so every rule
// is unit tested: which questions a kind of transaction asks and in what order,
// which ones are skipped because the answer is already obvious, how each answer
// is checked, the sentence the customer confirms, and the transaction that the
// answers make. The step UI (QuickAddSteps.tsx) only renders what this decides.
//
// Only types come from React modules (Icon, quick-add-context), so `node --test`
// can load this file without a bundler.

import type { IconName } from '~/components/ui/Icon'
import { addDays, formatDay, formatDayYear, inRange, isoDateSchema, todayIso, type IsoDate } from '~/lib/dates'
import { formatMoney, formatMoneyInput, formatMoneyWhole, formatMoneyWholeOrCents, parseRandsToCents } from '~/lib/money'
import { accountLabel as labelAccount, MANUAL_ACCOUNT_ID, MANUAL_ACCOUNT_LABEL } from '~/lib/spending/accounts'
import { CATEGORY_LABELS, isSpendingCategory, type SpendingCategory } from '~/lib/spending/categories'
import { AUTO_PICK, suggestCategories, type MerchantHint, type Suggestion } from '~/lib/spending/classify'
import { linkStatus, statusLine } from '~/lib/spending/goal-links'
import { countsToward, goalEffect, withGoalLink, type BudgetRow, type Dashboard, type DashboardTransaction } from '~/lib/spending/insights'
import { transactionSchema, type Account, type Goal, type Transaction } from '~/lib/spending/schema'
import type { Direction, QuickAddKind, QuickAddPreset } from './quick-add-context'

/* ------------------------------------------------------------------ kinds */

/**
 * The four things the customer can add, in the order they're offered. The add
 * flow's first question and the overview's add tile both read this list.
 */
export const QUICK_ADD_KINDS: readonly {
  id: QuickAddKind
  label: string
  hint: string
  icon: IconName
  /** The amount question for this kind. */
  question: string
}[] = [
  { id: 'spent', label: 'Spent', hint: 'Money out', icon: 'shopping', question: 'How much did you spend?' },
  { id: 'received', label: 'Received', hint: 'Money in', icon: 'income', question: 'How much came in?' },
  { id: 'saved', label: 'Saved', hint: 'Savings goal', icon: 'savings', question: 'How much did you move?' },
  { id: 'debt', label: 'Debt', hint: 'Pay off or borrow', icon: 'debt', question: 'How much was it?' },
]

export const kindInfo = (kind: QuickAddKind) => QUICK_ADD_KINDS.find((k) => k.id === kind) ?? QUICK_ADD_KINDS[0]!

export const DIRECTION_LABELS: Record<'saved' | 'debt', Record<Direction, string>> = {
  saved: { toward: 'Put money in', away: 'Took money out' },
  debt: { toward: 'Paid some off', away: 'Borrowed more' },
}

/** The account an entry is filed against with no account to choose; shared with the transactions list. */
export { MANUAL_ACCOUNT_ID, MANUAL_ACCOUNT_LABEL }

/** Limits from transactionSchema, checked as the customer goes rather than at the end. */
export const MAX_MERCHANT = 80
export const MAX_NOTE = 120
/** R100 million, the most one amount can hold anywhere in the app. */
export const MAX_AMOUNT = 100_000_000_00

/* ------------------------------------------------------------------ state */

export type StepId = 'kind' | 'amount' | 'where' | 'category' | 'goal' | 'link' | 'details' | 'review'

/**
 * Every step a kind can ask, in the order the flow walks them; a path is always
 * a subsequence of its kind's order. Saved and debt ask which goal first, so the
 * flow can offer the transaction that's already here before asking for an amount.
 */
export const STEP_ORDERS: Record<QuickAddKind, readonly StepId[]> = {
  spent: ['kind', 'amount', 'where', 'category', 'details', 'review'],
  received: ['kind', 'amount', 'where', 'details', 'review'],
  saved: ['kind', 'goal', 'link', 'amount', 'details', 'review'],
  debt: ['kind', 'goal', 'link', 'amount', 'details', 'review'],
}

/** Everything the customer has answered so far, as typed. */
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

/** What the flow needs to know about the customer's money, taken from the dashboard. */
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
  d: Pick<Dashboard, 'accounts' | 'goals' | 'budgets' | 'merchantIndex'> & Partial<Pick<Dashboard, 'allTransactions'>>,
  historyFrom?: IsoDate,
  today: IsoDate = todayIso(),
): FlowContext {
  return {
    payable: d.accounts.filter((a) => a.origin !== 'statement'),
    savingsGoals: d.goals.filter((g) => g.goal.kind === 'save').map((g) => g.goal),
    debtGoals: d.goals.filter((g) => g.goal.kind === 'debt').map((g) => g.goal),
    customBudgets: d.budgets.rows.filter((r) => r.category === null && r.phase !== 'ended'),
    merchantIndex: d.merchantIndex,
    today,
    historyFrom,
    goals: d.goals.map((g) => g.goal),
    transactions: d.allTransactions ?? [],
    accounts: d.accounts,
  }
}

/** The everyday cheque account if there is one, else the first account, else cash. */
export function defaultAccountId(payable: Account[]): string {
  return payable.find((a) => a.kind === 'cheque')?.id ?? payable[0]?.id ?? MANUAL_ACCOUNT_ID
}

/** "Everyday cheque ·· 2411", or "Cash or other" (the shared wording, as in the transactions list). */
export const accountLabel = (accountId: string, ctx: Pick<FlowContext, 'payable'>) => labelAccount(accountId, ctx.payable)

const accountOk = (accountId: string, ctx: FlowContext) =>
  accountId === MANUAL_ACCOUNT_ID ? ctx.payable.length === 0 : ctx.payable.some((a) => a.id === accountId)

/**
 * The draft with an account that's still on offer: if the chosen one went away
 * mid-flow (removed in another tab, or a sync), fall back to the default.
 */
export function withValidAccount(draft: QuickAddDraft, ctx: FlowContext): QuickAddDraft {
  return accountOk(draft.accountId, ctx) ? draft : { ...draft, accountId: defaultAccountId(ctx.payable) }
}

export function goalsFor(kind: QuickAddKind, ctx: Pick<FlowContext, 'savingsGoals' | 'debtGoals'>): Goal[] {
  return kind === 'saved' ? ctx.savingsGoals : kind === 'debt' ? ctx.debtGoals : []
}

/** The goal a saved/debt entry moves. Never guessed: the customer picks it, or arrives with it. */
export const goalOf = (draft: QuickAddDraft, ctx: FlowContext) => goalsFor(draft.kind, ctx).find((g) => g.id === draft.goalId)

export function initialDraft(preset: QuickAddPreset, ctx: FlowContext): QuickAddDraft {
  const presetGoal = [...ctx.savingsGoals, ...ctx.debtGoals].find((g) => g.id === preset.goalId)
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
    accountId: defaultAccountId(ctx.payable),
    date: ctx.today,
    note: '',
    linkId: '',
    linkAnswered: false,
  }
}

/** True once the customer has typed or chosen something they'd lose by closing. */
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

/* ------------------------------------------------------------------ link */

/**
 * Whether to ask "Is it already in your transactions?": money into savings or
 * a payment off a debt (taking out and borrowing are always added as an
 * amount), when there's anything here to pick from.
 */
export function asksLink(draft: Pick<QuickAddDraft, 'kind' | 'direction'>, ctx: Pick<FlowContext, 'transactions'>): boolean {
  return (draft.kind === 'saved' || draft.kind === 'debt') && draft.direction === 'toward' && ctx.transactions.some((t) => t.goalId === undefined)
}

/** The transaction picked on the link step, while it applies (the step is asked, and it's still here). */
export function linkOf(draft: QuickAddDraft, ctx: Pick<FlowContext, 'transactions'>): DashboardTransaction | undefined {
  if (!draft.linkId || !asksLink(draft, ctx)) return undefined
  return ctx.transactions.find((t) => t.id === draft.linkId)
}

/** What a picked transaction would do: count towards the goal, as it would show once linked. */
export function buildLink(draft: QuickAddDraft, ctx: FlowContext): { transaction: DashboardTransaction; goal: Goal; counted: DashboardTransaction } | null {
  const transaction = linkOf(draft, ctx)
  const goal = goalOf(draft, ctx)
  if (!transaction || !goal || !linkStatus(transaction, goal, ctx.goals, ctx.transactions).ok) return null
  return { transaction, goal, counted: withGoalLink(transaction, goal) }
}

/* -------------------------------------------------------------- category */

export type CategoryGuess = {
  category: SpendingCategory | null
  /** Why ORORA chose it, in a sentence; null when the customer chose it themselves. */
  reason: string | null
  /**
   * ORORA chose it (the customer's own history, or one clear keyword), so the
   * category question can be skipped. One the customer tapped on the category
   * step isn't "confident": that step stays in their path.
   */
  confident: boolean
  /** Ranked suggestions for what's typed, offered first on the category step. */
  suggestions: Suggestion[]
}

export function categoryFor(draft: QuickAddDraft, ctx: Pick<FlowContext, 'merchantIndex'>): CategoryGuess {
  if (draft.kind !== 'spent') return { category: null, reason: null, confident: false, suggestions: [] }
  // The customer's own history first, keyword rules second (see classify.ts).
  const suggestions = suggestCategories(draft.merchant, ctx.merchantIndex)
  if (draft.pickedCategory) {
    return { category: draft.pickedCategory, reason: draft.pickReason, confident: draft.pickReason !== null, suggestions }
  }
  const auto = suggestions[0] && suggestions[0].confidence >= AUTO_PICK ? suggestions[0] : undefined
  return { category: auto?.category ?? null, reason: auto?.reason ?? null, confident: Boolean(auto), suggestions }
}

/** The changes when the customer types in the where field: a history pick stops applying once they edit it. */
export function typeMerchant(value: string, draft: Pick<QuickAddDraft, 'pickReason'>): Partial<QuickAddDraft> {
  return draft.pickReason ? { merchant: value, pickedCategory: null, pickReason: null } : { merchant: value }
}

/** The changes when the customer picks a merchant they've paid before: its category, and its last amount if none is typed. */
export function pickFromHistory(hint: MerchantHint, draft: Pick<QuickAddDraft, 'amountText'>): Partial<QuickAddDraft> {
  return {
    merchant: hint.merchant,
    pickedCategory: hint.category,
    pickReason: `Filed like your ${hint.count === 1 ? 'last' : `${hint.count}`} ${hint.merchant} purchase${hint.count === 1 ? '' : 's'}`,
    ...(draft.amountText.trim() ? {} : { amountText: formatMoneyInput(hint.lastAmount) }),
  }
}

/* ------------------------------------------------------------------ path */

/**
 * Steps where the customer actually has a choice:
 * - kind, amount and review are always asked (kind stays in the path so Back
 *   reaches it, even when an entry point already chose it);
 * - spent asks where, then the category unless ORORA is confident, then the
 *   details when there's more than one account or a custom budget to assign;
 * - received asks who paid, then the details when there's more than one
 *   account or a savings goal it could go towards;
 * - saved and debt ask which goal, unless the entry point already pointed at
 *   one with a direction (a goal's own "add money").
 * A skipped details step leaves the date at today; the review sentence still
 * links to it, so it can be changed.
 */
export function pathFor(draft: QuickAddDraft, ctx: FlowContext, preset: QuickAddPreset = {}): StepId[] {
  const path: StepId[] = ['kind']
  const choosesAccount = ctx.payable.length > 1
  switch (draft.kind) {
    case 'spent':
      path.push('amount', 'where')
      if (!categoryFor(draft, ctx).confident) path.push('category')
      if (choosesAccount || ctx.customBudgets.length > 0) path.push('details')
      break
    case 'received':
      path.push('amount', 'where')
      if (choosesAccount || ctx.savingsGoals.length > 0) path.push('details')
      break
    case 'saved':
    case 'debt': {
      const arrivedWithGoal = Boolean(preset.goalId && preset.direction && draft.goalId === preset.goalId && goalOf(draft, ctx))
      if (!arrivedWithGoal) path.push('goal')
      if (asksLink(draft, ctx)) path.push('link')
      // A transaction that's already here brings its own amount and date.
      if (!linkOf(draft, ctx)) path.push('amount')
      break
    }
  }
  path.push('review')
  return path
}

/**
 * Where the flow opens: the kind question, or the first question after it when
 * an entry point already chose the kind (the amount; for saved and debt the
 * goal, or straight to "Is it already in your transactions?" from a goal's own button).
 */
export function startStep(preset: QuickAddPreset, draft: QuickAddDraft, ctx: FlowContext): StepId {
  if (!preset.kind && !preset.goalId) return 'kind'
  return stepAfter('kind', pathFor(draft, ctx, preset), draft.kind)
}

const rank = (step: StepId, kind: QuickAddKind) => STEP_ORDERS[kind].indexOf(step)

/**
 * The step after this one. The current step may be off the path (opened from
 * the review sentence even though it was skipped), so this goes by the kind's
 * whole order rather than the step's index in the path.
 */
export function stepAfter(step: StepId, path: readonly StepId[], kind: QuickAddKind): StepId {
  return path.find((s) => rank(s, kind) > rank(step, kind)) ?? 'review'
}

/** The step before this one, or null on the first. */
export function stepBefore(step: StepId, path: readonly StepId[], kind: QuickAddKind): StepId | null {
  return [...path].reverse().find((s) => rank(s, kind) < rank(step, kind)) ?? null
}

/* ------------------------------------------------------------ validation */

const DETAILS_QUESTIONS: Record<QuickAddKind, string> = {
  spent: 'When, and paid with what?',
  received: 'When, and into which account?',
  saved: 'When was it?',
  debt: 'When was it?',
}

const AMOUNT_QUESTIONS: Record<'saved' | 'debt', Record<Direction, string>> = {
  saved: { toward: 'How much did you put in?', away: 'How much did you take out?' },
  debt: { toward: 'How much did you pay?', away: 'How much did you borrow?' },
}

/** The one question a step asks. */
export function questionFor(step: StepId, draft: QuickAddDraft, ctx: FlowContext): string {
  switch (step) {
    case 'kind':
      return 'What happened?'
    case 'amount':
      return draft.kind === 'saved' || draft.kind === 'debt' ? AMOUNT_QUESTIONS[draft.kind][draft.direction] : kindInfo(draft.kind).question
    case 'link':
      return 'Is it already in your transactions?'
    case 'where':
      return draft.kind === 'received' ? 'Who paid you?' : 'Where did you spend it?'
    case 'category':
      return 'What kind of spending?'
    case 'goal':
      return draft.kind === 'debt' ? 'Which debt?' : 'Which goal?'
    case 'details':
      return (draft.kind === 'spent' || draft.kind === 'received') && ctx.payable.length > 1 ? DETAILS_QUESTIONS[draft.kind] : 'When was it?'
    case 'review':
      return 'Does this look right?'
  }
}

/** Problems with the answers on one step, by field. Empty when the step is fine. */
export function validateStep(step: StepId, draft: QuickAddDraft, ctx: FlowContext): FieldErrors {
  const errors: FieldErrors = {}
  switch (step) {
    case 'amount': {
      const cents = parseRandsToCents(draft.amountText)
      if (cents === null || cents <= 0) errors.amount = 'Enter an amount, like 250 or 99,95'
      else if (cents > MAX_AMOUNT) errors.amount = 'That’s more than one transaction can hold'
      break
    }
    case 'where':
      if (draft.merchant.trim().length > MAX_MERCHANT) errors.merchant = `Keep it to ${MAX_MERCHANT} characters`
      break
    case 'category':
      if (draft.kind === 'spent' && !categoryFor(draft, ctx).category) errors.category = 'Pick a category'
      break
    case 'goal':
      if ((draft.kind === 'saved' || draft.kind === 'debt') && !goalOf(draft, ctx)) errors.goal = 'Choose a goal first'
      break
    case 'link': {
      if (!asksLink(draft, ctx)) break
      const picked = draft.linkId ? ctx.transactions.find((t) => t.id === draft.linkId) : undefined
      const goal = goalOf(draft, ctx)
      if (!draft.linkId && !draft.linkAnswered) errors.link = 'Pick it from the list, or add the amount yourself'
      else if (draft.linkId && !picked) errors.link = 'That transaction isn’t here any more. Pick another, or add the amount yourself.'
      else if (picked && goal) {
        const status = linkStatus(picked, goal, ctx.goals, ctx.transactions)
        if (!status.ok) errors.link = `${statusLine(status)}. Pick another, or add the amount yourself.`
      }
      break
    }
    case 'details':
      if (!isoDateSchema.safeParse(draft.date).success) errors.date = 'Pick a date'
      else if (draft.date > ctx.today) errors.date = 'The date can’t be in the future'
      else if (ctx.historyFrom && draft.date < ctx.historyFrom) errors.date = `Pick a date from ${formatDayYear(ctx.historyFrom)} on`
      if (!accountOk(draft.accountId, ctx)) errors.account = 'Choose an account'
      if (draft.note.trim().length > MAX_NOTE) errors.note = `Keep the note to ${MAX_NOTE} characters`
      break
  }
  return errors
}

/** Every step whose answers a kind of transaction needs, skipped or not, in the kind's order. */
function checked(draft: QuickAddDraft, ctx: FlowContext): StepId[] {
  switch (draft.kind) {
    case 'spent':
      return ['amount', 'where', 'category', 'details']
    case 'received':
      return ['amount', 'where', 'details']
    case 'saved':
    case 'debt':
      // A transaction that's already here needs no amount or date of its own.
      return linkOf(draft, ctx) ? ['goal', 'link'] : ['goal', 'link', 'amount', 'details']
  }
}

/** The first step with a problem, and its errors, or null when the transaction (or the link) can be added as it is. */
export function validateAll(draft: QuickAddDraft, ctx: FlowContext): { step: StepId; errors: FieldErrors } | null {
  for (const step of checked(draft, ctx)) {
    const errors = validateStep(step, draft, ctx)
    if (Object.keys(errors).length) return { step, errors }
  }
  return null
}

/* ----------------------------------------------------------- transaction */

/**
 * The transaction the answers make (id 'draft'; the caller gives it a real
 * one), or null while something it needs is missing. Same shapes as before
 * the flow existed, plus the optional note as the description.
 */
export function buildTransaction(draft: QuickAddDraft, ctx: FlowContext): Transaction | null {
  // A transaction that's already here is linked (buildLink), not added again.
  if (linkOf(draft, ctx)) return null
  const amount = parseRandsToCents(draft.amountText)
  if (!amount || amount <= 0) return null
  const note = draft.note.trim()
  const base = { id: 'draft', date: draft.date, accountId: draft.accountId, source: 'manual' as const }
  switch (draft.kind) {
    case 'spent': {
      const { category } = categoryFor(draft, ctx)
      if (!category) return null
      const budget = ctx.customBudgets.find((b) => b.id === draft.budgetId)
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
      const target = ctx.savingsGoals.find((g) => g.id === draft.incomeGoalId)
      return {
        ...base,
        merchant: draft.merchant.trim() || 'Money in',
        description: note || (target ? `Towards ${target.name}` : ''),
        category: 'income',
        amount,
        ...(target ? { goalId: target.id } : {}),
      }
    }
    case 'saved':
    case 'debt': {
      const goal = goalOf(draft, ctx)
      if (!goal) return null
      return {
        ...base,
        merchant: goal.name,
        description: note || DIRECTION_LABELS[draft.kind][draft.direction],
        category: draft.kind === 'saved' ? 'savings' : 'debt',
        amount: draft.direction === 'toward' ? -amount : amount,
        goalId: goal.id,
      }
    }
  }
}

/**
 * The step to send the customer back to when a built transaction wouldn't pass
 * the stored schema (which would otherwise make every hand-added transaction
 * unreadable on the next load), or null when it's fine.
 */
export function invalidStepOf(tx: Transaction): StepId | null {
  const result = transactionSchema.safeParse(tx)
  if (result.success) return null
  const field = result.error.issues[0]?.path[0]
  if (field === 'amount') return 'amount'
  if (field === 'merchant') return 'where'
  if (field === 'category') return 'category'
  if (field === 'goalId') return 'goal'
  return 'details'
}

/** The toast after adding: what happened, in a line. */
export function summarize(t: Transaction, goalName?: string): string {
  const money = formatMoney(Math.abs(t.amount))
  switch (t.category) {
    case 'income':
      return `Added ${money} from ${t.merchant}${t.goalId && goalName ? `, towards ${goalName}` : ''}`
    case 'savings':
      return t.amount < 0 ? `${money} into ${t.merchant}` : `${money} out of ${t.merchant}`
    case 'debt':
      return t.amount < 0 ? `${money} paid off ${t.merchant}` : `${money} more borrowed on ${t.merchant}`
    default:
      return `Added ${money} at ${t.merchant} to ${CATEGORY_LABELS[t.category]}`
  }
}

/* --------------------------------------------------------------- effects */

export type Effect = { key: string; icon: IconName; label: string; from: string; to: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }

// Whole rands unless that would read 'R 0', so a 30-cent overspend still says what it is.
const leftOrOver = (cents: number) => (cents >= 0 ? `${formatMoneyWholeOrCents(cents)} left` : `${formatMoneyWholeOrCents(-cents)} over`)

/** What saving this transaction would do to every budget and goal it touches. */
export function effectsOf(tx: Transaction, d: Pick<Dashboard, 'budgets' | 'goals'>): Effect[] {
  const effects: Effect[] = []
  for (const row of d.budgets.rows) {
    if (!inRange(tx.date, row.window) || !countsToward(tx, row.budget)) continue
    const after = row.remaining - Math.abs(tx.amount)
    effects.push({
      key: `budget-${row.id}`,
      icon: row.category ?? 'flag',
      label: `${row.name} budget`,
      from: leftOrOver(row.remaining),
      to: leftOrOver(after),
      tone: after < 0 ? 'bad' : after < row.limit * 0.1 ? 'warn' : 'neutral',
    })
  }
  for (const row of d.goals) {
    const move = goalEffect(tx, row.goal)
    if (!move) continue
    if (row.goal.kind === 'save') {
      const after = Math.max(0, row.current + move)
      effects.push({
        key: `goal-${row.goal.id}`,
        icon: 'savings',
        label: row.goal.name,
        from: `${formatMoneyWhole(row.current)} saved`,
        to: `${formatMoneyWhole(after)} saved`,
        tone: move > 0 ? 'good' : 'warn',
      })
    } else {
      const after = Math.max(0, row.current - move)
      effects.push({
        key: `goal-${row.goal.id}`,
        icon: 'debt',
        label: row.goal.name,
        from: `${formatMoneyWhole(row.current)} owed`,
        to: `${formatMoneyWhole(after)} owed`,
        tone: move > 0 ? 'good' : 'bad',
      })
    }
  }
  return effects
}

/**
 * What linking a transaction would do: the goal it moves, and the spending it
 * stops counting as ("It stops counting as Other spending."), if it was some.
 */
export function linkEffects(link: NonNullable<ReturnType<typeof buildLink>>, d: Pick<Dashboard, 'budgets' | 'goals'>): { effects: Effect[]; spending: string | null } {
  const { transaction, counted } = link
  const spent = transaction.amount < 0 && isSpendingCategory(transaction.category)
  return {
    effects: effectsOf(counted, d),
    spending: spent ? `It stops counting as ${CATEGORY_LABELS[transaction.category].toLowerCase()} spending.` : null,
  }
}

/** The quiet line on the review when nothing the customer tracks changes. */
export function noEffectLine(tx: Transaction): string {
  if (tx.category === 'income') return 'Counts as money in for the month.'
  if (tx.amount < 0 && tx.category !== 'savings' && tx.category !== 'debt') {
    return `Counts as ${CATEGORY_LABELS[tx.category].toLowerCase()} spending. No budget covers it yet.`
  }
  return 'No goal is affected.'
}

/* ---------------------------------------------------------------- review */

/**
 * One piece of the review sentence. Pieces with a `step` are the customer's
 * answers: tapping one opens that step (and `focus` names the control there).
 * `what` names the answer for screen readers ("Change amount, R 250,00").
 */
export type ReviewPart = { text: string; step?: StepId; focus?: string; what?: string }

/** "today", "yesterday", "3 Nov", or "3 Nov 2025" for another year. */
export function dayLabel(date: IsoDate, today: IsoDate): string {
  if (date === today) return 'today'
  if (date === addDays(today, -1)) return 'yesterday'
  return date.slice(0, 4) === today.slice(0, 4) ? formatDay(date) : formatDayYear(date)
}

/**
 * The review question's sentence, e.g. "You spent R 250,00 at Woolworths,
 * filed under Groceries, paid with Everyday cheque ·· 2411, today."
 */
export function reviewParts(draft: QuickAddDraft, ctx: FlowContext): ReviewPart[] {
  const amount = parseRandsToCents(draft.amountText)
  const money = amount ? formatMoney(amount) : 'an amount'
  const parts: ReviewPart[] = []
  const text = (t: string) => parts.push({ text: t })
  const answer = (t: string, step: StepId, what: string, focus?: string) => parts.push({ text: t, step, what, ...(focus ? { focus } : {}) })

  // "Count R 1 000,00 from Transfer to savings on 01 Nov towards New laptop." The amount and
  // day come with the transaction, so only the two choices made here are answers to tap.
  const linked = linkOf(draft, ctx)
  if (linked) {
    const day = dayLabel(linked.date, ctx.today)
    const when = linked.date === ctx.today || linked.date === addDays(ctx.today, -1) ? ` ${day}` : ` on ${day}`
    text(`Count ${formatMoney(Math.abs(linked.amount))} from `)
    answer(linked.merchant, 'link', 'transaction')
    text(`${when} towards `)
    answer(goalOf(draft, ctx)?.name ?? (draft.kind === 'saved' ? 'a goal' : 'a debt'), 'goal', draft.kind === 'saved' ? 'goal' : 'debt')
    text('.')
    return parts
  }

  const merchant = draft.merchant.trim()
  const choosesAccount = ctx.payable.length > 1
  const day = draft.date === ctx.today || draft.date === addDays(ctx.today, -1) ? '' : 'on '

  switch (draft.kind) {
    case 'spent': {
      const { category } = categoryFor(draft, ctx)
      text('You ')
      answer('spent', 'kind', 'type')
      text(' ')
      answer(money, 'amount', 'amount')
      if (merchant) {
        text(' at ')
        answer(merchant, 'where', 'where')
      }
      text(', filed under ')
      answer(category ? CATEGORY_LABELS[category] : 'a category', 'category', 'category')
      const budget = ctx.customBudgets.find((b) => b.id === draft.budgetId)
      if (budget) {
        text(', also counted towards ')
        answer(budget.name, 'details', 'budget', 'budget')
      }
      if (choosesAccount) {
        text(', paid with ')
        answer(accountLabel(draft.accountId, ctx), 'details', 'account', 'account')
      }
      break
    }
    case 'received': {
      text('You ')
      answer('received', 'kind', 'type')
      text(' ')
      answer(money, 'amount', 'amount')
      if (merchant) {
        text(' from ')
        answer(merchant, 'where', 'who paid')
      }
      if (choosesAccount) {
        text(', into ')
        answer(accountLabel(draft.accountId, ctx), 'details', 'account', 'account')
      }
      const target = ctx.savingsGoals.find((g) => g.id === draft.incomeGoalId)
      if (target) {
        text(', towards ')
        answer(target.name, 'details', 'goal', 'income-goal')
      }
      break
    }
    case 'saved':
    case 'debt': {
      const goal = goalOf(draft, ctx)?.name ?? (draft.kind === 'saved' ? 'a goal' : 'a debt')
      const toward = draft.direction === 'toward'
      const [verb, link] =
        draft.kind === 'saved' ? (toward ? ['put', ' into '] : ['took', ' out of ']) : toward ? ['paid', ' off '] : ['borrowed', ' more on ']
      text('You ')
      answer(verb, 'kind', 'type')
      text(' ')
      answer(money, 'amount', 'amount')
      text(link)
      answer(goal, 'goal', draft.kind === 'saved' ? 'goal' : 'debt')
      break
    }
  }
  text(`, ${day}`)
  answer(dayLabel(draft.date, ctx.today), 'details', 'date', 'date')
  text('.')
  return parts
}

/**
 * The quiet trail of answers above the question ("Spent · R 250,00 ·
 * Woolworths"), so the customer sees where they are without a progress bar.
 * It covers the steps before the current one, including answers ORORA filled
 * in (a confident category), and stays empty on the review, whose sentence
 * already says it all.
 */
export function answerTrail(draft: QuickAddDraft, ctx: FlowContext, step: StepId): string[] {
  if (step === 'review') return []
  const before = (s: StepId) => rank(s, draft.kind) >= 0 && rank(s, draft.kind) < rank(step, draft.kind)
  const trail: string[] = []
  if (before('kind')) trail.push(kindInfo(draft.kind).label)
  const spentOrReceived = draft.kind === 'spent' || draft.kind === 'received'
  if (!spentOrReceived && before('goal')) {
    const goal = goalOf(draft, ctx)
    if (goal) trail.push(goal.name)
  }
  const amount = parseRandsToCents(draft.amountText)
  if (before('amount') && amount && amount > 0) trail.push(formatMoney(amount))
  if (spentOrReceived && before('where') && draft.merchant.trim()) trail.push(draft.merchant.trim())
  if (draft.kind === 'spent' && before('category')) {
    const { category } = categoryFor(draft, ctx)
    if (category) trail.push(CATEGORY_LABELS[category])
  }
  return trail
}
