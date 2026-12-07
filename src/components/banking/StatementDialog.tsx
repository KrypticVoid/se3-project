import { Dialog } from '~/components/ui/Dialog'
import type { Dashboard } from '~/lib/spending/insights'
import type { Statement } from '~/lib/spending/schema'
import { StatementFlow } from './statement/StatementFlow'

export function StatementDialog({
  open,
  dashboard,
  onClose,
  onImported,
}: {
  open: boolean
  dashboard: Dashboard
  onClose: () => void
  /** After a statement is saved and the dialog has closed. */
  onImported?: (statement: Statement) => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload a statement"
      description="Import transactions from a CSV, OFX or PDF statement. You review everything before it’s saved."
      size="wide"
    >
      {open && <StatementFlow dashboard={dashboard} onClose={onClose} onImported={onImported} />}
    </Dialog>
  )
}
