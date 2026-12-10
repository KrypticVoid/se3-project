import { addDays, addMonths, endOfMonth, monthKey, monthsBetween, startOfMonth, type IsoDate, type MonthKey } from '~/lib/dates'
import { SPENDING_CATEGORIES, type SpendingCategory } from '../categories'
import type { MerchantHint } from '../classify'
import type { Transaction } from '../schema'
import { delta, isSpend, spendOf, sum } from './shared'
import type { CancelledPayment, CategoryRow, DashboardTransaction, MerchantRow, RecurringPayment } from './types'

// Where the money went: categories, merchants and recurring payments.

export function totalsByCategory(spends: Transaction[]) {
  const totals = new Map<SpendingCategory, { spent: number; count: number }>()
  for (const transaction of spends) {
    const category = transaction.category as SpendingCategory
    const entry = totals.get(category) ?? { spent: 0, count: 0 }
    entry.spent += spendOf(transaction)
    entry.count += 1
    totals.set(category, entry)
  }
  return totals
}

export function buildCategories(current: Transaction[], previous: Transaction[], total: number, comparable: boolean) {
  const now = totalsByCategory(current)
  const before = totalsByCategory(previous)
  return SPENDING_CATEGORIES.map((category): CategoryRow => {
    const spent = now.get(category)?.spent ?? 0
    const spentBefore = before.get(category)?.spent ?? 0
    const change = delta(spent, spentBefore, comparable)
    return {
      category,
      spent,
      share: total > 0 ? spent / total : 0,
      previous: change.previous,
      change: change.change,
      count: now.get(category)?.count ?? 0,
    }
  })
    .filter((row) => row.spent > 0)
    .sort((a, b) => b.spent - a.spent)
}

export function buildMerchants(spends: Transaction[]): MerchantRow[] {
  const merchants = new Map<string, MerchantRow>()
  for (const transaction of spends) {
    const row = merchants.get(transaction.merchant) ?? { merchant: transaction.merchant, category: transaction.category, spent: 0, count: 0 }
    row.spent += spendOf(transaction)
    row.count += 1
    merchants.set(transaction.merchant, row)
  }
  return [...merchants.values()].sort((a, b) => b.spent - a.spent).slice(0, 5)
}

// Recurring: one charge in 3 of the last 4 full months at a similar amount; 45 quiet days means cancelled.
export function detectRecurring(transactions: DashboardTransaction[], asOf: IsoDate) {
  const windowStart = startOfMonth(addMonths(asOf, -11))
  const fullMonths = monthsBetween(startOfMonth(addMonths(asOf, -4)), endOfMonth(addMonths(asOf, -1)))
  const byMerchant = new Map<string, DashboardTransaction[]>()
  for (const transaction of transactions) {
    if (!isSpend(transaction) || transaction.date < windowStart) continue
    const list = byMerchant.get(transaction.merchant) ?? []
    list.push(transaction)
    byMerchant.set(transaction.merchant, list)
  }

  const payments: RecurringPayment[] = []
  const cancelled: CancelledPayment[] = []
  const chargeIds: string[] = []

  for (const [merchant, charges] of byMerchant) {
    const sorted = [...charges].sort((a, b) => a.date.localeCompare(b.date))
    const perMonth = new Map<MonthKey, DashboardTransaction[]>()
    for (const transaction of sorted) perMonth.set(monthKey(transaction.date), [...(perMonth.get(monthKey(transaction.date)) ?? []), transaction])
    const monthly = [...perMonth.values()].every((list) => list.length === 1)
    if (!monthly) continue

    const amounts = sorted.map(spendOf)
    const steady = Math.max(...amounts) / Math.min(...amounts) <= 1.35
    if (!steady) continue

    const last = sorted.at(-1)
    if (!last) continue
    const recentHits = fullMonths.filter((month) => perMonth.has(month)).length
    const quiet = last.date < addDays(asOf, -45)

    if (quiet && sorted.length >= 3 && last.category === 'subscriptions') {
      cancelled.push({ merchant, amount: spendOf(last), lastDate: last.date })
      continue
    }
    if (recentHits < 3 || quiet) continue

    // The most recent charge at a different price, if the price changed in the last six months.
    const before = [...sorted].reverse().find((transaction) => Math.abs(spendOf(transaction) - spendOf(last)) / spendOf(transaction) > 0.02)
    const changed = before !== undefined && before.date >= addMonths(asOf, -6)
    let nextDate = addMonths(last.date, 1)
    while (nextDate <= asOf) nextDate = addMonths(nextDate, 1)

    chargeIds.push(...sorted.map((transaction) => transaction.id))
    payments.push({
      merchant,
      category: last.category as SpendingCategory,
      amount: spendOf(last),
      previousAmount: changed && before ? spendOf(before) : null,
      lastDate: last.date,
      nextDate,
      kind: last.category === 'subscriptions' ? 'subscription' : 'bill',
      accountId: last.accountId,
    })
  }

  payments.sort((a, b) => b.amount - a.amount)
  cancelled.sort((a, b) => b.lastDate.localeCompare(a.lastDate))
  return { payments, cancelled, chargeIds, monthlyTotal: sum(payments.map((payment) => payment.amount)) }
}

/** Every merchant the customer has paid, with the category its latest purchase sits in. */
export function buildMerchantIndex(transactions: DashboardTransaction[]): MerchantHint[] {
  const hints = new Map<string, MerchantHint>()
  // Newest first, so the first sighting carries the current category and last amount.
  for (const transaction of transactions) {
    if (!isSpend(transaction)) continue
    const key = transaction.merchant.trim().toLowerCase()
    const hint = hints.get(key)
    if (hint) hint.count += 1
    else hints.set(key, { merchant: transaction.merchant, category: transaction.category as SpendingCategory, count: 1, lastAmount: spendOf(transaction) })
  }
  return [...hints.values()].sort((a, b) => b.count - a.count).slice(0, 400)
}
