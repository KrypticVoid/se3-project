import { z } from 'zod'
import { CATEGORY_LABELS, CATEGORY_SHORT_LABELS, spendingCategorySchema, type SpendingCategory } from './categories'

// The lines the overview chart can follow, and the rules for choosing them.
// Pure and dependency-light (it must not import insights.ts, which imports
// this), so the preferences, the picker and the dashboard all share one list.

/**
 * - total    a running total that starts at 0 on the period's first day
 * - balance  where something stood at the end of each step (what's owed, what's saved)
 *
 * The two never share an axis: a balance in the hundreds of thousands would
 * flatten a month's food spend into the floor.
 */
export type LineKind = 'total' | 'balance'

export const TOTAL_LINES = ['spent', 'food', 'in', 'left', 'paid-debt', 'saved-in'] as const
export const BALANCE_LINES = ['owed', 'saved'] as const

export type CategoryLine = `cat:${SpendingCategory}`
export type LineId = (typeof TOTAL_LINES)[number] | (typeof BALANCE_LINES)[number] | CategoryLine

/** Three hues are all the chart can keep apart for every kind of colour vision. */
export const MAX_LINES = 3
export const DEFAULT_LINES: readonly LineId[] = ['spent']

/** A line's colour, by position: kept while it stays on the chart, so others never repaint. */
export type Slot = 0 | 1 | 2

export const lineIdSchema = z.union([z.enum([...TOTAL_LINES, ...BALANCE_LINES]), z.templateLiteral(['cat:', spendingCategorySchema])])

export const categoryLine = (category: SpendingCategory): CategoryLine => `cat:${category}`

/** The category a single-category line follows, or null. */
export const categoryOf = (id: LineId): SpendingCategory | null =>
  id.startsWith('cat:') ? (id.slice(4) as SpendingCategory) : null

export const kindOf = (id: LineId): LineKind => ((BALANCE_LINES as readonly string[]).includes(id) ? 'balance' : 'total')

export type LineMeta = {
  /** In the picker, tooltips and the table: "Paid towards debt". */
  label: string
  /** In the legend, where room is short. */
  short: string
  /** Inside a sentence: "How [all spending] added up", "Where [your debt] stood". */
  phrase: string
  /** A quiet second line in the picker. */
  hint?: string
  /** What one transaction on the line is, for "R 120 that day · 3 purchases"; none where a count means little. */
  noun?: 'purchase' | 'payment'
}

const META: Record<Exclude<LineId, CategoryLine>, LineMeta> = {
  spent: { label: 'All spending', short: 'All spending', phrase: 'all spending', noun: 'purchase' },
  food: { label: 'Food', short: 'Food', phrase: 'food', hint: 'Groceries and eating out', noun: 'purchase' },
  in: { label: 'Money in', short: 'Money in', phrase: 'money in', noun: 'payment' },
  left: { label: 'Left over', short: 'Left over', phrase: 'money left over', hint: 'Money in minus spending' },
  'paid-debt': { label: 'Paid towards debt', short: 'Paid towards debt', phrase: 'debt payments' },
  'saved-in': { label: 'Put into savings', short: 'Put into savings', phrase: 'money saved' },
  owed: { label: 'Still owed', short: 'Still owed', phrase: 'your debt', hint: 'On the debts you track' },
  saved: { label: 'In savings', short: 'In savings', phrase: 'your savings', hint: 'In your savings goals' },
}

export function lineMeta(id: LineId): LineMeta {
  const category = categoryOf(id)
  if (!category) return META[id as Exclude<LineId, CategoryLine>]
  const label = CATEGORY_LABELS[category]
  return { label, short: CATEGORY_SHORT_LABELS[category], phrase: label.toLowerCase(), noun: 'purchase' }
}

/** "all spending", "all spending and food", "food and 2 more": the selection inside the chart's heading. */
export function selectionPhrase(ids: readonly LineId[]): string {
  const [first, ...rest] = ids
  const lead = lineMeta(first ?? 'spent').phrase
  if (!rest.length) return lead
  // Two short names read better whole; longer ones would only be cut short.
  const second = rest.length === 1 ? lineMeta(rest[0]!).phrase : ''
  return second && lead.length + second.length <= 24 ? `${lead} and ${second}` : `${lead} and ${rest.length} more`
}

/** "Food", "Food and all spending", "Food, all spending and paid towards debt". */
export function listLabels(ids: readonly LineId[]): string {
  const names = ids.map((id, i) => (i === 0 ? lineMeta(id).label : lineMeta(id).label.toLowerCase()))
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/**
 * A remembered or linked selection, made safe: a comma list ("food,cat:dining")
 * or an array. Unknown and repeated ids are dropped, only the first line's kind
 * is kept (kinds never share an axis), and at most three survive. Nothing left
 * means the fallback: all spending, unless the caller has something better.
 */
export function parseLines(raw: unknown, fallback: readonly LineId[] = DEFAULT_LINES): LineId[] {
  const items = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : []
  const ids: LineId[] = []
  for (const item of items) {
    const parsed = lineIdSchema.safeParse(typeof item === 'string' ? item.trim() : item)
    if (!parsed.success || ids.includes(parsed.data)) continue
    if (ids[0] && kindOf(ids[0]) !== kindOf(parsed.data)) continue
    ids.push(parsed.data)
    if (ids.length === MAX_LINES) break
  }
  return ids.length ? ids : [...fallback]
}

/**
 * Ticking or unticking one line in the picker:
 * - unticking the last line goes back to all spending, so the chart is never empty;
 * - ticking a line of the other kind starts over with just that line;
 * - with three ticked, a fourth is refused (the picker says why);
 * - otherwise it joins the end.
 */
export function toggleLine(current: readonly LineId[], id: LineId): LineId[] {
  if (current.includes(id)) {
    const rest = current.filter((line) => line !== id)
    return rest.length ? rest : [...DEFAULT_LINES]
  }
  const [first] = current
  if (!first || kindOf(first) !== kindOf(id)) return [id]
  if (current.length >= MAX_LINES) return [...current]
  return [...current, id]
}

/** Whether ticking this line now would be refused for the three-line limit. */
export const atLimit = (current: readonly LineId[], id: LineId) =>
  !current.includes(id) && current.length >= MAX_LINES && current[0] !== undefined && kindOf(current[0]) === kindOf(id)

/**
 * Colours for the chosen lines: each line that stays keeps its slot, and a new
 * one takes the lowest free slot, so removing a line never repaints the others.
 */
export function assignSlots(previous: Partial<Record<LineId, Slot>>, ids: readonly LineId[]): Partial<Record<LineId, Slot>> {
  const slots: Partial<Record<LineId, Slot>> = {}
  const taken = new Set<Slot>()
  for (const id of ids) {
    const slot = previous[id]
    if (slot !== undefined && !taken.has(slot)) {
      slots[id] = slot
      taken.add(slot)
    }
  }
  for (const id of ids) {
    if (slots[id] !== undefined) continue
    const free = ([0, 1, 2] as const).find((s) => !taken.has(s))
    if (free === undefined) break
    slots[id] = free
    taken.add(free)
  }
  return slots
}
