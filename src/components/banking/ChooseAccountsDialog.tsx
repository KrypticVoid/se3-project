import { Dialog } from '~/components/ui/Dialog'
import type { Connection } from '~/lib/banking/schema'
import type { Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { ChooseAccountsForm } from './ChooseAccountsForm'

/** Which of a bank's accounts ORORA syncs; unticking every account offers removing the bank instead. */
export function ChooseAccountsDialog({
  open,
  connection,
  initiallyOff,
  goals,
  onClose,
  onSaved,
  onRemoveBank,
}: {
  open: boolean
  connection: Connection | null
  /** An account to start unticked: the one the customer came to stop syncing. */
  initiallyOff?: string
  goals: Goal[]
  onClose: () => void
  onSaved: (connection: Connection, turnedOff: string[]) => void
  /** Removes the whole bank instead, once confirmed here. */
  onRemoveBank: () => Promise<void>
}) {
  return (
    <Dialog
      open={open && connection !== null}
      onClose={onClose}
      title={connection ? messages.banking_choose_accounts_title({ bank: connection.institutionName }) : messages.banking_choose_accounts_title_fallback()}
      description={messages.banking_choose_accounts_description()}
    >
      {open && connection && (
        <ChooseAccountsForm
          key={`${connection.id}:${initiallyOff ?? ''}`}
          connection={connection}
          initiallyOff={initiallyOff}
          goals={goals}
          onClose={onClose}
          onSaved={onSaved}
          onRemoveBank={onRemoveBank}
        />
      )}
    </Dialog>
  )
}
