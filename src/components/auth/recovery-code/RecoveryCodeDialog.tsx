import { useState } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { useRecoveryCode } from '~/hooks/useRecoveryCode'
import * as messages from '~/paraglide/messages.js'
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
      title={code ? messages.recovery_code_save_title() : messages.recovery_code_make_title()}
    >
      {code ? (
        <ConfirmInDialog key={code} code={code} email={email} onReplaced={() => setRenewing(true)} />
      ) : (
        renewing && (
          <NewRecoveryCodeForm
            inDialog
            intro={messages.recovery_code_replaced_intro()}
            onDone={() => setRenewing(false)}
            onCancel={() => setRenewing(false)}
            cancelLabel={messages.recovery_code_later()}
          />
        )
      )}
    </Dialog>
  )
}
