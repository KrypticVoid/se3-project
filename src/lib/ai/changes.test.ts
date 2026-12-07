import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDashboard } from '~/lib/spending/insights'
import type { Account, Transaction } from '~/lib/spending/schema'
import { budgetToSave, goalToSave, ToolProblem, transactionsToRecategorize, transactionsToRemove, transactionToAdd, transactionToCount } from './changes'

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

const accounts: Account[] = [
  { id: 'acc_cheque', name: 'Everyday', kind: 'cheque', mask: '1234', balance: 500_000, institution: 'ORORA', origin: 'orora' },
  { id: 'acc_card', name: 'Credit card', kind: 'credit', mask: '9876', balance: -800_000, institution: 'ORORA', origin: 'orora' },
]

const d = buildDashboard({
  period: 'this-month',
  asOf: '2026-12-03',
  historyFrom: '2025-01-01',
  transactions: [
    tx('salary', '2026-11-25', 2_500_000, 'income', { merchant: 'Employer' }),
    tx('w1', '2026-12-01', -45_000, 'groceries', { merchant: 'Woolworths Food' }),
    tx('n1', '2026-12-02', -12_000, 'dining', { merchant: 'Nando’s' }),
    tx('mine', '2026-12-02', -5_000, 'other', { merchant: 'Market', source: 'manual' }),
  ],
  budgets: [{ id: 'b_dining', name: '', category: 'dining', limit: 150_000, period: { kind: 'monthly' } }],
  goals: [
    { id: 'g_trip', name: 'Cape Town trip', kind: 'save', target: 1_000_000, startAmount: 0, createdAt: '2026-11-01' },
    { id: 'g_loan', name: 'Car loan', kind: 'debt', target: 9_000_000, startAmount: 0, createdAt: '2026-11-01' },
  ],
  overrides: {},
  accounts,
})

const problem = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(fn, (error: unknown) => error instanceof ToolProblem && pattern.test(error.message))

