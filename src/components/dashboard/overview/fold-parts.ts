import { formatPercent } from '~/lib/money'
import type { SpendingCategory } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'

export type Part = { key: string; name: string; amount: number; detail: string; category?: SpendingCategory; rest?: boolean }

/** Names the biggest `named` parts and folds the rest into one grey part. */
export function foldParts(
  parts: Omit<Part, 'detail'>[],
  total: number,
  named: number,
  detail?: (part: Omit<Part, 'detail'>) => string,
): Part[] {
  const share = (amount: number) => (total > 0 ? formatPercent(amount / total) : '')
  const describe = detail ?? ((part) => share(part.amount))
  const top = parts.slice(0, named).map((part) => ({ ...part, detail: describe(part) }))
  const rest = parts.slice(named)
  const restAmount = rest.reduce((sum, part) => sum + part.amount, 0)
  if (restAmount <= 0) return top
  return [...top, { key: 'rest', name: messages.overview_parts_more({ count: rest.length }), amount: restAmount, detail: share(restAmount), rest: true }]
}
