import { addDays, formatDay, formatDayYear, type IsoDate } from '~/lib/dates'
import { formatMoney, parseRandsToCents } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'
import { accountLabel } from './accounts'
import { followingGoal, mirrors, type DashboardTransaction } from './insights'
import { MAX_GOAL_LINKS, type Account, type Goal, type GoalLinks } from './schema'

// A linked transaction counts towards one goal at most, by its whole size.

/** Its message is for the customer. */
export class GoalLinkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GoalLinkError'
  }
}

/** Refused when it already counts towards another goal, or the list is full. */
export function withLink(links: GoalLinks, transactionId: string, goalId: string): GoalLinks {
  const current = links[transactionId]
  if (current === goalId) return links
  if (current) throw new GoalLinkError(messages.plan_link_error_taken())
  if (Object.keys(links).length >= MAX_GOAL_LINKS) {
    throw new GoalLinkError(messages.plan_link_error_full({ max: MAX_GOAL_LINKS.toLocaleString('en-ZA') }))
  }
  return { ...links, [transactionId]: goalId }
}

export function withoutLink(links: GoalLinks, transactionId: string): GoalLinks {
  if (!(transactionId in links)) return links
  const next = { ...links }
  delete next[transactionId]
  return next
}

export function withoutGoals(links: GoalLinks, goalIds: readonly string[]): GoalLinks {
  const gone = new Set(goalIds)
  return Object.fromEntries(Object.entries(links).filter(([, goalId]) => !gone.has(goalId)))
}

/* ---------------------------------------------------------- what can link */

// follows: its debt counts it already; mirror: the other side counts; away: money in; onCard: added to the debt.
export type LinkStatus =
  | { ok: true }
  | { ok: false; reason: 'linked' | 'own' | 'follows'; goal: Goal | undefined }
  | { ok: false; reason: 'mirror'; goal: Goal | undefined; twin: Linkable }
  | { ok: false; reason: 'away'; goal: undefined }
  | { ok: false; reason: 'onCard'; goal: Goal | undefined }

type Linkable = Pick<DashboardTransaction, 'id' | 'merchant' | 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source' | 'goalLinked'>

/** With `transactions`, it also refuses the other side of a move that already counts. */
export function linkStatus(
  transaction: Linkable,
  goal: Pick<Goal, 'id' | 'kind'>,
  goals: readonly Goal[],
  transactions: readonly Linkable[] = [],
): LinkStatus {
  const goalNamed = (id: string | undefined) => goals.find((candidate) => candidate.id === id)
  if (transaction.goalLinked) return { ok: false, reason: 'linked', goal: goalNamed(transaction.goalId) }
  if (transaction.goalId !== undefined) return { ok: false, reason: 'own', goal: goalNamed(transaction.goalId) }
  const follower = followingGoal(transaction, goals)
  if (follower && !(follower.id === goal.id && transaction.amount > 0)) return { ok: false, reason: 'follows', goal: follower }
  const twin = transactions.find((other) => other.goalLinked && mirrors(other, transaction))
  if (twin) return { ok: false, reason: 'mirror', goal: goalNamed(twin.goalId), twin }
  if (goal.kind === 'debt') {
    const target = goals.find((candidate) => candidate.id === goal.id)
    // Money in is a payment only when it lands on the account the debt follows.
    if (transaction.amount > 0 && (!target?.accountId || target.accountId !== transaction.accountId)) return { ok: false, reason: 'away', goal: undefined }
    // Money out on the debt's own card added to the debt (before the goal, or the account rule has it).
    if (transaction.amount < 0 && target?.accountId === transaction.accountId) return { ok: false, reason: 'onCard', goal: target }
  }
  return { ok: true }
}

/** "Counts towards Holiday fund", or why it can't be picked, for a row that isn't a choice. */
export function statusLine(status: LinkStatus): string | null {
  if (status.ok) return null
  switch (status.reason) {
    case 'linked':
    case 'own':
      return status.goal ? messages.plan_link_status_counts({ name: status.goal.name }) : messages.plan_link_status_counts_unknown()
    case 'follows':
      return status.goal ? messages.plan_link_status_follows({ name: status.goal.name }) : messages.plan_link_status_follows_unknown()
    case 'mirror':
      return messages.plan_link_status_mirror({ merchant: status.twin.merchant })
    case 'away':
      return messages.plan_link_status_away()
    case 'onCard':
      return status.goal ? messages.plan_link_status_on_card({ name: status.goal.name }) : messages.plan_link_status_on_card_unknown()
  }
}

/** Money out towards any goal; money in towards savings, or as a payment to the debt on its account. */
export function goalsToCount(transaction: Linkable, goals: readonly Goal[], transactions: readonly Linkable[] = []): Goal[] {
  return goals.filter((goal) => linkStatus(transaction, goal, goals, transactions).ok)
}

/* ------------------------------------------------------------- candidates */

/** How far back the likely matches look. */
export const CANDIDATE_DAYS = 60
/** Few enough to read at a glance, so the step fits a laptop screen. */
export const MAX_CANDIDATES = 4