describe('changes Ask ORORA proposes', () => {
  it('updates a category’s monthly budget instead of adding a second one', () => {
    const { budget, before } = budgetToSave({ category: 'dining', limit: 2000 }, d)
    assert.equal(before?.id, 'b_dining')
    assert.equal(budget.id, 'b_dining')
    assert.equal(budget.limit, 200_000)

    const fresh = budgetToSave({ category: 'groceries', limit: 3000 }, d)
    assert.equal(fresh.before, null)
    assert.deepEqual(fresh.budget.period, { kind: 'monthly' })
  })

  it('checks a dated budget’s dates and asks for a limit', () => {
    const trip = budgetToSave({ name: 'Holiday', category: 'travel', limit: 6000, from: '2026-12-15', to: '2027-01-05' }, d)
    assert.deepEqual(trip.budget.period, { kind: 'dates', from: '2026-12-15', to: '2027-01-05' })
    problem(() => budgetToSave({ category: 'travel', limit: 6000, from: '2027-01-05', to: '2026-12-15' }, d), /on or after/)
    problem(() => budgetToSave({ category: 'travel', limit: 6000, to: '2030-01-01' }, d), /at the latest/)
    problem(() => budgetToSave({ category: 'travel' }, d), /limit/)
    problem(() => budgetToSave({ budgetId: 'nope', limit: 10 }, d), /no budget with that id/)
  })

  it('takes what a tracked debt owes now, keeping the payments already counted against it', () => {
    const paid = buildDashboard({
      period: 'this-month',
      asOf: '2026-12-03',
      historyFrom: '2025-01-01',
      transactions: [tx('pay', '2026-11-20', -500_000, 'debt', { goalId: 'g_loan', source: 'manual' })],
      budgets: [],
      goals: [{ id: 'g_loan', name: 'Car loan', kind: 'debt', target: 9_000_000, startAmount: 0, createdAt: '2026-11-01' }],
      overrides: {},
      accounts,
    })
    assert.equal(paid.goals[0]!.remaining, 8_500_000)
    const now = goalToSave({ goalId: 'g_loan', target: 68_000 }, paid)
    assert.equal(now.amount, 6_800_000, 'the card says what they said')
    assert.equal(now.goal.target, 7_300_000, 'so the dashboard shows it too, after the R 5 000 already paid')
    assert.equal(goalToSave({ goalId: 'g_loan', interestRate: 11.5 }, paid).amount, 8_500_000)
  })

  it('starts and changes goals, keeping debt details on debts only', () => {
    const card = goalToSave({ kind: 'debt', name: 'Card', target: 8000, interestRate: 20.75, monthlyRepayment: 900, cardAccountId: 'acc_card' }, d)
    assert.equal(card.goal.interestRate, 20.75)
    assert.equal(card.goal.repayment, 90_000)
    assert.equal(card.goal.accountId, 'acc_card')

    const saving = goalToSave({ kind: 'save', name: 'Bike', target: 5000, interestRate: 10 }, d)
    assert.equal(saving.goal.interestRate, undefined)

    const loan = goalToSave({ goalId: 'g_loan', interestRate: 11.5 }, d)
    assert.equal(loan.before?.id, 'g_loan')
    assert.equal(loan.goal.target, 9_000_000)
    assert.equal(loan.goal.createdAt, '2026-11-01')

    problem(() => goalToSave({ kind: 'save', name: 'cape town trip', target: 10 }, d), /already a goal/)
    problem(() => goalToSave({ goalId: 'g_trip', kind: 'debt' }, d), /can’t switch/)
    problem(() => goalToSave({ goalId: 'g_trip', dueDate: '2026-12-03' }, d), /after today/)
    problem(() => goalToSave({ kind: 'debt', name: 'Other', target: 10, cardAccountId: 'acc_cheque' }, d), /credit card/)
    problem(() => goalToSave({ kind: 'debt', name: 'Too much', target: 10, interestRate: 99 }, d), /60%/)
  })

  it('adds transactions the way the Add form does', () => {
    const spent = transactionToAdd({ type: 'spent', amount: 85.5, merchant: 'Woolworths Food' }, d)
    assert.equal(spent.amount, -8_550)
    assert.equal(spent.category, 'groceries', 'guessed from how this merchant is filed')
    assert.equal(spent.date, '2026-12-03')
    assert.equal(spent.accountId, 'acc_cheque')
    assert.equal(spent.source, 'manual')

    const paid = transactionToAdd({ type: 'paid_debt', amount: 1500, goalId: 'g_loan', date: '2026-12-01' }, d)
    assert.equal(paid.category, 'debt')
    assert.equal(paid.goalId, 'g_loan')
    assert.equal(paid.amount, -150_000)

    problem(() => transactionToAdd({ type: 'saved', amount: 10, goalId: 'g_loan' }, d), /savings goal/)
    problem(() => transactionToAdd({ type: 'spent', amount: 10, date: '2026-12-04' }, d), /future/)
    problem(() => transactionToAdd({ type: 'spent', amount: 10, accountId: 'acc_nope' }, d), /account/)
  })

  it('moves only purchases between categories', () => {
    const r = transactionsToRecategorize({ transactionIds: ['w1', 'n1', 'salary'], category: 'shopping' }, d)
    assert.deepEqual(r.rows.map((t) => t.id).sort(), ['n1', 'w1'])
    assert.equal(r.skipped, 1)
    assert.equal(transactionsToRecategorize({ transactionIds: ['w1'], category: 'bank' }, d).category, null)
    problem(() => transactionsToRecategorize({ transactionIds: ['salary'], category: 'shopping' }, d), /money out/)
  })

  it('deletes their own transactions and leaves the bank’s out', () => {
    const r = transactionsToRemove(['mine', 'w1', 'gone'], d)
    assert.deepEqual(r.own.map((t) => t.id), ['mine'])
    assert.deepEqual(r.bank.map((t) => t.id), ['w1'])
    problem(() => transactionsToRemove(['gone'], d), /None of those/)
  })

  it('counts a transaction towards a goal only when the app would', () => {
    assert.equal(transactionToCount({ transactionId: 'mine', goalId: 'g_trip' }, d).goal?.id, 'g_trip')
    problem(() => transactionToCount({ transactionId: 'w1', goalId: null }, d), /nothing to stop/)
  })
})
