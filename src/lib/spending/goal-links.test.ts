import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  GoalLinkError,
  goalsToCount,
  linkCandidates,
  linkStatus,
  searchTransactions,
  statusLine,
  summarizeLink,
  withLink,
  withoutGoals,
  withoutLink,
} from './goal-links'
import { buildDashboard, type DashboardInput } from './insights'
import { mergeSetting } from './merge'
import { goalLinksSchema, MAX_GOAL_LINKS, type Goal, type GoalLinks, type Transaction } from './schema'

const TODAY = '2026-11-20'
const plain = (text: string) => text.replace(/[  ]/g, ' ')

const tx = (id: string, date: string, amount: number, category: Transaction['category'], extra: Partial<Transaction> = {}): Transaction => ({
  id,
  date,
  merchant: id,
  description: '',
  category,
  amount,
  accountId: 'acc_cheque',
  ...extra,
})

const laptop: Goal = { id: 'g_laptop', name: 'New laptop', kind: 'save', target: 3_000_000, startAmount: 100_000, createdAt: '2026-10-01' }
const holiday: Goal = { id: 'g_holiday', name: 'Holiday fund', kind: 'save', target: 1_000_000, startAmount: 0, createdAt: '2026-10-01' }
/** Follows the credit card: purchases on it add to what's owed. */
const card: Goal = { id: 'g_card', name: 'Credit card', kind: 'debt', target: 500_000, startAmount: 0, accountId: 'acc_card', createdAt: '2026-10-01' }
const carLoan: Goal = { id: 'g_car', name: 'Car loan', kind: 'debt', target: 8_000_000, startAmount: 0, createdAt: '2026-10-01' }
const goals = [laptop, holiday, card, carLoan]

const transfer = tx('tx_transfer', '2026-11-01', -100_000, 'other', { merchant: 'Transfer to savings' })
const groceries = tx('tx_shop', '2026-11-02', -45_000, 'groceries', { merchant: 'Checkers' })
const cardPurchase = tx('tx_card_buy', '2026-11-05', -20_000, 'shopping', { merchant: 'Takealot', accountId: 'acc_card' })
/** The card payment as the card sees it: money in on the followed account. */
const cardPaid = tx('tx_card_paid', '2026-11-10', 150_000, 'debt', { merchant: 'Payment received', accountId: 'acc_card' })
/** The same payment from the cheque account that paid it. */
const chequePaid = tx('tx_cheque_paid', '2026-11-09', -150_000, 'other', { merchant: 'Credit card payment' })
const salary = tx('tx_salary', '2026-11-25', 4_000_000, 'income', { merchant: 'Salary' })
const ownSave = tx('man_own', '2026-11-03', -50_000, 'savings', { merchant: 'Holiday fund', goalId: 'g_holiday', source: 'manual' })

function dashboard(transactions: Transaction[], goalLinks: GoalLinks = {}, withGoals = goals) {
  const input: DashboardInput = {
    period: 'this-month',
    asOf: TODAY,
    historyFrom: '2025-12-01',
    transactions,
    budgets: [{ id: 'b_other', name: '', category: 'other', limit: 500_000, period: { kind: 'monthly' } }],
    goals: withGoals,
    overrides: {},
    accounts: [],
    goalLinks,
  }
  return buildDashboard(input)
}
const row = (d: ReturnType<typeof dashboard>, id: string) => d.goals.find((g) => g.goal.id === id)!

