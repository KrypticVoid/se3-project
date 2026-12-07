import { addDays, addMonths, endOfMonth, monthKey, monthsBetween, startOfMonth, type IsoDate, type MonthKey } from '~/lib/dates'
import { SPENDING_CATEGORIES, type SpendingCategory } from '../categories'
import type { MerchantHint } from '../classify'
import type { Transaction } from '../schema'
import { delta, isSpend, spendOf, sum } from './shared'
import type { CancelledPayment, CategoryRow, DashboardTransaction, MerchantRow, RecurringPayment } from './types'

// Where the money went: categories, merchants and recurring payments.

export function totalsByCategory(spends: Transaction[]) {
  const totals = new Map<SpendingCategory, { spent: number; count: number }>()
  for (const t of spends) {
    const category = t.category as SpendingCategory
    const entry = totals.get(category) ?? { spent: 0, count: 0 }
    entry.spent += spendOf(t)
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
    const prev = before.get(category)?.spent ?? 0
    const d = delta(spent, prev, comparable)
    return {
      category,
      spent,
      share: total > 0 ? spent / total : 0,
      previous: d.previous,
      change: d.change,
      count: now.get(category)?.count ?? 0,
    }
  })
    .filter((row) => row.spent > 0)
    .sort((a, b) => b.spent - a.spent)
}

export function buildMerchants(spends: Transaction[]): MerchantRow[] {
  const merchants = new Map<string, MerchantRow>()
  for (const t of spends) {
    const row = merchants.get(t.merchant) ?? { merchant: t.merchant, category: t.category, spent: 0, count: 0 }
    row.spent += spendOf(t)
    row.count += 1
    merchants.set(t.merchant, row)
  }
  return [...merchants.values()].sort((a, b) => b.spent - a.spent).slice(0, 5)
}

// Recurring: the same merchant charged exactly once in at least three of the last four full
// months, at a similar amount. Quiet for 45 days after that counts as cancelled.
export function detectRecurring(transactions: DashboardTransaction[], asOf: IsoDate) {
  const windowStart = startOfMonth(addMonths(asOf, -11))
  const fullMonths = monthsBetween(startOfMonth(addMonths(asOf, -4)), endOfMonth(addMonths(asOf, -1)))
  const byMerchant = new Map<string, DashboardTransaction[]>()
  for (const t of transactions) {
    if (!isSpend(t) || t.date < windowStart) continue
    const list = byMerchant.get(t.merchant) ?? []
    list.push(t)
    byMerchant.set(t.merchant, list)
  }

  const payments: RecurringPayment[] = []
  const cancelled: CancelledPayment[] = []
  const chargeIds: string[] = []

  for (const [merchant, charges] of byMerchant) {
    const sorted = [...charges].sort((a, b) => a.date.localeCompare(b.date))
    const perMonth = new Map<MonthKey, DashboardTransaction[]>()
    for (const t of sorted) perMonth.set(monthKey(t.date), [...(perMonth.get(monthKey(t.date)) ?? []), t])
    const monthly = [...perMonth.values()].every((list) => list.length === 1)
    if (!monthly) continue

    const amounts = sorted.map(spendOf)
    const steady = Math.max(...amounts) / Math.min(...amounts) <= 1.35
    if (!steady) continue

    const last = sorted.at(-1)
    if (!last) continue
    const recentHits = fullMonths.filter((m) => perMonth.has(m)).length
    const quiet = last.date < addDays(asOf, -45)

    if (quiet && sorted.length >= 3 && last.category === 'subscriptions') {
      cancelled.push({ merchant, amount: spendOf(last), lastDate: last.date })
      continue
    }
    if (recentHits < 3 || quiet) continue

    // The most recent charge at a different price, if the price changed in the last six months.
    const before = [...sorted].reverse().find((t) => Math.abs(spendOf(t) - spendOf(last)) / spendOf(t) > 0.02)
    const changed = before !== undefined && before.date >= addMonths(asOf, -6)
    let nextDate = addMonths(last.date, 1)
    while (nextDate <= asOf) nextDate = addMonths(nextDate, 1)

    chargeIds.push(...sorted.map((t) => t.id))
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
  return { payments, cancelled, chargeIds, monthlyTotal: sum(payments.map((p) => p.amount)) }
}

/** Every merchant the customer has paid, with the category its latest purchase sits in. */
export function buildMerchantIndex(transactions: DashboardTransaction[]): MerchantHint[] {
  const hints = new Map<string, MerchantHint>()
  // Newest first, so the first sighting carries the current category and last amount.
  for (const t of transactions) {
    if (!isSpend(t)) continue
    const key = t.merchant.trim().toLowerCase()
    const hint = hints.get(key)
    if (hint) hint.count += 1
    else hints.set(key, { merchant: t.merchant, category: t.category as SpendingCategory, count: 1, lastAmount: spendOf(t) })
  }
  return [...hints.values()].sort((a, b) => b.count - a.count).slice(0, 400)
}
