import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { debtInterest, extraSteps, formatRate, monthlyInterest, monthsText, monthsUntil, payMore, payoff, paymentToClear } from './interest'

const asOf = '2026-12-03'

describe('payoff', () => {
  it('clears R10 000 at 24% paying R1 000 a month in a year, about R1 270 in interest', () => {
    assert.deepEqual(payoff(1_000_000, 24, 100_000), { months: 12, interest: 127_032 })
  })
  it('never clears when the payment only covers the interest', () => {
    assert.equal(payoff(1_000_000, 24, 20_000), null)
    assert.equal(payoff(1_000_000, 24, 0), null)
  })
  it('costs nothing at 0% and nothing when nothing is owed', () => {
    assert.deepEqual(payoff(120_000, 0, 10_000), { months: 12, interest: 0 })
    assert.deepEqual(payoff(0, 24, 10_000), { months: 0, interest: 0 })
  })
})

describe('paymentToClear', () => {
  it('finds the monthly payment that clears the debt in time, rounded up to the rand', () => {
    const payment = paymentToClear(1_000_000, 24, 12)
    assert.equal(payment, 94_600)
    assert.equal(payoff(1_000_000, 24, payment)?.months, 12)
  })
  it('splits evenly with no interest', () => {
    assert.equal(paymentToClear(120_000, 0, 12), 10_000)
  })
})

describe('monthsUntil', () => {
  it('counts the monthly payments from today that land by the date', () => {
    assert.equal(monthsUntil('2026-12-07', '2027-06-07'), 6)
    assert.equal(monthsUntil('2026-12-07', '2027-06-06'), 5)
    assert.equal(monthsUntil('2026-12-07', '2027-06-30'), 6, 'the 7th payment would land on 7 Jul')
    assert.equal(monthsUntil('2026-12-07', '2026-12-20'), 1)
  })
})

describe('paying more', () => {
  it('says how much sooner it clears and how much interest that saves', () => {
    const change = payMore(1_000_000, 24, 100_000, { extra: 50_000 })
    assert.equal(change.monthsSooner, 4)
    assert.equal(change.interestSaved, 42_817)
  })
  it('counts a once-off payment now', () => {
    const change = payMore(1_000_000, 24, 100_000, { lumpSum: 300_000 })
    assert.ok((change.monthsSooner ?? 0) >= 3)
    assert.ok((change.interestSaved ?? 0) > 0)
  })
  it('has nothing to compare when the payment never cleared it', () => {
    const change = payMore(1_000_000, 24, 20_000, { extra: 50_000 })
    assert.equal(change.before, null)
    assert.ok(change.after)
    assert.equal(change.monthsSooner, null)
  })
  it('suggests round extras of about a tenth, a quarter and a half of the payment', () => {
    assert.deepEqual(extraSteps(200_000), [20_000, 50_000, 100_000])
    assert.deepEqual(extraSteps(150_000), [15_000, 40_000, 80_000])
  })
})

describe('debtInterest', () => {
  const debt = { kind: 'debt' as const, interestRate: 24 }

  it('is only for debts with a rate and something owed', () => {
    assert.equal(debtInterest({ kind: 'save', interestRate: 5 }, 1_000_000, null, asOf), null)
    assert.equal(debtInterest({ kind: 'debt' }, 1_000_000, null, asOf), null)
    assert.equal(debtInterest(debt, 0, null, asOf), null)
  })
  it('uses the planned repayment before the recent pace', () => {
    const planned = debtInterest({ ...debt, repayment: 100_000 }, 1_000_000, 60_000, asOf)
    assert.equal(planned?.paymentFrom, 'planned')
    assert.equal(planned?.payment, 100_000)
    assert.equal(planned?.perMonth, monthlyInterest(1_000_000, 24))
    assert.equal(planned?.clearsOn, '2027-12-03')
    assert.equal(planned?.suggestion?.extra, 30_000)
    const paced = debtInterest(debt, 1_000_000, 60_000, asOf)
    assert.equal(paced?.paymentFrom, 'pace')
  })
  it('without a payment still says what it costs and what clears it by the date', () => {
    const open = debtInterest({ ...debt, dueDate: '2027-12-03' }, 1_000_000, null, asOf)
    assert.equal(open?.payment, null)
    assert.equal(open?.payoff, null)
    assert.equal(open?.suggestion, null)
    assert.equal(open?.toClearByDue, paymentToClear(1_000_000, 24, 12))
  })
})

describe('wording', () => {
  it('writes rates and spans plainly', () => {
    assert.equal(formatRate(20.75), '20.75%')
    assert.equal(formatRate(7), '7%')
    assert.equal(monthsText(1), 'a month')
    assert.equal(monthsText(5), '5 months')
    assert.equal(monthsText(12), '1 year')
    assert.equal(monthsText(25), '2 years and 1 month')
  })
})