describe('a linked bank transfer and a savings goal', () => {
  const before = dashboard([transfer, groceries])
  const after = dashboard([transfer, groceries], { tx_transfer: 'g_laptop' })

  it('moves the goal by the transfer, once', () => {
    assert.equal(row(before, 'g_laptop').current, 100_000)
    assert.equal(row(after, 'g_laptop').current, 200_000)
    assert.equal(row(after, 'g_laptop').thisMonth, 100_000)
    // No other goal sees it.
    assert.equal(row(after, 'g_holiday').current, 0)
  })

  it('stops counting the transfer as spending, in totals and budgets', () => {
    assert.equal(before.totals.spent.current, 145_000)
    assert.equal(after.totals.spent.current, 45_000)
    assert.equal(before.budgets.rows[0]!.spent, 100_000)
    assert.equal(after.budgets.rows[0]!.spent, 0)
    const linked = after.allTransactions.find((t) => t.id === 'tx_transfer')!
    assert.deepEqual([linked.goalId, linked.goalLinked, linked.category, linked.bankCategory], ['g_laptop', true, 'savings', 'other'])
    assert.deepEqual(after.goalLinks, { tx_transfer: 'g_laptop' })
  })

  it('puts it in the savings line once', () => {
    const saved = after.series.lines['saved-in']
    assert.ok(saved)
    assert.equal(saved.values.filter((v) => v !== null).at(-1), 100_000)
  })

  it('counts money in linked to savings as money into the pot', () => {
    const d = dashboard([tx('tx_bonus', '2026-11-12', 300_000, 'income')], { tx_bonus: 'g_holiday' })
    assert.equal(row(d, 'g_holiday').current, 300_000)
    // Still money in for the month.
    assert.equal(d.totals.income.current, 300_000)
  })
})

describe('a linked card payment and a debt goal that follows the card', () => {
  it('counts a purchase on the card by the account rule alone', () => {
    const d = dashboard([cardPurchase])
    assert.equal(row(d, 'g_card').current, 520_000)
  })

  it('moves the debt once for a payment linked from the account that paid', () => {
    const d = dashboard([cardPurchase, chequePaid], { tx_cheque_paid: 'g_card' })
    assert.equal(row(d, 'g_card').current, 520_000 - 150_000)
    assert.equal(d.totals.spent.current, 20_000)
  })

  it('moves the debt once for the payment as the card sees it, never also by the account rule', () => {
    // Unlinked, the account rule reads money in filed as debt as more borrowed.
    assert.equal(row(dashboard([cardPaid]), 'g_card').current, 650_000)
    const d = dashboard([cardPaid], { tx_card_paid: 'g_card' })
    assert.equal(row(d, 'g_card').current, 350_000)
  })

  it('never lets a link take a purchase away from the goal that follows its card', () => {
    const d = dashboard([cardPurchase], { tx_card_buy: 'g_laptop' })
    assert.equal(row(d, 'g_card').current, 520_000)
    assert.equal(row(d, 'g_laptop').current, 100_000)
    assert.deepEqual(d.goalLinks, {})
    assert.equal(linkStatus(d.allTransactions[0]!, laptop, goals).ok, false)
    assert.equal(statusLine(linkStatus(d.allTransactions[0]!, laptop, goals)), 'Already counted in Credit card')
    // Not even towards the card itself: a purchase isn't a payment.
    assert.equal(linkStatus(d.allTransactions[0]!, card, goals).ok, false)
  })

  it('takes money in on the card as a payment towards that debt only', () => {
    const d = dashboard([cardPaid])
    const t = d.allTransactions[0]!
    assert.equal(linkStatus(t, card, goals).ok, true)
    assert.equal(linkStatus(t, laptop, goals).ok, false)
    assert.deepEqual(
      goalsToCount(t, goals).map((g) => g.id),
      ['g_card'],
    )
  })

  it('refuses the other side of a payment that already counts, so it isn’t counted twice', () => {
    const d = dashboard([cardPurchase, chequePaid, cardPaid], { tx_cheque_paid: 'g_card' })
    const cardSide = d.allTransactions.find((t) => t.id === 'tx_card_paid')!
    const status = linkStatus(cardSide, card, goals, d.allTransactions)
    assert.equal(status.ok, false)
    assert.deepEqual(!status.ok && [status.reason, status.goal?.id, status.reason === 'mirror' && status.twin.id], ['mirror', 'g_card', 'tx_cheque_paid'])
    assert.equal(statusLine(status), 'Already counted as Credit card payment')
    assert.deepEqual(goalsToCount(cardSide, goals, d.allTransactions), [])
    // Without the list it can't tell; the add flow and the sheet always pass it.
    assert.equal(linkStatus(cardSide, card, goals).ok, true)
    // A payment of another size isn't its twin.
    const other = { ...cardSide, id: 'tx_other', amount: 90_000 }
    assert.equal(linkStatus(other, card, goals, d.allTransactions).ok, true)
  })

  it('never counts a purchase on the debt’s own card as a payment off it, even from before the goal began', () => {
    const before = tx('tx_card_old', '2026-09-20', -72_082, 'shopping', { merchant: 'Superbalist', accountId: 'acc_card' })
    const d = dashboard([before])
    const status = linkStatus(d.allTransactions[0]!, card, goals, d.allTransactions)
    assert.equal(status.ok, false)
    assert.equal(statusLine(status), 'Spending on this card, which adds to Credit card')
    assert.deepEqual(goalsToCount(d.allTransactions[0]!, goals).map((g) => g.id).includes('g_card'), false)
  })

  it('counts a payment once even when two devices linked both of its sides', () => {
    // Older copies on two devices could each link one side; only the earlier side counts.
    const both = dashboard([cardPurchase, chequePaid, cardPaid], { tx_cheque_paid: 'g_card', tx_card_paid: 'g_card' })
    const one = dashboard([cardPurchase, chequePaid, cardPaid], { tx_cheque_paid: 'g_card' })
    assert.deepEqual(both.goalLinks, { tx_cheque_paid: 'g_card' })
    assert.equal(row(both, 'g_card').current, row(one, 'g_card').current, 'exactly as if only the first side were linked')
  })

  it('pays off a debt with no card by its whole size', () => {
    const d = dashboard([tx('tx_car', '2026-11-15', -350_000, 'bills', { merchant: 'Car finance' })], { tx_car: 'g_car' })
    assert.equal(row(d, 'g_car').current, 8_000_000 - 350_000)
    const paid = d.series.lines['paid-debt']
    assert.ok(paid)
    assert.equal(paid.values.filter((v) => v !== null).at(-1), 350_000)
  })
})

