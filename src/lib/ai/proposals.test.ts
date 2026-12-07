import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDashboard } from '~/lib/spending/insights'
import type { Account, Transaction } from '~/lib/spending/schema'
import { proposalFor, settingChanges } from './proposals'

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

/** Money is written with narrow no-break spaces. */
const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, ' ') ?? null

describe('the approval card', () => {
  const settings = { theme: 'light', defaultPeriod: 'this-month', overviewRead: null, sortStatementsWithAi: false, addShortcut: true } as const

  it('shows exactly what will change', () => {
    const p = proposalFor('save_budget', { category: 'dining', limit: 2000 }, d, settings)
    assert.equal(p.title, 'Change this budget?')
    assert.deepEqual(p.lines.map(plain), ['Eating out · R 2 000 a month'])
    assert.equal(plain(p.note), 'Now R 1 500 a month.')
    assert.equal(p.problem, null)
  })

  it('says why when it can’t be done', () => {
    const p = proposalFor('delete_goal', { goalId: 'nope' }, d, settings)
    assert.match(p.problem ?? '', /no goal with that id/)
  })

  it('marks removals and says the bank keeps its own', () => {
    const p = proposalFor('remove_transactions', { transactionIds: ['mine', 'w1'] }, d, settings)
    assert.equal(p.removes, true)
    assert.equal(p.title, 'Remove 2 transactions?')
    assert.equal(p.note, '1 of them came from your bank, which keeps it. ORORA will leave it out.')
  })

  it('lists only settings that change', () => {
    assert.deepEqual(settingChanges({ theme: 'dark', addShortcut: true }, settings), [{ label: 'Theme', next: 'dark', now: 'light' }])
    assert.match(proposalFor('change_settings', { theme: 'light' }, d, settings).problem ?? '', /already set/)
  })
})
