import { Dialog } from '~/components/ui/Dialog'
import { formatDayYear } from '~/lib/dates'
import type { DashboardTransaction } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import { SheetContent } from './SheetContent'

/** One transaction as one story; a phone shows it as a sheet from the bottom of the screen. */
export function TransactionSheet({
  transaction,
  onClose,
  onRemoved,
}: {
  transaction: DashboardTransaction | null
  onClose: () => void
  /** Called as the sheet closes after a removal: the row is gone, so put focus somewhere sensible. */
  onRemoved: () => void
}) {
  return (
    <Dialog
      open={transaction !== null}
      onClose={onClose}
      title={transaction?.merchant ?? messages.transactions_sheet_title_fallback()}
      description={transaction ? formatDayYear(transaction.date) : undefined}
    >
      {transaction && <SheetContent key={transaction.id} transaction={transaction} onClose={onClose} onRemoved={onRemoved} />}
    </Dialog>
  )
}
