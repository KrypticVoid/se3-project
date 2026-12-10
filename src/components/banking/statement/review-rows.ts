import type { Confidence } from '~/lib/ai/sorting'
import type { ParsedStatement } from '~/lib/banking/schema'
import { merchantFromDescription } from '~/lib/banking/statement'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type Category } from '~/lib/spending/categories'
import { suggestCategories } from '~/lib/spending/classify'
import type { Dashboard } from '~/lib/spending/insights'

/** How a row's category was chosen, so the review can say how sure it is. */
type Picked =
  /** A merchant the customer has paid before: the category they've used for it. */
  | 'history'
  /** One of the app's keyword rules matched. */
  | 'rule'
  /** Nothing matched: filed under Other until someone looks. */
  | 'guess'
  /** Sorted by AI, with its confidence. */
  | 'ai'
  /** The customer picked it here. */
  | 'you'

export type ReviewRow = {
  key: number
  date: string
  description: string
  merchant: string
  amount: number
  category: Category
  picked: Picked
  /** Set when the AI sorted it. */
  confidence?: Confidence
  include: boolean
  duplicate: boolean
}

/** Rows whose category is a real choice, not a guess to check. */
export const isSure = (row: ReviewRow) => row.amount > 0 || row.picked === 'history' || row.picked === 'rule' || row.picked === 'you' || (row.picked === 'ai' && row.confidence !== 'low')

/** Purchases the AI may sort: not matched from the customer's own history, and not chosen by them. */
export const sortable = (row: ReviewRow) => row.amount < 0 && (row.picked === 'rule' || row.picked === 'guess')

/** Every spending category, in picker order: one list for every row's dropdown, its labels read when shown. */
export const CATEGORY_OPTIONS = SPENDING_CATEGORIES.map((category) => ({
  value: category,
  get label() {
    return CATEGORY_LABELS[category]
  },
}))

export function classifyRows(rows: ParsedStatement['rows'], dashboard: Dashboard, duplicates: Set<number>): ReviewRow[] {
  return rows.map((row, index) => {
    const merchant = merchantFromDescription(row.description)
    const base = { key: index, date: row.date, description: row.description, merchant, amount: row.amount, include: !duplicates.has(index), duplicate: duplicates.has(index) }
    if (row.amount > 0) return { ...base, category: 'income', picked: 'history' }
    const [best] = suggestCategories(merchant, dashboard.merchantIndex)
    if (!best || best.confidence < 0.6) return { ...base, category: 'other', picked: 'guess' }
    return { ...base, category: best.category, picked: best.source === 'history' ? 'history' : 'rule' }
  })
}
