import { CATEGORY_LABELS, isSpendingCategory, type Category } from '../categories'
import type { Transaction } from '../schema'
import type { Delta } from './types'

// Small helpers every part of the dashboard uses.

/** Money spent on something. Moving money into savings or paying debt isn't spending. */
export const isSpend = (transaction: Pick<Transaction, 'amount' | 'category'>) => transaction.amount < 0 && isSpendingCategory(transaction.category)
/** Money earned. Taking money out of savings or borrowing isn't income. */
export const isIncome = (transaction: Pick<Transaction, 'amount' | 'category'>) => transaction.amount > 0 && transaction.category === 'income'
export const spendOf = (transaction: Transaction) => -transaction.amount
export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
export const label = (category: Category) => CATEGORY_LABELS[category]
export const R100 = 10_000

export function delta(current: number, previous: number, comparable: boolean): Delta {
  if (!comparable) return { current, previous: null, change: null }
  return { current, previous, change: previous > 0 ? (current - previous) / previous : null }
}