describe('one goal per transaction', () => {
  it('refuses a second goal until the first link is gone', () => {
    const links = withLink({}, 'tx_transfer', 'g_laptop')
    assert.equal(withLink(links, 'tx_transfer', 'g_laptop'), links)
    assert.throws(() => withLink(links, 'tx_transfer', 'g_holiday'), GoalLinkError)
    assert.deepEqual(withLink(withoutLink(links, 'tx_transfer'), 'tx_transfer', 'g_holiday'), { tx_transfer: 'g_holiday' })
  })

  it('never links an entry made for a goal, nor one linked already', () => {
    const d = dashboard([ownSave, transfer], { man_own: 'g_laptop', tx_transfer: 'g_holiday' })
    // The entry's own goal wins; the stray link is ignored.
    assert.equal(row(d, 'g_holiday').current, 50_000 + 100_000)
    assert.equal(row(d, 'g_laptop').current, 100_000)
    const own = d.allTransactions.find((t) => t.id === 'man_own')!
    const linked = d.allTransactions.find((t) => t.id === 'tx_transfer')!
    assert.deepEqual(linkStatus(own, laptop, goals), { ok: false, reason: 'own', goal: holiday })
    assert.equal(statusLine(linkStatus(linked, laptop, goals)), 'Counts towards Holiday fund')
    assert.deepEqual(goalsToCount(linked, goals), [])
  })

  it('stops at the list’s limit', () => {
    const full = Object.fromEntries(Array.from({ length: MAX_GOAL_LINKS }, (_, i) => [`tx_${i}`, 'g_laptop']))
    assert.throws(() => withLink(full, 'tx_new', 'g_laptop'), GoalLinkError)
    assert.equal(goalLinksSchema.safeParse(full).success, true)
    assert.equal(goalLinksSchema.safeParse({ ...full, tx_new: 'g_laptop' }).success, false)
  })
})

describe('removing a goal', () => {
  it('drops its links, and a link to a missing goal counts for nothing', () => {
    const links = { tx_transfer: 'g_laptop', tx_shop: 'g_holiday' }
    assert.deepEqual(withoutGoals(links, ['g_laptop']), { tx_shop: 'g_holiday' })
    const d = dashboard([transfer], { tx_transfer: 'g_gone' })
    assert.deepEqual(d.goalLinks, {})
    assert.equal(d.totals.spent.current, 100_000)
    assert.equal(d.allTransactions[0]!.goalLinked, undefined)
  })
})

