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

const makeTransaction = (id: string, date: string, amount: number, category: Transaction['category'], extra: Partial<Transaction> = {}): Transaction => ({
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

const transfer = makeTransaction('tx_transfer', '2026-11-01', -100_000, 'other', { merchant: 'Transfer to savings' })
const groceries = makeTransaction('tx_shop', '2026-11-02', -45_000, 'groceries', { merchant: 'Checkers' })
const cardPurchase = makeTransaction('tx_card_buy', '2026-11-05', -20_000, 'shopping', { merchant: 'Takealot', accountId: 'acc_card' })
/** The card payment as the card sees it: money in on the followed account. */
const cardPaid = makeTransaction('tx_card_paid', '2026-11-10', 150_000, 'debt', { merchant: 'Payment received', accountId: 'acc_card' })
/** The same payment from the cheque account that paid it. */
const chequePaid = makeTransaction('tx_cheque_paid', '2026-11-09', -150_000, 'other', { merchant: 'Credit card payment' })
const salary = makeTransaction('tx_salary', '2026-11-25', 4_000_000, 'income', { merchant: 'Salary' })
const ownSave = makeTransaction('man_own', '2026-11-03', -50_000, 'savings', { merchant: 'Holiday fund', goalId: 'g_holiday', source: 'manual' })

function makeDashboard(transactions: Transaction[], goalLinks: GoalLinks = {}, withGoals = goals) {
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
const row = (dashboard: ReturnType<typeof makeDashboard>, id: string) => dashboard.goals.find((goal) => goal.goal.id === id)!

describe('a linked bank transfer and a savings goal', () => {
  const before = makeDashboard([transfer, groceries])
  const after = makeDashboard([transfer, groceries], { tx_transfer: 'g_laptop' })

  it('moves the goal by the transfer, once', () => {
    assert.equal(row(before, 'g_laptop').current, 100_000)
    assert.equal(row(after, 'g_laptop').current, 200_000)
    assert.equal(row(after, 'g_laptop').thisMonth, 100_000)
    assert.equal(row(after, 'g_holiday').current, 0)
  })

  it('stops counting the transfer as spending, in totals and budgets', () => {
    assert.equal(before.totals.spent.current, 145_000)
    assert.equal(after.totals.spent.current, 45_000)
    assert.equal(before.budgets.rows[0]!.spent, 100_000)
    assert.equal(after.budgets.rows[0]!.spent, 0)
    const linked = after.allTransactions.find((transaction) => transaction.id === 'tx_transfer')!
    assert.deepEqual([linked.goalId, linked.goalLinked, linked.category, linked.bankCategory], ['g_laptop', true, 'savings', 'other'])
    assert.deepEqual(after.goalLinks, { tx_transfer: 'g_laptop' })
  })

  it('puts it in the savings line once', () => {
    const saved = after.series.lines['saved-in']
    assert.ok(saved)
    assert.equal(saved.values.filter((value) => value !== null).at(-1), 100_000)
  })

  it('counts money in linked to savings as money into the pot', () => {
    const dashboard = makeDashboard([makeTransaction('tx_bonus', '2026-11-12', 300_000, 'income')], { tx_bonus: 'g_holiday' })
    assert.equal(row(dashboard, 'g_holiday').current, 300_000)
    assert.equal(dashboard.totals.income.current, 300_000)
  })
})

describe('a linked card payment and a debt goal that follows the card', () => {
  it('counts a purchase on the card by the account rule alone', () => {
    const dashboard = makeDashboard([cardPurchase])
    assert.equal(row(dashboard, 'g_card').current, 520_000)
  })

  it('moves the debt once for a payment linked from the account that paid', () => {
    const dashboard = makeDashboard([cardPurchase, chequePaid], { tx_cheque_paid: 'g_card' })
    assert.equal(row(dashboard, 'g_card').current, 520_000 - 150_000)
    assert.equal(dashboard.totals.spent.current, 20_000)
  })

  it('moves the debt once for the payment as the card sees it, never also by the account rule', () => {
    // Unlinked, the account rule reads money in filed as debt as more borrowed.
    assert.equal(row(makeDashboard([cardPaid]), 'g_card').current, 650_000)
    const dashboard = makeDashboard([cardPaid], { tx_card_paid: 'g_card' })
    assert.equal(row(dashboard, 'g_card').current, 350_000)
  })

  it('never lets a link take a purchase away from the goal that follows its card', () => {
    const dashboard = makeDashboard([cardPurchase], { tx_card_buy: 'g_laptop' })
    assert.equal(row(dashboard, 'g_card').current, 520_000)
    assert.equal(row(dashboard, 'g_laptop').current, 100_000)
    assert.deepEqual(dashboard.goalLinks, {})
    assert.equal(linkStatus(dashboard.allTransactions[0]!, laptop, goals).ok, false)
    assert.equal(statusLine(linkStatus(dashboard.allTransactions[0]!, laptop, goals)), 'Already counted in Credit card')
    // Not even towards the card itself: a purchase isn't a payment.
    assert.equal(linkStatus(dashboard.allTransactions[0]!, card, goals).ok, false)
  })

  it('takes money in on the card as a payment towards that debt only', () => {
    const dashboard = makeDashboard([cardPaid])
    const transaction = dashboard.allTransactions[0]!
    assert.equal(linkStatus(transaction, card, goals).ok, true)
    assert.equal(linkStatus(transaction, laptop, goals).ok, false)
    assert.deepEqual(
      goalsToCount(transaction, goals).map((goal) => goal.id),
      ['g_card'],
    )
  })

  it('refuses the other side of a payment that already counts, so it isn’t counted twice', () => {
    const dashboard = makeDashboard([cardPurchase, chequePaid, cardPaid], { tx_cheque_paid: 'g_card' })
    const cardSide = dashboard.allTransactions.find((transaction) => transaction.id === 'tx_card_paid')!
    const status = linkStatus(cardSide, card, goals, dashboard.allTransactions)
    assert.equal(status.ok, false)
    assert.deepEqual(!status.ok && [status.reason, status.goal?.id, status.reason === 'mirror' && status.twin.id], ['mirror', 'g_card', 'tx_cheque_paid'])
    assert.equal(statusLine(status), 'Already counted as Credit card payment')
    assert.deepEqual(goalsToCount(cardSide, goals, dashboard.allTransactions), [])
    // Without the list it can't tell; the add flow and the sheet always pass it.
    assert.equal(linkStatus(cardSide, card, goals).ok, true)
    const other = { ...cardSide, id: 'tx_other', amount: 90_000 }
    assert.equal(linkStatus(other, card, goals, dashboard.allTransactions).ok, true)
  })

  it('never counts a purchase on the debt’s own card as a payment off it, even from before the goal began', () => {
    const before = makeTransaction('tx_card_old', '2026-09-20', -72_082, 'shopping', { merchant: 'Superbalist', accountId: 'acc_card' })
    const dashboard = makeDashboard([before])
    const status = linkStatus(dashboard.allTransactions[0]!, card, goals, dashboard.allTransactions)
    assert.equal(status.ok, false)
    assert.equal(statusLine(status), 'Spending on this card, which adds to Credit card')
    assert.deepEqual(goalsToCount(dashboard.allTransactions[0]!, goals).map((goal) => goal.id).includes('g_card'), false)
  })

  it('counts a payment once even when two devices linked both of its sides', () => {
    // Older copies on two devices could each link one side; only the earlier side counts.
    const both = makeDashboard([cardPurchase, chequePaid, cardPaid], { tx_cheque_paid: 'g_card', tx_card_paid: 'g_card' })
    const one = makeDashboard([cardPurchase, chequePaid, cardPaid], { tx_cheque_paid: 'g_card' })
    assert.deepEqual(both.goalLinks, { tx_cheque_paid: 'g_card' })
    assert.equal(row(both, 'g_card').current, row(one, 'g_card').current, 'exactly as if only the first side were linked')
  })

  it('pays off a debt with no card by its whole size', () => {
    const dashboard = makeDashboard([makeTransaction('tx_car', '2026-11-15', -350_000, 'bills', { merchant: 'Car finance' })], { tx_car: 'g_car' })
    assert.equal(row(dashboard, 'g_car').current, 8_000_000 - 350_000)
    const paid = dashboard.series.lines['paid-debt']
    assert.ok(paid)
    assert.equal(paid.values.filter((value) => value !== null).at(-1), 350_000)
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
    const dashboard = makeDashboard([ownSave, transfer], { man_own: 'g_laptop', tx_transfer: 'g_holiday' })
    assert.equal(row(dashboard, 'g_holiday').current, 50_000 + 100_000)
    assert.equal(row(dashboard, 'g_laptop').current, 100_000)
    const own = dashboard.allTransactions.find((transaction) => transaction.id === 'man_own')!
    const linked = dashboard.allTransactions.find((transaction) => transaction.id === 'tx_transfer')!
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
    const dashboard = makeDashboard([transfer], { tx_transfer: 'g_gone' })
    assert.deepEqual(dashboard.goalLinks, {})
    assert.equal(dashboard.totals.spent.current, 100_000)
    assert.equal(dashboard.allTransactions[0]!.goalLinked, undefined)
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
  const sameMove = makeTransaction('tx_card_in', '2026-11-11', 150_000, 'income', { merchant: 'Payment received', accountId: 'acc_card' })
  const old = makeTransaction('tx_old', '2026-09-01', -100_000, 'other', { merchant: 'Transfer to savings' })
  const laptopNamed = makeTransaction('tx_named', '2026-11-04', -80_000, 'other', { merchant: 'EFT', description: 'Laptop money' })
  const all = [transfer, groceries, cardPurchase, chequePaid, sameMove, old, laptopNamed, ownSave]

  it('offers recent money out that reads like a saving, newest first', () => {
    const dashboard = makeDashboard(all)
    assert.deepEqual(
      linkCandidates(dashboard.allTransactions, laptop, goals, TODAY).map((transaction) => transaction.id),
      ['tx_named', 'tx_transfer'],
    )
  })

  it('offers payments for a debt, and only the money out of a move seen from both sides', () => {
    const dashboard = makeDashboard(all)
    assert.deepEqual(
      linkCandidates(dashboard.allTransactions, card, goals, TODAY).map((transaction) => transaction.id),
      ['tx_cheque_paid'],
    )
    const linked = makeDashboard(all, { tx_cheque_paid: 'g_card' })
    assert.deepEqual(linkCandidates(linked.allTransactions, card, goals, TODAY), [])
  })

  it('searches every transaction by words or amount, keeping ones that can’t be picked', () => {
    const dashboard = makeDashboard(all, { tx_transfer: 'g_laptop' })
    assert.deepEqual(
      searchTransactions(dashboard.allTransactions, 'transfer sav').map((transaction) => transaction.id),
      ['tx_transfer', 'tx_old'],
    )
    assert.deepEqual(
      searchTransactions(dashboard.allTransactions, 'R 1 000').map((transaction) => transaction.id),
      ['tx_transfer', 'tx_old'],
    )
    assert.deepEqual(
      searchTransactions(dashboard.allTransactions, '450').map((transaction) => transaction.id),
      ['tx_shop'],
    )
    assert.deepEqual(searchTransactions(dashboard.allTransactions, '  '), [])
  })

  it('never offers a purchase, even one whose bank line says “card”', () => {
    const swipe = makeTransaction('tx_swipe', '2026-11-12', -73_180, 'groceries', { merchant: 'Woolworths Food', description: 'Card purchase' })
    const finance = makeTransaction('tx_finance', '2026-11-15', -350_000, 'bills', { merchant: 'WesBank car finance', description: 'Debit order' })
    const dashboard = makeDashboard([swipe, finance, chequePaid, transfer])
    assert.deepEqual(
      linkCandidates(dashboard.allTransactions, carLoan, goals, TODAY).map((transaction) => transaction.id),
      ['tx_finance', 'tx_cheque_paid'],
    )
    assert.deepEqual(
      linkCandidates(dashboard.allTransactions, laptop, goals, TODAY).map((transaction) => transaction.id),
      ['tx_transfer'],
    )
  })

  it('offers four at most', () => {
    const many = Array.from({ length: 6 }, (_, i) => makeTransaction(`tx_t${i}`, `2026-11-1${i}`, -10_000, 'other', { merchant: 'Transfer to savings' }))
    assert.deepEqual(
      linkCandidates(makeDashboard(many).allTransactions, laptop, goals, TODAY).map((transaction) => transaction.id),
      ['tx_t5', 'tx_t4', 'tx_t3', 'tx_t2'],
    )
  })

  it('words the toast', () => {
    assert.equal(plain(summarizeLink(transfer, 'New laptop')), 'Counted R 1 000,00 from Transfer to savings towards New laptop')
  })

  it('leaves out salary still to come and anything older than two months', () => {
    const dashboard = makeDashboard([salary, old])
    assert.deepEqual(linkCandidates(dashboard.allTransactions, laptop, goals, TODAY), [])
  })
})
