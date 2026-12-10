import { addMonths, daysBetween, type IsoDate } from '~/lib/dates'
import { roundCents } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'

// Monthly interest on what's still owed; cards and loans differ by a few rand, hence "about".

/** Highest yearly rate the app takes, in percent. */
export const MAX_INTEREST_RATE = 60
/** Projections stop here (50 years): past that, it isn't clearing. */
export const MAX_PAYOFF_MONTHS = 600

export const monthlyRate = (yearlyPercent: number) => yearlyPercent / 100 / 12

/** "20.75%", "7%". */
export const formatRate = (percent: number) => `${Number(percent.toFixed(2))}%`

/** "a month", "3 months", "2 years and 1 month". */
export function monthsText(months: number): string {
  const years = Math.floor(months / 12)
  const rest = months % 12
  if (!years) return messages.plan_interest_months({ count: months })
  return rest ? messages.plan_interest_years_months({ years, months: rest }) : messages.plan_interest_years({ count: years })
}

/** What the debt adds in interest in a month. */
export const monthlyInterest = (owed: number, yearlyPercent: number) => roundCents(Math.max(0, owed) * monthlyRate(yearlyPercent))

export type Payoff = { months: number; interest: number }

/** Months to clear `owed` paying `payment` a month, and the interest paid on the way; null if it never clears. */
export function payoff(owed: number, yearlyPercent: number, payment: number): Payoff | null {
  if (owed <= 0) return { months: 0, interest: 0 }
  const rate = monthlyRate(yearlyPercent)
  if (payment <= 0 || payment <= roundCents(owed * rate)) return null
  let balance = owed
  let interest = 0
  let months = 0
  while (balance > 0) {
    if (months >= MAX_PAYOFF_MONTHS) return null
    const charged = roundCents(balance * rate)
    interest += charged
    balance += charged - payment
    months += 1
  }
  return { months, interest }
}

/** The monthly payment that clears `owed` in `months`, rounded up to the rand. */
export function paymentToClear(owed: number, yearlyPercent: number, months: number): number {
  if (owed <= 0) return 0
  const monthCount = Math.max(1, Math.round(months))
  const rate = monthlyRate(yearlyPercent)
  const exact = rate === 0 ? owed / monthCount : (owed * rate) / (1 - (1 + rate) ** -monthCount)
  return Math.ceil(exact / 100) * 100
}

/** Monthly payments from today that land by a date, at least one. */
export const monthsUntil = (asOf: IsoDate, date: IsoDate) => Math.max(1, Math.floor(daysBetween(asOf, date) / 30.44))

export type PayoffChange = {
  before: Payoff | null
  after: Payoff | null
  /** Null when it didn't clear before (or doesn't after), so there's nothing to compare. */
  monthsSooner: number | null
  interestSaved: number | null
}

/** Paying `extra` more each month and/or `lumpSum` once now, against `payment` a month. */
export function payMore(owed: number, yearlyPercent: number, payment: number, change: { extra?: number; lumpSum?: number }): PayoffChange {
  const before = payoff(owed, yearlyPercent, payment)
  const after = payoff(owed - (change.lumpSum ?? 0), yearlyPercent, payment + (change.extra ?? 0))
  const both = before && after
  return {
    before,
    after,
    monthsSooner: both ? before.months - after.months : null,
    interestSaved: both ? before.interest - after.interest : null,
  }
}

/** Round amounts worth suggesting on top of a payment: about a tenth, a quarter and a half of it. */
export function extraSteps(payment: number): number[] {
  const nice = (cents: number) => {
    const step = cents >= 100_000 ? 50_000 : cents >= 20_000 ? 10_000 : 5_000
    return Math.max(5_000, Math.round(cents / step) * step)
  }
  const base = payment > 0 ? payment : 100_000
  return [...new Set([0.1, 0.25, 0.5].map((share) => nice(base * share)))]
}

export type DebtInterest = {
  /** Yearly, in percent. */
  rate: number
  owed: number
  /** Interest this month on what's owed now. */
  perMonth: number
  /** The planned repayment, else the recent pace of paying it down; null when neither is known. */
  payment: number | null
  paymentFrom: 'planned' | 'pace' | null
  /** At `payment` a month; null when that doesn't outpace the interest. */
  payoff: Payoff | null
  clearsOn: IsoDate | null
  /** With a due date: the payment that clears it by then, interest included. */
  toClearByDue: number | null
  /** The middle suggested extra and what it changes; null without a payment to add to. */
  suggestion: { extra: number; change: PayoffChange } | null
}

/** The interest picture for a debt goal with a rate; null for savings or a debt without one. */
export function debtInterest(
  goal: { kind: 'save' | 'debt'; interestRate?: number; repayment?: number; dueDate?: IsoDate },
  owed: number,
  pace: number | null,
  asOf: IsoDate,
): DebtInterest | null {
  if (goal.kind !== 'debt' || goal.interestRate === undefined || owed <= 0) return null
  const rate = goal.interestRate
  const payment = goal.repayment ?? (pace !== null && pace > 0 ? pace : null)
  const paymentFrom = goal.repayment !== undefined ? 'planned' : payment !== null ? 'pace' : null
  const cleared = payment !== null ? payoff(owed, rate, payment) : null
  const steps = payment !== null ? extraSteps(payment) : []
  const extra = steps[1] ?? steps[0]
  return {
    rate,
    owed,
    perMonth: monthlyInterest(owed, rate),
    payment,
    paymentFrom,
    payoff: cleared,
    clearsOn: cleared ? addMonths(asOf, cleared.months) : null,
    toClearByDue: goal.dueDate && goal.dueDate > asOf ? paymentToClear(owed, rate, monthsUntil(asOf, goal.dueDate)) : null,
    suggestion: payment !== null && extra ? { extra, change: payMore(owed, rate, payment, { extra }) } : null,
  }
}
