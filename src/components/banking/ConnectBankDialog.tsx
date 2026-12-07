import { Dialog } from '~/components/ui/Dialog'
import type { Connection } from '~/lib/banking/schema'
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
      title="Connect a bank"
      description="Bring your accounts into ORORA with read-only access."
      size="wide"
    >
      {open && <ConnectFlow resume={resume} onClose={onClose} onConnected={onConnected} />}
    </Dialog>
  )
}
