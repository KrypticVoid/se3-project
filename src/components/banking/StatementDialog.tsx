import { lazy, Suspense } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogLoading } from '~/components/ui/DialogLoading'
import type { Dashboard } from '~/lib/spending/insights'
import type { Statement } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

// Downloaded when the dialog first opens: most visits never upload a statement.
const StatementFlow = lazy(() => import('./statement/StatementFlow').then((module) => ({ default: module.StatementFlow })))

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
      title={messages.banking_statement_dialog_title()}
      description={messages.banking_statement_dialog_description()}
      size="wide"
    >
      {open && (
        <Suspense fallback={<DialogLoading />}>
          <StatementFlow dashboard={dashboard} onClose={onClose} onImported={onImported} />
        </Suspense>
      )}
    </Dialog>
  )
}
