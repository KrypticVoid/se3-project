import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDashboard } from '~/lib/spending/insights'
import { goalWords } from '~/lib/spending/plan-words'
import type { Account, Transaction } from '~/lib/spending/schema'
import { accountsAndSettings, budgetsAndGoals, planDebtPayoff, findTransactions, safeToSpend, spendingSummary } from './answers'
import { CHAT_TOOLS } from './tools'

const makeTransaction = (id: string, date: string, amount: number, category: Transaction['category'], merchant = id): Transaction => ({
  id,
  date,
  merchant,
  description: '',
  category,
  amount,
  accountId: 'acc_cheque',
})

const accounts: Account[] = [
  { id: 'acc_cheque', name: 'Everyday', kind: 'cheque', mask: '1234', balance: 0, institution: 'ORORA', origin: 'orora' },
]

const transactions = [
  makeTransaction('salary', '2026-11-01', 2_500_000, 'income', 'Employer'),
  makeTransaction('w1', '2026-11-03', -45_050, 'groceries', 'Woolworths Food'),
  makeTransaction('n1', '2026-11-04', -12_000, 'dining', 'Nando’s'),
  makeTransaction('n2', '2026-11-12', -8_000, 'dining', 'Nando’s'),
  makeTransaction('u1', '2026-10-20', -15_500, 'transport', 'Uber'),
]

const dashboard = buildDashboard({
  period: 'this-month',
  asOf: '2026-11-20',
  historyFrom: '2025-01-01',
  transactions,
  budgets: [{ id: 'b_dining', name: '', category: 'dining', limit: 15_000, period: { kind: 'monthly' } }],
  goals: [{ id: 'g_trip', name: 'Cape Town trip', kind: 'save', target: 1_000_000, startAmount: 200_000, createdAt: '2026-11-01' }],
  overrides: {},
  accounts,
})

