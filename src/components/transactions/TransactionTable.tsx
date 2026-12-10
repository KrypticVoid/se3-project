import { Amount } from '~/components/ui/Amount'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { Icon } from '~/components/ui/Icon'
import { useDashboard } from '~/hooks/useDashboard'
import { formatDay, formatWeekday } from '~/lib/dates'
import { accountLabel } from '~/lib/spending/accounts'
import type { DashboardTransaction } from '~/lib/spending/insights'
import { SOURCE_MARKERS, sourceOf, type SortDir, type SortKey } from '~/lib/spending/transaction-filters'
import * as messages from '~/paraglide/messages.js'
import { CategoryPicker } from './CategoryPicker'
import { showDescription } from './show-description'
import { SortHeader } from './SortHeader'

export function TransactionTable({
  rows,
  sort,
  dir,
  onSort,
  onOpen,
}: {
  rows: DashboardTransaction[]
  sort: SortKey
  dir: SortDir
  onSort: (key: SortKey) => void
  onOpen: (id: string) => void
}) {
  const { accounts } = useDashboard()
  return (
    <table className="w-full table-fixed text-sm [&_tr>*:first-child]:pl-4 sm:[&_tr>*:first-child]:pl-6 lg:[&_tr>*:first-child]:pl-9 [&_tr>*:last-child]:pr-4 sm:[&_tr>*:last-child]:pr-6 lg:[&_tr>*:last-child]:pr-9">
      <thead className="sticky top-0 z-10 bg-page text-left text-xs text-foreground-secondary">
        <tr className="h-11 border-b border-border-light">
          <SortHeader label={messages.transactions_column_date()} column="date" sort={sort} dir={dir} onSort={onSort} className="w-32 lg:w-40" />
          <SortHeader label={messages.transactions_column_merchant()} column="merchant" sort={sort} dir={dir} onSort={onSort} />
          <th scope="col" className="w-44 px-3 font-semibold">
            {messages.transactions_column_category()}
          </th>
          <th scope="col" className="hidden w-44 px-3 font-semibold xl:table-cell">
            {messages.transactions_column_account()}
          </th>
          <SortHeader label={messages.transactions_column_amount()} column="amount" sort={sort} dir={dir} onSort={onSort} align="right" className="w-36" />
          <th scope="col" className="w-14 px-2 lg:w-20">
            <span className="sr-only">{messages.transactions_column_details()}</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border-light">
        {rows.map((transaction) => {
          const marker = SOURCE_MARKERS[sourceOf(transaction)]?.()
          const details = messages.transactions_row_details_label({ merchant: transaction.merchant, date: formatDay(transaction.date) })
          return (
            // Not one big click target: the category is a control of its own.
            <tr key={transaction.id} className="h-13.5 hover:bg-surface/60">
              <td className="num truncate px-3 whitespace-nowrap text-foreground-secondary">{formatWeekday(transaction.date)}</td>
              <td className="px-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <CategoryIcon category={transaction.category} className="size-8" />
                  <p className="min-w-0 truncate">
                    <button
                      type="button"
                      onClick={() => onOpen(transaction.id)}
                      aria-label={details}
                      className="rounded-sm font-medium text-ink underline-offset-2 hover:underline"
                    >
                      {transaction.merchant}
                    </button>
                    {showDescription(transaction) && <span className="text-foreground-muted"> · {transaction.description}</span>}
                    {marker && <span className="text-foreground-muted"> · {marker}</span>}
                  </p>
                </div>
              </td>
              <td className="px-3">
                <CategoryPicker transaction={transaction} />
              </td>
              <td className="hidden truncate px-3 text-foreground-secondary xl:table-cell">{accountLabel(transaction.accountId, accounts)}</td>
              <td className="w-36 px-3 text-right">
                <Amount cents={transaction.amount} className="font-medium whitespace-nowrap" />
              </td>
              <td className="w-12 px-2 text-right">
                {/* The merchant button is the keyboard way in; this is the same thing for the pointer. */}
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={() => onOpen(transaction.id)}
                  className="btn btn-ghost size-8 min-h-8 p-0 text-foreground-muted"
                  title={messages.transactions_row_details_title()}
                >
                  <Icon name="chevron-right" className="size-4" />
                </button>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
