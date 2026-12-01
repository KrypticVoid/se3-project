// Counting a transaction that's already in ORORA towards a goal, instead of
// adding the same money again by hand. The rules, kept free of React so each
// is unit tested:
//
// - A link is transaction id -> goal id (the sealed, backed-up `goalLinks`
//   setting). A transaction counts towards one goal at most: linking it to a
//   second goal is refused until it stops counting towards the first.
// - A linked transaction is progress by its whole size: money moved into a
//   savings goal, or a payment off a debt (goalEffect in ./insights.ts). Money
//   out filed as spending stops counting as spending (withGoalLink).
// - It can't be linked when it already moves a goal: an entry added for a goal,
//   one linked already, or a purchase on a card a debt goal follows (that goal
//   counts it by itself). Money in on that card can be linked to that same goal
//   only, and then counts once, as a payment, never also by the account rule.
// - Removing a goal drops its links.
//
// What is never linked: taking money out of savings or borrowing more. Those
// are added as an amount, so a link always means "this counted towards it".

import { addDays, formatDay, formatDayYear, type IsoDate } from '~/lib/dates'
import { formatMoney, parseRandsToCents } from '~/lib/money'
import { accountLabel } from './accounts'
import { followingGoal, mirrors, type DashboardTransaction } from './insights'
import { MAX_GOAL_LINKS, type Account, type Goal, type GoalLinks } from './schema'

/** A link that can't be made as asked; the message says why, for the customer. */
export class GoalLinkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GoalLinkError'
  }
}

/** Count a transaction towards a goal. Refused when it already counts towards another, or the list is full. */
export function withLink(links: GoalLinks, transactionId: string, goalId: string): GoalLinks {
  const current = links[transactionId]
  if (current === goalId) return links
  if (current) throw new GoalLinkError('That transaction already counts towards another goal. Stop counting it there first.')
  if (Object.keys(links).length >= MAX_GOAL_LINKS) {
    throw new GoalLinkError(`Up to ${MAX_GOAL_LINKS.toLocaleString('en-ZA')} transactions can count towards goals. Stop counting some before adding more.`)
  }
  return { ...links, [transactionId]: goalId }
}

/** Stop counting a transaction towards its goal. */
export function withoutLink(links: GoalLinks, transactionId: string): GoalLinks {
  if (!(transactionId in links)) return links
  const next = { ...links }
  delete next[transactionId]
  return next
}

/** The links left once these goals are gone. */
export function withoutGoals(links: GoalLinks, goalIds: readonly string[]): GoalLinks {
  const gone = new Set(goalIds)
  return Object.fromEntries(Object.entries(links).filter(([, goalId]) => !gone.has(goalId)))
}

/* ---------------------------------------------------------- what can link */

/**
 * Whether a transaction can be counted towards `goal`:
 * - 'ok': it can;
 * - 'linked': it already counts towards `goal` through a link (this one or another);
 * - 'own': it was added for `goal` (a goal's own entry);
 * - 'follows': a debt goal following its account counts it already;
 * - 'mirror': the other side of the same move (the payment as the card saw it,
 *   say) already counts towards a goal, so this one would count the money twice;
 * - 'away': it's money in that can't be a payment or saving here (see goalsToCount);
 * - 'onCard': a purchase on the card a debt follows, which added to that debt.
 */
export type LinkStatus =
  | { ok: true }
  | { ok: false; reason: 'linked' | 'own' | 'follows'; goal: Goal | undefined }
  | { ok: false; reason: 'mirror'; goal: Goal | undefined; twin: Linkable }
  | { ok: false; reason: 'away'; goal: undefined }
  | { ok: false; reason: 'onCard'; goal: Goal | undefined }

type Linkable = Pick<DashboardTransaction, 'id' | 'merchant' | 'amount' | 'category' | 'goalId' | 'accountId' | 'date' | 'source' | 'goalLinked'>


/**
 * `transactions` (every transaction here, as buildDashboard shows them) lets
 * it also refuse the other side of a move that already counts: a card payment
 * linked from the account that paid it can't be linked again as the card saw it.
 */