/** Words of a move into savings; a plain transfer could be either, so it needs no other word. */
const SAVING_WORDS = /\b(sav(e|es|ing|ings)|pocket|invest(ment)?s?|tfsa|unit trust|money market|stash|vault|nest ?egg)\b/i
// Not "card": banks write "Card purchase" on every swipe, and "Credit card payment" has "payment".
const PAYMENT_WORDS = /\b(payments?|pmt|repay(ment)?s?|loan|instal+ments?|bond|finance|settlement)\b/i
const TRANSFER_WORDS = /\b(transfer|trf|tfr|eft)\b/i
// Before anyone files them, banks call transfers "other" and loan debit orders "bills".
const MOVE_CATEGORIES: Record<Goal['kind'], readonly string[]> = { save: ['other'], debt: ['other', 'bills'] }
const GENERIC_GOAL_WORDS = new Set(['goal', 'fund', 'funds', 'savings', 'saving', 'save', 'debt', 'loan', 'card', 'credit', 'account', 'money', 'more', 'some', 'with'])

/** Words of a goal's name worth finding in a bank line ("New laptop" -> laptop). */
const nameWords = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4 && !GENERIC_GOAL_WORDS.has(word))

const textOf = (transaction: Pick<DashboardTransaction, 'merchant' | 'description'>) => `${transaction.merchant} ${transaction.description}`.toLowerCase()

/** Reads like a move into this goal. A line naming another of the customer's goals is that one's. */
function looksLike(transaction: DashboardTransaction, goal: Goal, goals: readonly Goal[]): boolean {
  if (transaction.amount > 0) return goal.kind === 'debt' && goal.accountId !== undefined && transaction.accountId === goal.accountId
  if (transaction.category === (goal.kind === 'save' ? 'savings' : 'debt')) return true
  if (!MOVE_CATEGORIES[goal.kind].includes(transaction.category)) return false
  const text = textOf(transaction)
  const names = (candidate: Goal) => nameWords(candidate.name).some((word) => text.includes(word))
  const named = names(goal)
  if (!named && goals.some((other) => other.id !== goal.id && names(other))) return false
  const saving = SAVING_WORDS.test(text)
  const paying = PAYMENT_WORDS.test(text)
  const plainTransfer = TRANSFER_WORDS.test(text) && !saving && !paying
  return named || plainTransfer || (goal.kind === 'save' ? saving && !paying : paying && !saving)
}

/** Newest first; skips the other side of moves already linked, and offers only a pair's money out. */
export function linkCandidates(
  transactions: readonly DashboardTransaction[],
  goal: Goal,
  goals: readonly Goal[],
  today: IsoDate,
  limit = MAX_CANDIDATES,
): DashboardTransaction[] {
  const from = addDays(today, -CANDIDATE_DAYS)
  const recent = transactions.filter((transaction) => transaction.date >= from && transaction.date <= today)
  const linked = recent.filter((transaction) => transaction.goalLinked)
  const likely = recent.filter((transaction) => linkStatus(transaction, goal, goals).ok && looksLike(transaction, goal, goals) && !linked.some((linkedTransaction) => mirrors(linkedTransaction, transaction)))
  return likely
    .filter((transaction) => !(transaction.amount > 0 && likely.some((other) => other.amount < 0 && mirrors(other, transaction))))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, limit)
}

/** As many as the likely matches, so the step keeps its size. */
export const MAX_RESULTS = 4

/** Unpickable ones are kept, so the customer sees why (statusLine). */
export function searchTransactions(transactions: readonly DashboardTransaction[], query: string, limit = MAX_RESULTS): DashboardTransaction[] {
  const search = query.trim().toLowerCase()
  if (!search) return []
  const cents = /\d/.test(search) ? parseRandsToCents(search.replace(/^r\s*/, '')) : null
  const words = search.split(/\s+/)
  const out: DashboardTransaction[] = []
  for (const transaction of transactions) {
    const text = textOf(transaction)
    if ((cents !== null && cents > 0 && Math.abs(transaction.amount) === cents) || words.every((word) => text.includes(word))) out.push(transaction)
    if (out.length >= limit) break
  }
  return out
}

/** "01 Nov · Everyday cheque ·· 2411" (with the year when it isn't this one). */
export function linkRowDetail(transaction: Pick<DashboardTransaction, 'date' | 'accountId'>, accounts: Account[], today: IsoDate): string {
  const day = transaction.date.slice(0, 4) === today.slice(0, 4) ? formatDay(transaction.date) : formatDayYear(transaction.date)
  return `${day} · ${accountLabel(transaction.accountId, accounts)}`
}

/** The toast after linking: "Counted R 1 000,00 from Transfer to savings towards New laptop". */
export function summarizeLink(transaction: Pick<DashboardTransaction, 'amount' | 'merchant'>, goalName: string): string {
  return messages.plan_link_toast_counted({ amount: formatMoney(Math.abs(transaction.amount)), merchant: transaction.merchant, goal: goalName })
}
