import { useState, type FormEvent } from 'react'
import { ApiError } from '~/lib/api'
import { confirmRecoverySaved } from '~/lib/auth-client'
import { parseRecoveryCode } from '~/lib/crypto/keys'
import { errorText } from '~/lib/error-text'
import { m } from '~/paraglide/messages.js'

/** "I kept it": the code someone saved, checked against the account's current one. */
export function KeptCodeForm({ onFresh }: { onFresh: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!parseRecoveryCode(code)) {
      setError(m.welcome_kept_code_error_format())
      return
    }
    setBusy(true)
    setError(null)
    try {
      await confirmRecoverySaved(code)
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'recovery_replaced'
          ? m.welcome_kept_code_error_replaced()
          : errorText(e, m.welcome_error_generic()),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
      <label htmlFor="kept-code" className="text-sm font-medium text-ink">
        {m.recovery_code_label()}
      </label>
      <input
        id="kept-code"
        name="code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={m.auth_recover_code_placeholder()}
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
        {busy ? m.welcome_kept_code_checking() : m.common_continue()}
      </button>
      <button type="button" onClick={onFresh} className="text-sm text-accent-text hover:underline">
        {m.welcome_kept_code_make_fresh()}
      </button>
    </form>
  )
}
