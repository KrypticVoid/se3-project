import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDashboard } from '~/lib/spending/insights'
import type { Account, Transaction } from '~/lib/spending/schema'
import { budgetsAndGoals, findTransactions, spendingSummary } from './answers'
import { CHAT_TOOLS } from './tools'

const tx = (id: string, date: string, amount: number, category: Transaction['category'], merchant = id): Transaction => ({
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
  tx('salary', '2026-11-01', 2_500_000, 'income', 'Employer'),
  tx('w1', '2026-11-03', -45_050, 'groceries', 'Woolworths Food'),
  tx('n1', '2026-11-04', -12_000, 'dining', 'Nando’s'),
  tx('n2', '2026-11-12', -8_000, 'dining', 'Nando’s'),
  tx('u1', '2026-10-20', -15_500, 'transport', 'Uber'),
]

const d = buildDashboard({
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
    const s = spendingSummary(d)
    assert.equal(s.period, 'This month')
    assert.equal(s.today, '2026-11-20')
    assert.equal(s.totals.spent.now, 650.5)
    assert.equal(s.totals.income.now, 25_000)
    assert.equal(s.totals.purchases.now, 3)
    assert.deepEqual(
      s.categories.map((c) => [c.category, c.spent]),
      [
        ['Groceries', 450.5],
        ['Eating out', 200],
      ],
    )
    assert.equal(s.topMerchants[0]!.merchant, 'Woolworths Food')
    assert.equal(s.lastTwelveMonths.length > 0, true)
  })

  it('reports budgets and goals with plain statuses', () => {
    const p = budgetsAndGoals(d)
    assert.equal(p.budgets.length, 1)
    assert.equal(p.budgets[0]!.category, 'Eating out')
    assert.equal(p.budgets[0]!.limit, 150)
    assert.equal(p.budgets[0]!.spent, 200)
    assert.equal(p.budgets[0]!.status, 'over the limit')
    assert.equal(p.goals[0]!.name, 'Cape Town trip')
    assert.equal(p.goals[0]!.target, 10_000)
    assert.equal(p.spentThisMonthByCategory['Eating out'], 200)
  })

  it('finds transactions by words, category and dates, newest or largest first', () => {
    const all = transactions.map((t) => ({ ...t, bankCategory: t.category, recategorized: false }))
    const nandos = findTransactions(all, accounts, { text: 'nando' })
    assert.equal(nandos.count, 2)
    assert.equal(nandos.total, -200)
    assert.deepEqual(nandos.listed.map((t) => t.date), ['2026-11-12', '2026-11-04'])
    assert.equal(nandos.listed[0]!.account, 'Everyday')

    const largest = findTransactions(all, accounts, { sort: 'largest', limit: 1 })
    assert.equal(largest.count, 4, 'money out only by default')
    assert.equal(largest.listed[0]!.merchant, 'Woolworths Food')

    assert.equal(findTransactions(all, accounts, { direction: 'in' }).listed[0]!.merchant, 'Employer')
    assert.equal(findTransactions(all, accounts, { category: 'transport', from: '2026-11-01' }).count, 0)
    assert.equal(findTransactions([...all, ...all], accounts, { text: 'uber' }).count, 1, 'duplicates count once')
  })

  it('has unique tool names, and only the changing tools need approval', () => {
    const names = CHAT_TOOLS.map((t) => t.name)
    assert.equal(new Set(names).size, names.length)
    assert.deepEqual(
      CHAT_TOOLS.filter((t) => t.needsApproval).map((t) => t.name),
      ['create_budget', 'create_savings_goal'],
    )
  })
})