describe("Ask ORORA's tool answers", () => {
  it('summarises a period in rand, with the labels on screen', () => {
    const summary = spendingSummary(dashboard)
    assert.equal(summary.period, 'This month')
    assert.equal(summary.today, '2026-11-20')
    assert.equal(summary.totals.spent.now, 650.5)
    assert.equal(summary.totals.income.now, 25_000)
    assert.equal(summary.totals.purchases.now, 3)
    assert.deepEqual(
      summary.categories.map((row) => [row.category, row.spent]),
      [
        ['Groceries', 450.5],
        ['Eating out', 200],
      ],
    )
    assert.equal(summary.topMerchants[0]!.merchant, 'Woolworths Food')
    assert.equal(summary.lastTwelveMonths.length > 0, true)
  })

  it('reports budgets and goals with plain statuses', () => {
    const plans = budgetsAndGoals(dashboard)
    assert.equal(plans.budgets.length, 1)
    assert.equal(plans.budgets[0]!.category, 'Eating out')
    assert.equal(plans.budgets[0]!.limit, 150)
    assert.equal(plans.budgets[0]!.spent, 200)
    assert.equal(plans.budgets[0]!.status, 'over the limit')
    assert.equal(plans.goals[0]!.name, 'Cape Town trip')
    assert.equal(plans.goals[0]!.target, 10_000)
    assert.equal(plans.spentThisMonthByCategory['Eating out'], 200)
  })

  it('says what the Budgets & goals page says: a day’s share, regular payments, last month, and when a goal gets there', () => {
    const deposit = (month: string): Transaction => ({ ...makeTransaction(`dep-${month}`, `2026-${month}-01`, -250_000, 'savings', 'Holiday'), goalId: 'g_hol', source: 'manual' })
    const plans = buildDashboard({
      period: 'this-month',
      asOf: '2026-11-20',
      historyFrom: '2025-01-01',
      transactions: [
        ...['08', '09', '10', '11'].map((month) => makeTransaction(`rent-${month}`, `2026-${month}-01`, -800_000, 'home', 'Landlord')),
        makeTransaction('w0', '2026-10-15', -30_000, 'groceries', 'Woolworths Food'),
        makeTransaction('w1', '2026-11-03', -45_050, 'groceries', 'Woolworths Food'),
        ...['09', '10', '11'].map(deposit),
      ],
      budgets: [
        { id: 'b_food', name: '', category: 'groceries', limit: 100_000, period: { kind: 'monthly' } },
        { id: 'b_home', name: '', category: 'home', limit: 800_000, period: { kind: 'monthly' } },
        { id: 'b_trip', name: 'Trip', category: 'travel', limit: 500_000, period: { kind: 'dates', from: '2026-11-10', to: '2026-12-09' } },
      ],
      goals: [
        { id: 'g_hol', name: 'Holiday', kind: 'save', target: 3_000_000, startAmount: 800_000, createdAt: '2026-08-01' },
        { id: 'g_card', name: 'Card', kind: 'debt', target: 1_000_000, startAmount: 0, createdAt: '2026-08-01' },
      ],
      overrides: {},
      accounts,
    })
    const answer = budgetsAndGoals(plans)
    const [food, home, trip] = answer.budgets
    // R 549.50 left over 20–30 Nov, today included: 11 days.
    assert.equal(food!.perDayFromToday, 49.95)
    assert.equal(food!.regularPaymentsInSpent, 0)
    assert.equal(food!.spentLastMonth, 300)
    assert.equal(home!.regularPaymentsInSpent, 8_000, 'the rent is a regular payment')
    assert.equal(home!.perDayFromToday, null, 'nothing left to spread')
    assert.equal(trip!.spentLastMonth, null, 'a dated budget has no last month')

    const [holiday, card] = answer.goals
    const pace = plans.goals[0]!.pace!
    assert.equal(holiday!.pacePerMonthLately, Math.round(pace) / 100)
    assert.equal(holiday!.readyAround, 'May 2027')
    assert.match(goalWords(plans.goals[0]!, plans.asOf).line, /ready around May 2027/, 'the same month the page shows')
    assert.equal(card!.pacePerMonthLately, 0)
    assert.equal(card!.paidOffAround, null, 'not moving: no date')
    assert.equal('readyAround' in card!, false)
  })

  it('finds transactions by words, category and dates, newest or largest first', () => {
    const all = transactions.map((transaction) => ({ ...transaction, bankCategory: transaction.category, recategorized: false }))
    const nandos = findTransactions(all, accounts, { text: 'nando' })
    assert.equal(nandos.count, 2)
    assert.equal(nandos.total, -200)
    assert.deepEqual(nandos.listed.map((transaction) => transaction.date), ['2026-11-12', '2026-11-04'])
    assert.equal(nandos.listed[0]!.account, 'Everyday')

    const largest = findTransactions(all, accounts, { sort: 'largest', limit: 1 })
    assert.equal(largest.count, 4, 'money out only by default')
    assert.equal(largest.listed[0]!.merchant, 'Woolworths Food')

    assert.equal(findTransactions(all, accounts, { direction: 'in' }).listed[0]!.merchant, 'Employer')
    assert.equal(findTransactions(all, accounts, { category: 'transport', from: '2026-11-01' }).count, 0)
    assert.equal(findTransactions([...all, ...all], accounts, { text: 'uber' }).count, 1, 'duplicates count once')
  })

  it('has unique tool names, and only the changing tools need approval', () => {
    const names = CHAT_TOOLS.map((tool) => tool.name)
    assert.equal(new Set(names).size, names.length)
    assert.deepEqual(
      CHAT_TOOLS.filter((tool) => 'needsApproval' in tool && tool.needsApproval).map((tool) => tool.name),
      [
        'save_budget',
        'delete_budget',
        'save_goal',
        'delete_goal',
        'add_transaction',
        'recategorize_transactions',
        'remove_transactions',
        'count_towards_goal',
        'remove_statement',
        'change_settings',
      ],
    )
  })

  it('gives ids, so the model can point at what to change', () => {
    assert.equal(budgetsAndGoals(dashboard).budgets[0]!.id, 'b_dining')
    assert.equal(budgetsAndGoals(dashboard).goals[0]!.id, 'g_trip')
    const all = transactions.map((transaction) => ({ ...transaction, bankCategory: transaction.category, recategorized: false }))
    const found = findTransactions(all, accounts, { text: 'nando' }, dashboard.goals)
    assert.equal(found.listed[0]!.id, 'n2')
    assert.equal(found.listed[0]!.from, 'bank')
  })

  it('lists accounts, statements and settings', () => {
    const summary = accountsAndSettings(dashboard, { theme: 'dark', defaultPeriod: '3m', overviewRead: null, sortStatementsWithAi: false, addShortcut: true })
    assert.deepEqual(summary.accounts[0], { id: 'acc_cheque', name: 'Everyday', kind: 'cheque', lastFour: '1234', bank: 'ORORA Bank', from: 'a connected bank', balance: 0 })
    assert.equal(summary.settings.defaultPeriod, 'Last 3 months')
  })

  it('works out debt interest exactly, and lists debts by rate when asked about all of them', () => {
    const debts = buildDashboard({
      period: 'this-month',
      asOf: '2026-12-03',
      historyFrom: '2025-01-01',
      transactions: [],
      budgets: [],
      goals: [
        { id: 'g_card', name: 'Card', kind: 'debt', target: 1_000_000, startAmount: 0, interestRate: 24, repayment: 100_000, createdAt: '2026-12-01' },
        { id: 'g_car', name: 'Car', kind: 'debt', target: 9_000_000, startAmount: 0, interestRate: 11.5, createdAt: '2026-12-01' },
        { id: 'g_unrated', name: 'Store card', kind: 'debt', target: 1_000_000, startAmount: 0, repayment: 100_000, createdAt: '2026-12-01' },
      ],
      overrides: {},
      accounts,
    })
    const all = planDebtPayoff(debts, {}) as { debts: { name: string }[] }
    assert.deepEqual(all.debts.map((debt) => debt.name), ['Card', 'Car', 'Store card'])
    const card = planDebtPayoff(debts, { goalId: 'g_card', extraPerMonth: 500 }) as Record<string, any>
    assert.equal(card.interestThisMonth, 200)
    assert.deepEqual(card.atThatPayment, { months: 12, clearsAround: 'Dec 2027', interest: 1270.32 })
    assert.equal(card.payingMore.monthsSooner, 4)
    assert.equal(card.payingMore.interestSaved, 428.17)
    const noRate = planDebtPayoff(debts, { owed: 5000 }) as { problem?: string }
    assert.match(noRate.problem ?? '', /No interest rate/)
    // A debt saved without its rate still has its planned payment.
    const unrated = planDebtPayoff(debts, { goalId: 'g_unrated', interestRate: 24, extraPerMonth: 500 }) as Record<string, any>
    assert.equal(unrated.monthlyPayment, 1000)
    assert.deepEqual(unrated.atThatPayment, card.atThatPayment)
    assert.equal(unrated.payingMore.monthsSooner, 4)
    assert.equal((planDebtPayoff(debts, { goalId: 'g_card', clearBy: '2026-12-01' }) as Record<string, unknown>).toClearBy, undefined, 'a date already past')
    assert.equal((budgetsAndGoals(debts).goals[0]!.debt as Record<string, unknown>).interestThisMonth, 200)
  })

  it('checks a purchase against what is safe to spend and its budget', () => {
    const paid = buildDashboard({
      period: 'this-month',
      asOf: '2026-11-20',
      historyFrom: '2025-01-01',
      transactions: [...transactions, makeTransaction('s9', '2026-09-25', 2_500_000, 'income', 'Employer'), makeTransaction('s10', '2026-10-25', 2_500_000, 'income', 'Employer')],
      budgets: [{ id: 'b_dining', name: '', category: 'dining', limit: 50_000, period: { kind: 'monthly' } }],
      goals: [],
      overrides: {},
      accounts: [{ ...accounts[0]!, balance: 500_000 }],
    })
    const answer = safeToSpend(paid, { amount: 1000, category: 'dining' }) as Record<string, any>
    assert.equal(answer.safeToSpend.safe, 5000)
    assert.equal(answer.check.leftAfter, 4000)
    assert.equal(answer.check.fits, true)
    assert.deepEqual(answer.check.budget, { name: 'Eating out', left: 300, leftAfter: -700 })
  })
})
