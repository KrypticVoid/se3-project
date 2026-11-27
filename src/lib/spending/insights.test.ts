import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDashboard, type DashboardInput } from './insights'
import type { Budget, Goal, Transaction } from './schema'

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

const budgets: Budget[] = [
  { id: 'b_groceries', name: '', category: 'groceries', limit: 50_000, period: { kind: 'monthly' } },
  { id: 'b_dates', name: 'Date nights', category: null, limit: 20_000, period: { kind: 'monthly' } },
]
const goals: Goal[] = [
  { id: 'g_holiday', name: 'Holiday', kind: 'save', target: 100_000, startAmount: 10_000, createdAt: '2026-11-01' },
  { id: 'g_card', name: 'Card', kind: 'debt', target: 200_000, startAmount: 0, accountId: 'acc_card', createdAt: '2026-11-01' },
]

function input(transactions: Transaction[]): DashboardInput {
  return {
    period: 'this-month',
    asOf: '2026-11-20',
    historyFrom: '2025-01-01',
    transactions,
    budgets,
    goals,
    overrides: {},
    accounts: [],
  }
}

describe('buildDashboard', () => {
  const d = buildDashboard(
    input([
      tx('salary', '2026-11-01', 500_000, 'income'),
      tx('shop', '2026-11-05', -10_000, 'groceries'),
      tx('save', '2026-11-10', -20_000, 'savings', { goalId: 'g_holiday', source: 'manual' }),
      tx('pay-card', '2026-11-11', -30_000, 'debt', { goalId: 'g_card', source: 'manual' }),
      tx('dinner', '2026-11-12', -5_000, 'dining', { budgetId: 'b_dates' }),
      tx('card-new', '2026-11-15', -7_000, 'shopping', { accountId: 'acc_card' }),
      // Already in the "owed right now" figure when the goal was set up that day.
      tx('card-old', '2026-11-01', -9_999, 'shopping', { accountId: 'acc_card' }),
      // In the future relative to asOf: ignored.
      tx('later', '2026-11-25', -1_000, 'groceries'),
    ]),
  )

  it('leaves savings and debt moves out of spending and income', () => {
    assert.equal(d.totals.spent.current, 10_000 + 5_000 + 7_000 + 9_999)
    assert.equal(d.totals.income.current, 500_000)
  })

  it('counts purchases towards category budgets and assigned budgets', () => {
    const byId = Object.fromEntries(d.budgets.rows.map((r) => [r.id, r]))
    assert.equal(byId.b_groceries?.spent, 10_000)
    assert.equal(byId.b_groceries?.name, 'Groceries')
    assert.equal(byId.b_dates?.spent, 5_000)
  })

  it('moves savings and debt goals', () => {
    const byId = Object.fromEntries(d.goals.map((g) => [g.goal.id, g]))
    assert.equal(byId.g_holiday?.current, 30_000)
    assert.equal(byId.g_holiday?.progress, 0.3)
    // 2000 owed, 300 paid off, 70 new on the linked card (the same-day bank charge is excluded).
    assert.equal(byId.g_card?.current, 200_000 - 30_000 + 7_000)
  })

  it('compares with the same days last month', () => {
    assert.deepEqual(d.window.previous, { from: '2026-10-01', to: '2026-10-20' })
  })
})

describe('spending over time', () => {
  const d = buildDashboard(
    input([
      tx('rent', '2026-11-01', -800_000, 'home'),
      tx('shop', '2026-11-03', -10_000, 'groceries'),
      tx('save', '2026-11-04', -20_000, 'savings', { goalId: 'g_holiday', source: 'manual' }),
      tx('oct-rent', '2026-10-01', -800_000, 'home'),
      tx('oct-shop', '2026-10-20', -5_000, 'groceries'),
      tx('oct-late', '2026-10-31', -7_000, 'groceries'),
    ]),
  )
  const buckets = d.series.buckets

  it('keeps a running total that ends at the headline figure, recurring payments included', () => {
    assert.equal(buckets.length, 30)
    assert.equal(buckets[0]?.total, 800_000)
    assert.equal(buckets[2]?.total, 810_000)
    assert.equal(buckets[19]?.total, d.totals.spent.current)
    // 21 November is after asOf.
    assert.equal(buckets[20]?.total, null)
  })

  it('runs last month alongside, matching the comparison on the same day', () => {
    assert.equal(buckets[19]?.previous, d.totals.spent.previous)
    // The days still to come show where last month went; 31 October has no partner.
    assert.equal(buckets[29]?.previous, 805_000)
  })
})

describe('recurring payments', () => {
  it('finds a monthly subscription and its price rise', () => {
    const months = ['06', '07', '08', '09', '10', '11']
    const netflix = months.map((m, i) => tx(`nf${m}`, `2026-${m}-07`, i < 3 ? -17_900 : -19_900, 'subscriptions', { merchant: 'Netflix' }))
    const d = buildDashboard(input(netflix))
    const payment = d.recurring.payments.find((p) => p.merchant === 'Netflix')
    assert.ok(payment)
    assert.equal(payment.amount, 19_900)
    assert.equal(payment.previousAmount, 17_900)
    assert.equal(payment.nextDate, '2026-12-07')
    assert.ok(d.insights.some((i) => i.id === 'price-Netflix'))
  })
})

describe('date validation', () => {
  it('rejects impossible calendar dates', async () => {
    const { isoDateSchema } = await import('../dates')
    assert.equal(isoDateSchema.safeParse('2026-02-30').success, false)
    assert.equal(isoDateSchema.safeParse('2026-13-01').success, false)
    assert.equal(isoDateSchema.safeParse('2028-02-29').success, true)
  })
})

describe('budget schema', () => {
  it('accepts a category budget without a custom name, but not a nameless free budget', async () => {
    const { budgetSchema } = await import('./schema')
    const base = { id: 'b1', limit: 10_000, period: { kind: 'monthly' as const } }
    assert.equal(budgetSchema.safeParse({ ...base, name: '', category: 'groceries' }).success, true)
    assert.equal(budgetSchema.safeParse({ ...base, name: '', category: null }).success, false)
    assert.equal(
      budgetSchema.safeParse({ ...base, name: 'Trip', category: null, period: { kind: 'dates', from: '2026-12-31', to: '2026-12-01' } }).success,
      false,
    )
  })
})
