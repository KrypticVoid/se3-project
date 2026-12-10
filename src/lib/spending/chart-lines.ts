import { z } from 'zod'
import * as messages from '~/paraglide/messages.js'
import { CATEGORY_LABELS, CATEGORY_SHORT_LABELS, spendingCategorySchema, type SpendingCategory } from './categories'

// Must not import insights.ts, which imports this.

/** Totals and balances never share an axis: a big balance would flatten a month's food spend. */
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
  /** For "R 120 that day · 3 purchases"; none where a count means little. */
  noun?: 'purchase' | 'payment'
}

type LineWords = { label: () => string; phrase: () => string; hint?: () => string; noun?: LineMeta['noun'] }

const META: Record<Exclude<LineId, CategoryLine>, LineWords> = {
  spent: { label: messages.overview_line_spent_label, phrase: messages.overview_line_spent_phrase, noun: 'purchase' },
  food: { label: messages.overview_line_food_label, phrase: messages.overview_line_food_phrase, hint: messages.overview_line_food_hint, noun: 'purchase' },
  in: { label: messages.overview_line_in_label, phrase: messages.overview_line_in_phrase, noun: 'payment' },
  left: { label: messages.overview_line_left_label, phrase: messages.overview_line_left_phrase, hint: messages.overview_line_left_hint },
  'paid-debt': { label: messages.overview_line_paid_debt_label, phrase: messages.overview_line_paid_debt_phrase },
  'saved-in': { label: messages.overview_line_saved_in_label, phrase: messages.overview_line_saved_in_phrase },
  owed: { label: messages.overview_line_owed_label, phrase: messages.overview_line_owed_phrase, hint: messages.overview_line_owed_hint },
  saved: { label: messages.overview_line_saved_label, phrase: messages.overview_line_saved_phrase, hint: messages.overview_line_saved_hint },
}

export function lineMeta(id: LineId): LineMeta {
  const category = categoryOf(id)
  if (!category) {
    const words = META[id as Exclude<LineId, CategoryLine>]
    const label = words.label()
    return { label, short: label, phrase: words.phrase(), hint: words.hint?.(), noun: words.noun }
  }
  const label = CATEGORY_LABELS[category]
  return { label, short: CATEGORY_SHORT_LABELS[category], phrase: label.toLowerCase(), noun: 'purchase' }
}

/** "all spending", "all spending and food" or "food and 2 more", for the chart heading. */
export function selectionPhrase(ids: readonly LineId[]): string {
  const [first, ...rest] = ids
  const lead = lineMeta(first ?? 'spent').phrase
  if (!rest.length) return lead
  // Two short names read better whole; longer ones would only be cut short.
  const [only] = rest
  const second = rest.length === 1 && only ? lineMeta(only).phrase : ''
  return second && lead.length + second.length <= 24
    ? messages.overview_lines_phrase_pair({ first: lead, second })
    : messages.overview_lines_phrase_more({ first: lead, count: rest.length })
}

/** "Food", "Food and all spending", "Food, all spending and paid towards debt". */
export function listLabels(ids: readonly LineId[]): string {
  const names = ids.map((id, i) => (i === 0 ? lineMeta(id).label : lineMeta(id).label.toLowerCase()))
  if (names.length <= 1) return names.join('')
  return messages.overview_lines_list({ items: names.slice(0, -1).join(', '), last: names.at(-1) ?? '' })
}

/** Drops unknown and repeated ids, and lines of another kind than the first; at most three survive. */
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

/** Lines that stay keep their slot and new ones take the lowest free one, so nothing repaints. */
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
    const free = ([0, 1, 2] as const).find((slot) => !taken.has(slot))
    if (free === undefined) break
    slots[id] = free
    taken.add(free)
  }
  return slots
}
