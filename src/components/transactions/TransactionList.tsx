import { Amount } from '~/components/ui/Amount'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { formatDay } from '~/lib/dates'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { DashboardTransaction } from '~/lib/spending/insights'
import { SOURCE_MARKERS, sourceOf } from '~/lib/spending/transaction-filters'

export function TransactionList({ rows, onOpen }: { rows: DashboardTransaction[]; onOpen: (id: string) => void }) {
  return (
    <ul className="divide-y divide-border-light">
      {rows.map((transaction) => {
        const marker = SOURCE_MARKERS[sourceOf(transaction)]?.()
        return (
          <li key={transaction.id}>
            <button
              type="button"
              onClick={() => onOpen(transaction.id)}
              className="flex h-16 w-full items-center gap-3 px-5 text-left transition-colors hover:bg-surface/60 focus-visible:outline-offset-[-3px] sm:px-7"
            >
              <CategoryIcon category={transaction.category} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-ink">{transaction.merchant}</span>
                  <Amount cents={transaction.amount} className="font-medium whitespace-nowrap" />
                </span>
                <span className="mt-0.5 block truncate text-xs text-foreground-muted">
                  {formatDay(transaction.date)} · {CATEGORY_LABELS[transaction.category]}
                  {marker && <> · {marker}</>}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
