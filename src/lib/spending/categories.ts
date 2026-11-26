import { z } from 'zod'

/** Where money goes. Order is the order categories appear in pickers and budgets. */
export const SPENDING_CATEGORIES = [
  'groceries',
  'dining',
  'transport',
  'shopping',
  'home',
  'bills',
  'subscriptions',
  'health',
  'entertainment',
  'travel',
  'other',
] as const

/**
 * Money moved between the customer's own pots rather than spent or earned:
 * into or out of a savings goal, and paying off or taking on debt. These never
 * count as spending or income; they move goals instead.
 */
export const TRANSFER_CATEGORIES = ['savings', 'debt'] as const

/** Every transaction category: spending, money in, and transfers. */
export const CATEGORIES = [...SPENDING_CATEGORIES, 'income', ...TRANSFER_CATEGORIES] as const

export type SpendingCategory = (typeof SPENDING_CATEGORIES)[number]
export type TransferCategory = (typeof TRANSFER_CATEGORIES)[number]
export type Category = (typeof CATEGORIES)[number]

export const spendingCategorySchema = z.enum(SPENDING_CATEGORIES)
export const categorySchema = z.enum(CATEGORIES)

export const CATEGORY_LABELS: Record<Category, string> = {
  groceries: 'Groceries',
  dining: 'Eating out',
  transport: 'Transport',
  shopping: 'Shopping',
  home: 'Home & rent',
  bills: 'Bills & utilities',
  subscriptions: 'Subscriptions',
  health: 'Health & fitness',
  entertainment: 'Entertainment',
  travel: 'Travel',
  other: 'Other',
  income: 'Money in',
  savings: 'Savings',
  debt: 'Debt',
}

/** Short names for tight spots like the category chips in the add dialog. */
export const CATEGORY_SHORT_LABELS: Record<Category, string> = {
  ...CATEGORY_LABELS,
  home: 'Home',
  bills: 'Bills',
  health: 'Health',
  entertainment: 'Going out',
}

/** Categories people choose how much to spend on; fixed costs like rent rarely move. */
export const DISCRETIONARY: ReadonlySet<SpendingCategory> = new Set([
  'dining',
  'shopping',
  'entertainment',
  'travel',
])

export const isSpendingCategory = (value: string): value is SpendingCategory =>
  (SPENDING_CATEGORIES as readonly string[]).includes(value)

export const isTransferCategory = (value: string): value is TransferCategory =>
  (TRANSFER_CATEGORIES as readonly string[]).includes(value)
