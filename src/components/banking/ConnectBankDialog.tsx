import { Dialog } from '~/components/ui/Dialog'
import type { Connection } from '~/lib/banking/schema'
import { m } from '~/paraglide/messages.js'
import { ConnectFlow } from './ConnectFlow'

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
      title={m.banking_connect_title()}
      description={m.banking_connect_description()}
      size="wide"
    >
      {open && <ConnectFlow resume={resume} onClose={onClose} onConnected={onConnected} />}
    </Dialog>
  )
}
