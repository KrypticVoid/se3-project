import { z } from 'zod'
import * as messages from '~/paraglide/messages.js'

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

// Getters, so each read gives the words in the current language.
export const CATEGORY_LABELS: Readonly<Record<Category, string>> = {
  get groceries() { return messages.category_groceries() },
  get dining() { return messages.category_dining() },
  get transport() { return messages.category_transport() },
  get shopping() { return messages.category_shopping() },
  get home() { return messages.category_home() },
  get bills() { return messages.category_bills() },
  get subscriptions() { return messages.category_subscriptions() },
  get health() { return messages.category_health() },
  get entertainment() { return messages.category_entertainment() },
  get travel() { return messages.category_travel() },
  get other() { return messages.category_other() },
  get income() { return messages.category_income() },
  get savings() { return messages.category_savings() },
  get debt() { return messages.category_debt() },
}

/** Short names for tight spots like the category chips in the add dialog. */
export const CATEGORY_SHORT_LABELS: Readonly<Record<Category, string>> = {
  get groceries() { return messages.category_groceries() },
  get dining() { return messages.category_dining() },
  get transport() { return messages.category_transport() },
  get shopping() { return messages.category_shopping() },
  get home() { return messages.category_home_short() },
  get bills() { return messages.category_bills_short() },
  get subscriptions() { return messages.category_subscriptions() },
  get health() { return messages.category_health_short() },
  get entertainment() { return messages.category_entertainment_short() },
  get travel() { return messages.category_travel() },
  get other() { return messages.category_other() },
  get income() { return messages.category_income() },
  get savings() { return messages.category_savings() },
  get debt() { return messages.category_debt() },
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
