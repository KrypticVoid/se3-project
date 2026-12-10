import { lazy, Suspense } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogLoading } from '~/components/ui/DialogLoading'
import type { Connection } from '~/lib/banking/schema'
import * as messages from '~/paraglide/messages.js'

// Downloaded when the dialog first opens: a bank is connected once, not on every visit.
const ConnectFlow = lazy(() => import('./ConnectFlow').then((module) => ({ default: module.ConnectFlow })))

export function ConnectBankDialog({
  open,
  resume,
  onClose,
  onConnected,
}: {
  open: boolean
  /** A pending connection to finish. */
  resume?: Connection
  onClose: () => void
  onConnected: (connection: Connection) => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={messages.banking_connect_title()}
      description={messages.banking_connect_description()}
      size="wide"
    >
      {open && (
        <Suspense fallback={<DialogLoading />}>
          <ConnectFlow resume={resume} onClose={onClose} onConnected={onConnected} />
        </Suspense>
      )}
    </Dialog>
  )
}
