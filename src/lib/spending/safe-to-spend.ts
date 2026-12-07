import { addDays, addMonths, dayOfMonth, daysBetween, daysInMonth, endOfMonth, monthKey, startOfMonth, toDate, weekday, type IsoDate } from '~/lib/dates'
import { roundCents } from '~/lib/money'
import type { Account, Transaction } from './schema'

// What's left in the everyday account once the debit orders still due before payday go off.

/** Smaller regular credits (interest, refunds) aren't a salary. */
export const MIN_SALARY = 100_000

export type Payday = { date: IsoDate; from: string; amount: number }

/** The salary's usual day, moved to the Friday before when it lands on a weekend. */
function paydayIn(month: IsoDate, day: number): IsoDate {
  const date = toDate(month)
  const clamped = Math.min(day, daysInMonth(date.getUTCFullYear(), date.getUTCMonth()))
  const iso = `${month.slice(0, 8)}${String(clamped).padStart(2, '0')}`
  const dayOfWeek = weekday(iso)
  return dayOfWeek >= 5 ? addDays(iso, 4 - dayOfWeek) : iso
}

/** The next salary, from money in that arrived in at least two of the last three months; null if none. */
export function nextPayday(transactions: Pick<Transaction, 'date' | 'amount' | 'category' | 'merchant'>[], asOf: IsoDate): Payday | null {
  const since = startOfMonth(addMonths(asOf, -3))
  const bySource = new Map<string, { dates: IsoDate[]; total: number; last: number }>()
  for (const t of transactions) {
    if (t.category !== 'income' || t.amount < MIN_SALARY || t.date < since || t.date > asOf) continue
    const key = t.merchant.trim().toLowerCase()
    const entry = bySource.get(key) ?? { dates: [], total: 0, last: 0 }
    entry.dates.push(t.date)
    entry.total += t.amount
    entry.last = t.amount
    bySource.set(key, entry)
  }
  let best: { from: string; dates: IsoDate[]; total: number; last: number } | null = null
  for (const [from, entry] of bySource) {
    const months = new Set(entry.dates.filter((d) => d < startOfMonth(asOf)).map(monthKey))
    if (months.size < 2) continue
    if (!best || entry.total > best.total) best = { from, ...entry }
  }
  if (!best) return null
  const dates = best.dates.sort()
  const name = transactions.find((t) => t.merchant.trim().toLowerCase() === best.from)?.merchant ?? best.from
  // Weekends pull a payday earlier, so the latest day seen is the usual one.
  const usual = Math.max(...dates.slice(-3).map(dayOfMonth))
  const paidThisMonth = dates.some((d) => d >= startOfMonth(asOf))
  const thisMonth = paydayIn(startOfMonth(asOf), usual)
  const date = !paidThisMonth && thisMonth >= asOf ? thisMonth : paydayIn(startOfMonth(addMonths(asOf, 1)), usual)
  return { date, from: name, amount: best.last }
}

export type DueBill = { merchant: string; amount: number; date: IsoDate }

/** Bank feeds lag, so a debit order up to this many days late is still on its way. */
const LATE_DAYS = 3

/** Its usual day this month, as today while it's only a little late; otherwise its next one. */
function dueOn(p: { lastDate: IsoDate; nextDate: IsoDate }, asOf: IsoDate): IsoDate {
  const usual = addMonths(p.lastDate, 1)
  return usual <= asOf && daysBetween(usual, asOf) <= LATE_DAYS + 1 ? asOf : p.nextDate
}

export type SafeToSpend = {
  /** Everyday accounts' balance now, from the bank. */
  balance: number
  accounts: string[]
  payday: Payday | null
  /** Payday, or the month's end when there's no regular salary. */
  until: IsoDate
  /** Debit orders from these accounts still due before payday, or by the month's end. */
  bills: DueBill[]
  billsTotal: number
  /** Balance less the bills; negative when they'd overdraw it. */
  safe: number
  /** Days from today up to the day before `until` (payday's money arrives that day). */
  days: number
  /** `safe` spread over `days`; null when there's nothing safe to spread. */
  perDay: number | null
}

/** Null without an everyday account the bank reports a balance for. */
export function safeToSpend(
  accounts: Account[],
  recurring: { merchant: string; amount: number; lastDate: IsoDate; nextDate: IsoDate; accountId?: string }[],
  transactions: Pick<Transaction, 'date' | 'amount' | 'category' | 'merchant'>[],
  asOf: IsoDate,
): SafeToSpend | null {
  const everyday = accounts.filter((a) => a.kind === 'cheque' && a.origin !== 'statement' && a.balance !== null)
  if (!everyday.length) return null
  const ids = new Set(everyday.map((a) => a.id))
  const balance = everyday.reduce((sum, a) => sum + (a.balance ?? 0), 0)
  const payday = nextPayday(transactions, asOf)
  const until = payday?.date ?? endOfMonth(asOf)
  const bills = recurring
    .filter((p) => p.accountId !== undefined && ids.has(p.accountId))
    .map((p) => ({ merchant: p.merchant, amount: p.amount, date: dueOn(p, asOf) }))
    // Payday's own debit orders usually go off after the salary lands, so they wait for the next stretch.
    .filter((b) => b.date >= asOf && (payday ? b.date < until : b.date <= until))
    .sort((a, b) => a.date.localeCompare(b.date))
  const billsTotal = bills.reduce((sum, b) => sum + b.amount, 0)
  const safe = balance - billsTotal
  const days = Math.max(1, payday ? daysBetween(asOf, until) - 1 : daysBetween(asOf, until))
  return {
    balance,
    accounts: everyday.map((a) => a.name),
    payday,
    until,
    bills,
    billsTotal,
    safe,
    days,
    perDay: safe > 0 ? roundCents(safe / days) : null,
  }
}
