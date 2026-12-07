import { z } from 'zod'

/** In the order pickers and budgets show them. */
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

/** Money moved between the customer's own pots: never spending or income; they move goals instead. */
export const TRANSFER_CATEGORIES = ['savings', 'debt'] as const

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

/** The soft pastel families behind category chips (tokens in app.css); neutral is the plain surface. */
export type CategoryTint = 'peach' | 'powder' | 'cream' | 'mint' | 'periwinkle' | 'pistachio' | 'neutral'

// Related categories share a family; a label always sits beside the chip, so tint isn't the only cue.
export const CATEGORY_TINTS: Record<Category, CategoryTint> = {
  groceries: 'peach',
  dining: 'peach',
  transport: 'powder',
  travel: 'powder',
  home: 'cream',
  bills: 'cream',
  subscriptions: 'cream',
  health: 'mint',
  shopping: 'periwinkle',
  entertainment: 'periwinkle',
  income: 'pistachio',
  savings: 'pistachio',
  debt: 'peach',
  other: 'neutral',
}

/** Categories people choose how much to spend on; fixed costs like rent rarely move. */
export const DISCRETIONARY_CATEGORIES: ReadonlySet<SpendingCategory> = new Set([
  'dining',
  'shopping',
  'entertainment',
  'travel',
])

/** The chart's one built-in group: what goes on food, at home or out. */
export const FOOD_CATEGORIES: readonly SpendingCategory[] = ['groceries', 'dining']

export const isSpendingCategory = (value: string): value is SpendingCategory =>
  (SPENDING_CATEGORIES as readonly string[]).includes(value)

export const isTransferCategory = (value: string): value is TransferCategory =>
  (TRANSFER_CATEGORIES as readonly string[]).includes(value)
