import { useState, type FormEvent } from 'react'
import { ApiError } from '~/lib/api'
import { confirmRecoverySaved } from '~/lib/auth-client'
import { parseRecoveryCode } from '~/lib/crypto/keys'

/** "I kept it": the code someone saved, checked against the account's current one. */
export function KeptCodeForm({ onFresh }: { onFresh: () => void }) {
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
