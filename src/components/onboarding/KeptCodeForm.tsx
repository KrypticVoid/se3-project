import { useState, type FormEvent } from 'react'
import { ApiError } from '~/lib/api'
import { confirmRecoverySaved } from '~/lib/auth-client'
import { parseRecoveryCode } from '~/lib/crypto/keys'
import { errorText } from '~/lib/error-text'
import * as messages from '~/paraglide/messages.js'

/** "I kept it": the code someone saved, checked against the account's current one. */
export function KeptCodeForm({ onFresh }: { onFresh: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!parseRecoveryCode(code)) {
      setError(messages.welcome_kept_code_error_format())
      return
    }
    setBusy(true)
    setError(null)
    try {
      await confirmRecoverySaved(code)
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.code === 'recovery_replaced'
          ? messages.welcome_kept_code_error_replaced()
          : errorText(failure, messages.welcome_error_generic()),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3">
      <label htmlFor="kept-code" className="text-sm font-medium text-ink">
        {messages.recovery_code_label()}
      </label>
      <input
        id="kept-code"
        name="code"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={messages.auth_recover_code_placeholder()}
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
        {busy ? messages.welcome_kept_code_checking() : messages.common_continue()}
      </button>
      <button type="button" onClick={onFresh} className="text-sm text-accent-text hover:underline">
        {messages.welcome_kept_code_make_fresh()}
      </button>
    </form>
  )
}
