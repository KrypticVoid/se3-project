import { z } from 'zod'
import { roundCents } from '~/lib/money'
import { SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { MerchantHint } from '~/lib/spending/classify'

/*
 * Sorting a statement's purchases into categories with AI, for the rows ORORA
 * hasn't seen before. The browser sends one line per distinct merchant (the
 * bank's text with long numbers hidden, and the amount), plus a few of the
 * customer's own merchant-to-category choices as examples; /api/ai/classify
 * returns a category and a confidence for each. Nothing changes until the
 * customer imports the reviewed statement.
 */

export const SORT_LIMITS = { items: 120, examples: 40, text: 80 }

export type Confidence = 'high' | 'medium' | 'low'

/** POST /api/ai/classify. `amount` is rand, negative for money out. */
export const sortRequestSchema = z.object({
  items: z
    .array(z.object({ id: z.string().regex(/^\d{1,4}$/), text: z.string().min(1).max(SORT_LIMITS.text), amount: z.number().finite() }))
    .min(1)
    .max(SORT_LIMITS.items),
  examples: z.array(z.object({ merchant: z.string().min(1).max(SORT_LIMITS.text), category: z.enum(SPENDING_CATEGORIES) })).max(SORT_LIMITS.examples),
})
export type SortRequest = z.infer<typeof sortRequestSchema>

/** What the model is asked to return. */
export const sortOutputSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      category: z.enum(SPENDING_CATEGORIES),
      confidence: z.enum(['high', 'medium', 'low']).describe('high: well known or unambiguous; medium: a reasonable guess; low: unsure.'),
    }),
  ),
})

const resultSchema = z.object({ id: z.string(), category: z.enum(SPENDING_CATEGORIES), confidence: z.enum(['high', 'medium', 'low']) })
export type SortResult = z.infer<typeof resultSchema>

/** The answer as the browser receives it. */
export const sortResponseSchema = z.object({ results: z.array(resultSchema).max(SORT_LIMITS.items) })

/** Keep one answer for each item that was asked about, and nothing else. */
export function tidySort(asked: SortRequest['items'], raw: z.infer<typeof sortOutputSchema>): SortResult[] {
  const wanted = new Set(asked.map((i) => i.id))
  const seen = new Set<string>()
  return raw.results.filter((r) => {
    if (!wanted.has(r.id) || seen.has(r.id)) return false
    seen.add(r.id)
    return true
  })
}

/**
 * Bank text as the model sees it: runs of four or more digits (references,
 * account and card numbers) are hidden, and it's cut to a short line.
 */
export function maskForModel(text: string): string {
  return text
    .replace(/\d[\d\s-]{2,}\d/g, (run) => (run.replace(/\D/g, '').length >= 4 ? '#' : run))
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, SORT_LIMITS.text)
}

const key = (merchant: string) => merchant.trim().toLowerCase().replace(/\s+/g, ' ')

export type SortRow = { key: number; merchant: string; description: string; amount: number }

/**
 * One item per distinct merchant (the same shop on ten lines is asked about
 * once), and which rows each answer applies to.
 */
export function sortItems(rows: SortRow[], known: MerchantHint[]): { request: SortRequest; rowsFor: Map<string, number[]> } {
  const byMerchant = new Map<string, { id: string; rows: number[] }>()
  const items: SortRequest['items'] = []
  for (const row of rows) {
    if (items.length >= SORT_LIMITS.items && !byMerchant.has(key(row.merchant))) continue
    const existing = byMerchant.get(key(row.merchant))
    if (existing) {
      existing.rows.push(row.key)
      continue
    }
    const id = String(items.length)
    byMerchant.set(key(row.merchant), { id, rows: [row.key] })
    const text = maskForModel(row.description.length > row.merchant.length ? row.description : row.merchant) || maskForModel(row.merchant) || 'Unknown'
    items.push({ id, text, amount: roundCents(row.amount) / 100 })
  }
  const examples = [...known]
    .sort((a, b) => b.count - a.count)
    .slice(0, SORT_LIMITS.examples)
    .map((h) => ({ merchant: maskForModel(h.merchant) || h.merchant.slice(0, SORT_LIMITS.text), category: h.category as SpendingCategory }))
  return { request: { items, examples }, rowsFor: new Map([...byMerchant.values()].map((v) => [v.id, v.rows])) }
}