describe('merging goal links', () => {
  it('keeps links from both copies, and the backup’s goal for one both link', () => {
    assert.deepEqual(mergeSetting('goalLinks', { a: 'g_1', b: 'g_2' }, { b: 'g_9', c: 'g_3' }), { a: 'g_1', b: 'g_2', c: 'g_3' })
  })

  it('never makes a copy longer than the schema takes', () => {
    const backup = Object.fromEntries(Array.from({ length: MAX_GOAL_LINKS }, (_, i) => [`b${i}`, 'g_1']))
    const merged = mergeSetting('goalLinks', backup, { mine: 'g_2' })
    assert.equal(Object.keys(merged).length, MAX_GOAL_LINKS)
    assert.equal(merged.mine, undefined)
    assert.equal(goalLinksSchema.safeParse(merged).success, true)
  })
})

describe('finding the transaction', () => {
  const sameMove = tx('tx_card_in', '2026-11-11', 150_000, 'income', { merchant: 'Payment received', accountId: 'acc_card' })
  const old = tx('tx_old', '2026-09-01', -100_000, 'other', { merchant: 'Transfer to savings' })
  const laptopNamed = tx('tx_named', '2026-11-04', -80_000, 'other', { merchant: 'EFT', description: 'Laptop money' })
  const all = [transfer, groceries, cardPurchase, chequePaid, sameMove, old, laptopNamed, ownSave]

  it('offers recent money out that reads like a saving, newest first', () => {
    const d = dashboard(all)
    assert.deepEqual(
      linkCandidates(d.allTransactions, laptop, goals, TODAY).map((t) => t.id),
      ['tx_named', 'tx_transfer'],
    )
  })

  it('offers payments for a debt, and only the money out of a move seen from both sides', () => {
    const d = dashboard(all)
    assert.deepEqual(
      linkCandidates(d.allTransactions, card, goals, TODAY).map((t) => t.id),
      ['tx_cheque_paid'],
    )
    // Once one side counts, the other side isn't offered at all.
    const linked = dashboard(all, { tx_cheque_paid: 'g_card' })
    assert.deepEqual(linkCandidates(linked.allTransactions, card, goals, TODAY), [])
  })

  it('searches every transaction by words or amount, keeping ones that can’t be picked', () => {
    const d = dashboard(all, { tx_transfer: 'g_laptop' })
    assert.deepEqual(
      searchTransactions(d.allTransactions, 'transfer sav').map((t) => t.id),
      ['tx_transfer', 'tx_old'],
    )
    assert.deepEqual(
      searchTransactions(d.allTransactions, 'R 1 000').map((t) => t.id),
      ['tx_transfer', 'tx_old'],
    )
    assert.deepEqual(
      searchTransactions(d.allTransactions, '450').map((t) => t.id),
      ['tx_shop'],
    )
    assert.deepEqual(searchTransactions(d.allTransactions, '  '), [])
  })

  it('never offers a purchase, even one whose bank line says “card”', () => {
    const swipe = tx('tx_swipe', '2026-11-12', -73_180, 'groceries', { merchant: 'Woolworths Food', description: 'Card purchase' })
    const finance = tx('tx_finance', '2026-11-15', -350_000, 'bills', { merchant: 'WesBank car finance', description: 'Debit order' })
    const d = dashboard([swipe, finance, chequePaid, transfer])
    assert.deepEqual(
      linkCandidates(d.allTransactions, carLoan, goals, TODAY).map((t) => t.id),
      ['tx_finance', 'tx_cheque_paid'],
    )
    assert.deepEqual(
      linkCandidates(d.allTransactions, laptop, goals, TODAY).map((t) => t.id),
      ['tx_transfer'],
    )
  })

  it('offers four at most', () => {
    const many = Array.from({ length: 6 }, (_, i) => tx(`tx_t${i}`, `2026-11-1${i}`, -10_000, 'other', { merchant: 'Transfer to savings' }))
    assert.deepEqual(
      linkCandidates(dashboard(many).allTransactions, laptop, goals, TODAY).map((t) => t.id),
      ['tx_t5', 'tx_t4', 'tx_t3', 'tx_t2'],
    )
  })

  it('words the toast', () => {
    assert.equal(plain(summarizeLink(transfer, 'New laptop')), 'Counted R 1 000,00 from Transfer to savings towards New laptop')
  })

  it('leaves out salary still to come and anything older than two months', () => {
    const d = dashboard([salary, old])
    assert.deepEqual(linkCandidates(d.allTransactions, laptop, goals, TODAY), [])
  })
})
