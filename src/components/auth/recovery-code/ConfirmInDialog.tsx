import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { FormAlert } from '~/components/ui/FormAlert'
import { useConfirmRecovery } from '~/hooks/useConfirmRecovery'
import { m } from '~/paraglide/messages.js'
import { RecoveryCodePanel } from './RecoveryCodePanel'
import { SavedCheckbox } from './SavedCheckbox'

export function ConfirmInDialog({ code, email, onReplaced }: { code: string; email: string; onReplaced: () => void }) {
  const { saved, setSaved, busy, error, confirm } = useConfirmRecovery(code, onReplaced)
  return (
    <>
      <DialogBody>
        <div className="flex flex-col gap-4">
          <RecoveryCodePanel code={code} email={email} />
          <SavedCheckbox checked={saved} onChange={setSaved} disabled={busy} />
          <FormAlert message={error} />
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" disabled={!saved || busy} onClick={() => void confirm()} className="btn btn-primary px-5">
          {busy ? m.common_saving() : error ? m.common_try_again() : m.common_continue()}
        </button>
      </DialogFooter>
    </>
  )
}