export function linkStatus(
  t: Linkable,
  goal: Pick<Goal, 'id' | 'kind'>,
  goals: readonly Goal[],
  transactions: readonly Linkable[] = [],
): LinkStatus {
  const goalNamed = (id: string | undefined) => goals.find((g) => g.id === id)
  if (t.goalLinked) return { ok: false, reason: 'linked', goal: goalNamed(t.goalId) }
  if (t.goalId !== undefined) return { ok: false, reason: 'own', goal: goalNamed(t.goalId) }
  const follower = followingGoal(t, goals)
  if (follower && !(follower.id === goal.id && t.amount > 0)) return { ok: false, reason: 'follows', goal: follower }
  const twin = transactions.find((other) => other.goalLinked && mirrors(other, t))
  if (twin) return { ok: false, reason: 'mirror', goal: goalNamed(twin.goalId), twin }
  if (goal.kind === 'debt') {
    const target = goals.find((g) => g.id === goal.id)
    // Money in is a payment only when it lands on the account the debt follows.
    if (t.amount > 0 && (!target?.accountId || target.accountId !== t.accountId)) return { ok: false, reason: 'away', goal: undefined }
    // Money out on the debt's own card is spending on it (from before the goal began,
    // or the account rule would have it already): it added to the debt, never paid it off.
    if (t.amount < 0 && target?.accountId === t.accountId) return { ok: false, reason: 'onCard', goal: target }
  }
  return { ok: true }
}

/** "Counts towards Holiday fund", or why it can't be picked, for a row that isn't a choice. */
export function statusLine(status: LinkStatus): string | null {
  if (status.ok) return null
  switch (status.reason) {
    case 'linked':
    case 'own':
      return status.goal ? `Counts towards ${status.goal.name}` : 'Counts towards a goal'
    case 'follows':
      return status.goal ? `Already counted in ${status.goal.name}` : 'Already counted'
    case 'mirror':
      return `Already counted as ${status.twin.merchant}`
    case 'away':
      return 'Money in, not a payment'
    case 'onCard':
      return status.goal ? `Spending on this card, which adds to ${status.goal.name}` : 'Spending on this card'
  }
}

/**
 * The goals a transaction could count towards from its own sheet: money out
 * towards any goal; money in towards savings goals, or as a payment towards
 * the debt that follows its account. None when it already moves a goal, or
 * when the other side of the same move already counts (pass `transactions`).
 */
export function goalsToCount(t: Linkable, goals: readonly Goal[], transactions: readonly Linkable[] = []): Goal[] {
  return goals.filter((g) => linkStatus(t, g, goals, transactions).ok)
}

/* ------------------------------------------------------------- candidates */

/** How far back the likely matches look. */
export const CANDIDATE_DAYS = 60
/** Most likely matches offered at once: few enough to read at a glance, and the step fits a laptop screen. */
export const MAX_CANDIDATES = 4

/** Words of a move into savings; a plain transfer could be either, so it needs no other word. */
const SAVING_WORDS = /\b(sav(e|es|ing|ings)|pocket|invest(ment)?s?|tfsa|unit trust|money market|stash|vault|nest ?egg)\b/i
/**
 * Words of a payment towards a debt. Not "card": banks write "Card purchase"
 * on every swipe, and "Credit card payment" is found by "payment".
 */
const PAYMENT_WORDS = /\b(payments?|pmt|repay(ment)?s?|loan|instal+ments?|bond|finance|settlement)\b/i
const TRANSFER_WORDS = /\b(transfer|trf|tfr|eft)\b/i
/**
 * What a move between the customer's own pots is filed as, before anyone
 * files it as a saving or a payment: banks call transfers "other", and debit
 * orders for a loan "bills". A purchase (groceries, eating out…) is never offered.
 */
const MOVE_CATEGORIES: Record<Goal['kind'], readonly string[]> = { save: ['other'], debt: ['other', 'bills'] }
const GENERIC_GOAL_WORDS = new Set(['goal', 'fund', 'funds', 'savings', 'saving', 'save', 'debt', 'loan', 'card', 'credit', 'account', 'money', 'more', 'some', 'with'])

