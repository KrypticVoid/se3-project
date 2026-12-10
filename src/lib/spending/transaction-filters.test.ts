import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DashboardTransaction } from './insights'
import { filterTransactions, matchesSearch, sortTransactions, sourceOf, typedAmountOf } from './transaction-filters'

const makeTransaction = (id: string, date: string, amount: number, category: DashboardTransaction['category'], extra: Partial<DashboardTransaction> = {}): DashboardTransaction => ({
  id,
  date,
  merchant: id,
  description: '',
  category,
  amount,
  accountId: 'acc_cheque',
  bankCategory: category,
  recategorized: false,
  ...extra,
})

const coffee = makeTransaction('tx_coffee', '2026-11-03', -4_500, 'dining', { merchant: 'Bean There', description: 'Flat white' })
const rent = makeTransaction('tx_rent', '2026-11-01', -1_234_56, 'home', { merchant: 'Landlord', source: 'manual', description: 'November rent' })
const salary = makeTransaction('tx_salary', '2026-11-25', 2_500_000, 'income', { merchant: 'Acme Payroll' })
const saving = makeTransaction('tx_saving', '2026-11-02', -100_000, 'savings', { merchant: 'Transfer', accountId: 'acc_card', source: 'statement' })
const all = [coffee, rent, salary, saving]

const ids = (list: readonly DashboardTransaction[]) => list.map((transaction) => transaction.id)
const search = (query: string) => ids(filterTransactions(all, { query }))

describe('typedAmountOf', () => {
  it('reads the amount however it was grouped', () => {
    assert.equal(typedAmountOf('1 234,56'), '1234.56')
    assert.equal(typedAmountOf('1,234.56'), '1234.56')
    assert.equal(typedAmountOf('1.234,56'), '1234.56')
    assert.equal(typedAmountOf('r 45'), '45')
    assert.equal(typedAmountOf('1 234'), '1234')
  })
})

describe('searching transactions', () => {
  it('finds the merchant, whatever the case', () => {
    assert.deepEqual(search('bean'), ['tx_coffee'])
    assert.deepEqual(search('  LANDLORD '), ['tx_rent'])
  })

  it('finds the note', () => {
    assert.deepEqual(search('flat white'), ['tx_coffee'])
    assert.deepEqual(search('november'), ['tx_rent'])
  })

  it('finds the category by its name', () => {
    assert.deepEqual(search('eating out'), ['tx_coffee'])
    assert.deepEqual(search('home'), ['tx_rent'])
  })

  it('finds the amount from its start, either way the money went', () => {
    assert.deepEqual(search('1 234,5'), ['tx_rent'])
    assert.deepEqual(search('R 45'), ['tx_coffee'])
    assert.deepEqual(search('25000'), ['tx_salary'])
    assert.equal(matchesSearch(coffee, '4-5'), false)
  })

  it('lets everything through when nothing is typed', () => {
    assert.deepEqual(search('   '), ids(all))
  })
})

describe('filtering transactions', () => {
  it('keeps one category', () => {
    assert.deepEqual(ids(filterTransactions(all, { query: '', category: 'home' })), ['tx_rent'])
  })

  it('splits money out, money in and moves', () => {
    assert.deepEqual(ids(filterTransactions(all, { query: '', flow: 'out' })), ['tx_coffee', 'tx_rent'])
    assert.deepEqual(ids(filterTransactions(all, { query: '', flow: 'in' })), ['tx_salary'])
    assert.deepEqual(ids(filterTransactions(all, { query: '', flow: 'moves' })), ['tx_saving'])
  })

  it('keeps one account and one source, a bank one when none is said', () => {
    assert.deepEqual(ids(filterTransactions(all, { query: '', account: 'acc_card' })), ['tx_saving'])
    assert.deepEqual(ids(filterTransactions(all, { query: '', source: 'bank' })), ['tx_coffee', 'tx_salary'])
    assert.equal(sourceOf(rent), 'manual')
  })

  it('needs every filter to agree', () => {
    assert.deepEqual(ids(filterTransactions(all, { query: 'landlord', flow: 'in' })), [])
  })
})

describe('sorting transactions', () => {
  it('sorts by date, newest first by default, ties held still by id', () => {
    const twin = makeTransaction('tx_a', '2026-11-03', -100, 'other')
    assert.deepEqual(ids(sortTransactions([...all, twin], 'date', 'desc')), ['tx_salary', 'tx_coffee', 'tx_a', 'tx_saving', 'tx_rent'])
    assert.deepEqual(ids(sortTransactions([...all, twin], 'date', 'asc')), ['tx_rent', 'tx_saving', 'tx_a', 'tx_coffee', 'tx_salary'])
  })

  it('sorts by size, whichever way the money went', () => {
    assert.deepEqual(ids(sortTransactions(all, 'amount', 'desc')), ['tx_salary', 'tx_rent', 'tx_saving', 'tx_coffee'])
    assert.deepEqual(ids(sortTransactions(all, 'amount', 'asc')), ['tx_coffee', 'tx_saving', 'tx_rent', 'tx_salary'])
  })

  it('sorts by merchant', () => {
    assert.deepEqual(ids(sortTransactions(all, 'merchant', 'asc')), ['tx_salary', 'tx_coffee', 'tx_rent', 'tx_saving'])
    assert.deepEqual(ids(sortTransactions(all, 'merchant', 'desc')), ['tx_saving', 'tx_rent', 'tx_coffee', 'tx_salary'])
  })

  it('leaves the list it was given as it was', () => {
    const list = [coffee, rent]
    sortTransactions(list, 'merchant', 'asc')
    assert.deepEqual(ids(list), ['tx_coffee', 'tx_rent'])
  })
})
