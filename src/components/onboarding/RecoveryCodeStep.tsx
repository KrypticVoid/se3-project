import { RecoveryCodePanel } from '~/components/auth/recovery-code/RecoveryCodePanel'
import { SavedCheckbox } from '~/components/auth/recovery-code/SavedCheckbox'
import { FormAlert } from '~/components/ui/FormAlert'
import { useConfirmRecovery } from '~/hooks/useConfirmRecovery'
import { RECOVERY_STEP_TITLE } from './recovery-step-title'
import { StepHeading } from './StepHeading'

/** Step 1 with the code on screen: keep it, tick that it's kept, and the server notes it. */
export function RecoveryCodeStep({ line, code, email, onReplaced }: { line: string | null; code: string; email: string; onReplaced: () => void }) {
  const { saved, setSaved, busy, error, confirm } = useConfirmRecovery(code, onReplaced)
  return (
    <div>
      <StepHeading line={line} title={RECOVERY_STEP_TITLE} illustration="padlock">
        Your data is locked with your password, and nobody at ORORA can reset it. If you ever forget it, this code is the only
        way back in.
      </StepHeading>
      <div className="mt-6">
        <RecoveryCodePanel code={code} email={email} explain={false} />
        <p className="mt-3 text-xs text-foreground-muted">Keep it somewhere private, like a password manager. It won’t be shown again.</p>
      </div>
      <div className="mt-5 flex flex-col gap-3">
        <SavedCheckbox checked={saved} onChange={setSaved} disabled={busy} />
        <FormAlert message={error} />
        <button type="button" disabled={!saved || busy} onClick={() => void confirm()} className="btn btn-primary w-full px-5 py-3">
          {busy ? 'Saving…' : error ? 'Try again' : 'Continue'}
        </button>
      </div>
    </div>
  )
}
