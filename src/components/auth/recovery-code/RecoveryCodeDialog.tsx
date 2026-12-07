import { useState } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { useRecoveryCode } from '~/hooks/useRecoveryCode'
import { ConfirmInDialog } from './ConfirmInDialog'
import { NewRecoveryCodeForm } from './NewRecoveryCodeForm'

/** A new code to confirm, shown until it's kept, since without it a forgotten password loses the data. */
export function RecoveryCodeDialog({ email }: { email: string }) {
  const code = useRecoveryCode()
  // The code on screen was replaced on another device: offer a fresh one here.
  const [renewing, setRenewing] = useState(false)
  return (
    <Dialog
      open={code !== null || renewing}
      onClose={() => setRenewing(false)}
      dismissible={false}
      title={code ? 'Save your recovery code' : 'Make a new recovery code'}
    >
      {code ? (
        <ConfirmInDialog key={code} code={code} email={email} onReplaced={() => setRenewing(true)} />
      ) : (
        renewing && (
          <NewRecoveryCodeForm
            inDialog
            intro="A newer recovery code was made on another device, so the one shown here no longer works. Enter your password to make a fresh one."
            onDone={() => setRenewing(false)}
            onCancel={() => setRenewing(false)}
            cancelLabel="Later"
          />
        )
      )}
    </Dialog>
  )
}