/** Words of a goal's name worth finding in a bank line ("New laptop" -> laptop). */
const nameWords = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERIC_GOAL_WORDS.has(w))

const textOf = (t: Pick<DashboardTransaction, 'merchant' | 'description'>) => `${t.merchant} ${t.description}`.toLowerCase()

/**
 * Money out that reads like a move into this goal (filed as a saving or a
 * payment already, or a transfer whose words say so), or money in on the card
 * a debt follows. A line that names another of the customer's goals belongs to that one.
 */
function looksLike(t: DashboardTransaction, goal: Goal, goals: readonly Goal[]): boolean {
  if (t.amount > 0) return goal.kind === 'debt' && goal.accountId !== undefined && t.accountId === goal.accountId
  if (t.category === (goal.kind === 'save' ? 'savings' : 'debt')) return true
  if (!MOVE_CATEGORIES[goal.kind].includes(t.category)) return false
  const text = textOf(t)
  const names = (g: Goal) => nameWords(g.name).some((w) => text.includes(w))
  const named = names(goal)
  if (!named && goals.some((g) => g.id !== goal.id && names(g))) return false
  const saving = SAVING_WORDS.test(text)
  const paying = PAYMENT_WORDS.test(text)
  const plainTransfer = TRANSFER_WORDS.test(text) && !saving && !paying
  return named || plainTransfer || (goal.kind === 'save' ? saving && !paying : paying && !saving)
}

/**
 * Up to four transactions from the last 60 days that look like the money this
 * goal is about (transfers into savings, payments towards a debt), newest
 * first. Left out: anything that can't be linked to it, and the other side of
 * a move already linked to any goal (the same payment seen from the card and
 * from the account that paid). When both sides of one move are here, only the
 * money out is offered.
 */
export function linkCandidates(
  transactions: readonly DashboardTransaction[],
  goal: Goal,
  goals: readonly Goal[],
  today: IsoDate,
  limit = MAX_CANDIDATES,
): DashboardTransaction[] {
  const from = addDays(today, -CANDIDATE_DAYS)
  const recent = transactions.filter((t) => t.date >= from && t.date <= today)
  const linked = recent.filter((t) => t.goalLinked)
  const likely = recent.filter((t) => linkStatus(t, goal, goals).ok && looksLike(t, goal, goals) && !linked.some((l) => mirrors(l, t)))
  return likely
    .filter((t) => !(t.amount > 0 && likely.some((other) => other.amount < 0 && mirrors(other, t))))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, limit)
}

/** Most search results shown at once (as many as the likely matches, so the step keeps its size). */
export const MAX_RESULTS = 4

/**
 * Every transaction whose merchant or description has the words typed, or
 * whose amount is the one typed ("1000", "1 000,50"), newest first. Ones that
 * can't be picked are kept, so the customer sees why (statusLine).
 */
export function searchTransactions(transactions: readonly DashboardTransaction[], query: string, limit = MAX_RESULTS): DashboardTransaction[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const cents = /\d/.test(q) ? parseRandsToCents(q.replace(/^r\s*/, '')) : null
  const words = q.split(/\s+/)
  const out: DashboardTransaction[] = []
  for (const t of transactions) {
    const text = textOf(t)
    if ((cents !== null && cents > 0 && Math.abs(t.amount) === cents) || words.every((w) => text.includes(w))) out.push(t)
    if (out.length >= limit) break
  }
  return out
}

/** "01 Nov · Everyday cheque ·· 2411" (with the year when it isn't this one). */
export function linkRowDetail(t: Pick<DashboardTransaction, 'date' | 'accountId'>, accounts: Account[], today: IsoDate): string {
  const day = t.date.slice(0, 4) === today.slice(0, 4) ? formatDay(t.date) : formatDayYear(t.date)
  return `${day} · ${accountLabel(t.accountId, accounts)}`
}

/** The toast after linking: "Counted R 1 000,00 from Transfer to savings towards New laptop". */
export function summarizeLink(t: Pick<DashboardTransaction, 'amount' | 'merchant'>, goalName: string): string {
  return `Counted ${formatMoney(Math.abs(t.amount))} from ${t.merchant} towards ${goalName}`
}
