import { useState, type FormEvent } from 'react'
import { NewRecoveryCodeForm, RecoveryCodePanel, SavedCheckbox, useConfirmRecovery } from '~/components/auth/RecoveryCode'
import FormAlert from '~/components/ui/FormAlert'
import { ApiError } from '~/lib/api'
import { confirmRecoverySaved } from '~/lib/auth-client'
import { parseRecoveryCode } from '~/lib/crypto/keys'
import { StepHeading } from './parts'

const TITLE = 'Keep a way back in'

/**
 * Step 1, with the code on screen: copy or download it, tick that it's kept,
 * and the server notes it. Continue stays on this step until that's done.
 */
export function RecoveryCodeStep({ line, code, email, onReplaced }: { line: string | null; code: string; email: string; onReplaced: () => void }) {
  const { saved, setSaved, busy, error, confirm } = useConfirmRecovery(code, onReplaced)
  return (
    <div>
      <StepHeading line={line} title={TITLE} illustration="padlock">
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

/**
 * Step 1 without the code: it was only ever kept in memory, and this page
 * reloaded, or the tab closed, or this is another device. The password makes
 * a fresh one, which then shows as above.
 */
export function RenewCodeStep({ line, replaced }: { line: string | null; replaced: boolean }) {
  // Someone who wrote the code down but never got the confirm through keeps that
  // code: they type it in. Only if they don't have it does the password make a new one.
  const [way, setWay] = useState<'kept' | 'fresh'>(replaced ? 'fresh' : 'kept')
  return (
    <div>
      <StepHeading line={line} title={TITLE} illustration="padlock">
        {replaced
          ? 'A newer recovery code was made on another device, so the one shown here no longer works. Enter your password to make a fresh one.'
          : way === 'kept'
            ? 'For your safety, your recovery code is shown only once. If you saved it, type it in so we know it’s kept.'
            : 'Enter your password to make a fresh recovery code. The old one will stop working.'}
      </StepHeading>
      <div className="mt-6">
        {way === 'kept' && !replaced ? (
          <KeptCodeForm onFresh={() => setWay('fresh')} />
        ) : (
          <>
            <NewRecoveryCodeForm intro="" />
            {!replaced && (
              <button type="button" onClick={() => setWay('kept')} className="mt-4 text-sm text-accent-text hover:underline">
                I have my code after all
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** "I kept it": the code someone saved, checked against the account's current one. */
function KeptCodeForm({ onFresh }: { onFresh: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!parseRecoveryCode(code)) {
      setError('That doesn’t look like a recovery code. It’s six groups of four letters and numbers.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await confirmRecoverySaved(code)
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'recovery_replaced'
          ? 'That isn’t this account’s current code. Make a fresh one instead.'
          : e instanceof Error && e.message
            ? e.message
            : 'That didn’t go through. Please try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
      <label htmlFor="kept-code" className="text-sm font-medium text-ink">
        Your recovery code
      </label>
      <input
        id="kept-code"
        name="code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'kept-code-error' : undefined}
        className="field-input font-mono tracking-wide"
      />
      {error && (
        <p id="kept-code-error" role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary w-full px-5 py-3">
        {busy ? 'Checking…' : 'Continue'}
      </button>
      <button type="button" onClick={onFresh} className="text-sm text-accent-text hover:underline">
        I don’t have it: make a fresh one with my password
      </button>
    </form>
  )
}
