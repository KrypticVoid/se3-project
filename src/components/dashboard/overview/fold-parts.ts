import { formatPercent } from '~/lib/money'
import type { SpendingCategory } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'

export type Part = { key: string; name: string; amount: number; detail: string; category?: SpendingCategory; rest?: boolean }

/** Names the biggest `named` parts and folds the rest into one grey part. */
export function foldParts(
  parts: Omit<Part, 'detail'>[],
  total: number,
  named: number,
  detail?: (p: Omit<Part, 'detail'>) => string,
): Part[] {
  const share = (amount: number) => (total > 0 ? formatPercent(amount / total) : '')
  const describe = detail ?? ((p) => share(p.amount))
  const top = parts.slice(0, named).map((p) => ({ ...p, detail: describe(p) }))
  const rest = parts.slice(named)
  const restAmount = rest.reduce((sum, p) => sum + p.amount, 0)
  if (restAmount <= 0) return top
  return [...top, { key: 'rest', name: messages.overview_parts_more({ count: rest.length }), amount: restAmount, detail: share(restAmount), rest: true }]
}
