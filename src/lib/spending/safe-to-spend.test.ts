import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { nextPayday, safeToSpend } from './safe-to-spend'
import type { Account } from './schema'

const salary = (date: string, amount = 4_500_000) => ({ date, amount, category: 'income' as const, merchant: 'Salary: Acme' })

const cheque: Account = { id: 'chq', name: 'Everyday cheque', kind: 'cheque', mask: '1234', balance: 1_200_000, institution: 'ORORA', origin: 'orora' }
const card: Account = { id: 'cc', name: 'Credit card', kind: 'credit', mask: '9876', balance: -300_000, institution: 'ORORA', origin: 'orora' }

describe('nextPayday', () => {
  const history = [salary('2026-09-25'), salary('2026-10-23'), salary('2026-11-25')]

  it('finds the usual day and moves a weekend payday to the Friday before', () => {
    assert.deepEqual(nextPayday(history, '2026-12-03'), { date: '2026-12-25', from: 'Salary: Acme', amount: 4_500_000 })
    // 25 Apr 2027 is a Sunday.
    const april = [salary('2027-02-25'), salary('2027-03-25')]
    assert.equal(nextPayday(april, '2027-04-02')?.date, '2027-04-23')
  })
  it('looks to next month once this month has been paid', () => {
    assert.equal(nextPayday([...history, salary('2026-12-24')], '2026-12-27')?.date, '2027-01-25')
  })
  it('needs money in from the same place in two earlier months', () => {
    assert.equal(nextPayday([salary('2026-11-25')], '2026-12-03'), null)
    const small = [salary('2026-10-25', 5_000), salary('2026-11-25', 5_000)]
    assert.equal(nextPayday(small, '2026-12-03'), null)
  })
})

describe('safeToSpend', () => {
  const history = [salary('2026-09-25'), salary('2026-10-23'), salary('2026-11-25')]
  const recurring = [
    { merchant: 'Vodacom', amount: 59_900, lastDate: '2026-11-05', nextDate: '2026-12-05', accountId: 'chq' },
    { merchant: 'Netflix', amount: 19_900, lastDate: '2026-11-07', nextDate: '2026-12-07', accountId: 'cc' },
    { merchant: 'OUTsurance', amount: 108_900, lastDate: '2026-11-15', nextDate: '2026-12-15', accountId: 'chq' },
    { merchant: 'Rent', amount: 1_200_000, lastDate: '2026-12-01', nextDate: '2027-01-01', accountId: 'chq' },
    { merchant: 'Payday gym', amount: 64_900, lastDate: '2026-11-25', nextDate: '2026-12-25', accountId: 'chq' },
  ]

  it('takes the everyday balance less what goes off it before payday', () => {
    const safe = safeToSpend([cheque, card], recurring, history, '2026-12-03')
    assert.ok(safe)
    assert.equal(safe.until, '2026-12-25')
    assert.deepEqual(
      safe.bills.map((bill) => bill.merchant),
      ['Vodacom', 'OUTsurance'],
      'card charges, payday itself and after it are left out',
    )
    assert.equal(safe.billsTotal, 168_800)
    assert.equal(safe.safe, 1_031_200)
    assert.equal(safe.days, 22)
    assert.equal(safe.perDay, 46_873)
  })
  it('goes below zero when the bills are more than the balance', () => {
    const low = { ...cheque, balance: 100_000 }
    const safe = safeToSpend([low], recurring, history, '2026-12-03')
    assert.equal(safe?.safe, -68_800)
    assert.equal(safe?.perDay, null)
  })
  it('runs to the month’s end without a regular salary', () => {
    const safe = safeToSpend([cheque], recurring, [], '2026-12-03')
    assert.equal(safe?.payday, null)
    assert.equal(safe?.until, '2026-12-31')
    assert.equal(safe?.days, 29)
    assert.equal(safe?.bills.length, 3)
  })
  it('counts a debit order due today, or a few days late, that hasn’t gone off yet', () => {
    const due = (merchant: string, lastDate: string, nextDate: string) => ({ merchant, amount: 10_000, lastDate, nextDate, accountId: 'chq' })
    const safe = safeToSpend(
      [cheque],
      [due('Today', '2026-11-03', '2027-01-03'), due('Three late', '2026-10-31', '2027-01-30'), due('Four late', '2026-10-29', '2027-01-29')],
      history,
      '2026-12-03',
    )
    assert.deepEqual(
      safe?.bills.map((bill) => [bill.merchant, bill.date]),
      [
        ['Today', '2026-12-03'],
        ['Three late', '2026-12-03'],
      ],
    )
  })
  it('needs an everyday account with a balance', () => {
    assert.equal(safeToSpend([card], recurring, history, '2026-12-03'), null)
    assert.equal(safeToSpend([{ ...cheque, balance: null }], recurring, history, '2026-12-03'), null)
  })
})
