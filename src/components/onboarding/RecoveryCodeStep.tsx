import { RecoveryCodePanel } from '~/components/auth/recovery-code/RecoveryCodePanel'
import { SavedCheckbox } from '~/components/auth/recovery-code/SavedCheckbox'
import { FormAlert } from '~/components/ui/FormAlert'
import { useConfirmRecovery } from '~/hooks/useConfirmRecovery'
import * as messages from '~/paraglide/messages.js'
import { StepHeading } from './StepHeading'

/** Step 1 with the code on screen: keep it, tick that it's kept, and the server notes it. */
export function RecoveryCodeStep({ line, code, email, onReplaced }: { line: string | null; code: string; email: string; onReplaced: () => void }) {
  const { saved, setSaved, busy, error, confirm } = useConfirmRecovery(code, onReplaced)
  return (
    <div>
      <StepHeading line={line} title={messages.welcome_recovery_title()} illustration="padlock">
        {messages.welcome_recovery_show_body()}
      </StepHeading>
      <div className="mt-6">
        <RecoveryCodePanel code={code} email={email} explain={false} />
        <p className="mt-3 text-xs text-foreground-muted">{messages.welcome_recovery_show_keep()}</p>
      </div>
      <div className="mt-5 flex flex-col gap-3">
        <SavedCheckbox checked={saved} onChange={setSaved} disabled={busy} />
        <FormAlert message={error} />
        <button type="button" disabled={!saved || busy} onClick={() => void confirm()} className="btn btn-primary w-full px-5 py-3">
          {busy ? messages.common_saving() : error ? messages.common_try_again() : messages.common_continue()}
        </button>
      </div>
    </div>
  )
}
