import { useState, useSyncExternalStore } from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { useAuthForm } from '~/hooks/useAuthForm'
import { ApiError } from '~/lib/api'
import { deleteAccountSchema } from '~/lib/auth'
import { confirmRecoverySaved, makeRecoveryCode, recoveryNotice } from '~/lib/auth-client'

/** The new recovery code this device is holding for the signed-in account, until it's confirmed as kept. */
export function useRecoveryCode() {
  return useSyncExternalStore(recoveryNotice.subscribe, recoveryNotice.getSnapshot, recoveryNotice.getServerSnapshot)
}

/**
 * A recovery code, shown once, with ways to keep it. It's the only way back in
 * if the password is forgotten: nobody at ORORA can reset it or read the data.
 * `explain` adds the why, for places that don't say it themselves.
 */
export function RecoveryCodePanel({ code, email, explain = true }: { code: string; email: string; explain?: boolean }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  function download() {
    const text = [
      'ORORA recovery code',
      '',
      `Account: ${email}`,
      `Code:    ${code}`,
      `Made:    ${new Date().toLocaleString()}`,
      '',
      'If you forget your password, choose "Forgot your password?" when you sign in and enter this code.',
      'Keep it somewhere safe and private, like a password manager. Anyone with it and your email can reset your password.',
    ].join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    link.download = 'orora-recovery-code.txt'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="flex flex-col gap-3">
      {explain && (
        <p className="text-sm text-foreground-secondary">
          Your data is locked with your password, and nobody at ORORA can unlock it or reset it for you. If you forget your
          password, this code is the only way back in.
        </p>
      )}
      <p
        className="rounded-control border border-border bg-surface px-3 py-3 text-center font-mono text-[0.9375rem] tracking-wide text-ink select-all [overflow-wrap:anywhere] sm:px-4 sm:text-lg sm:tracking-wider"
        aria-label="Your recovery code"
      >
        {code}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} className="btn btn-secondary px-3 text-sm">
          <Icon name={copied ? 'check' : 'copy'} className="size-4" />
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" onClick={download} className="btn btn-secondary px-3 text-sm">
          <Icon name="download" className="size-4" />
          Download
        </button>
      </div>
      {explain && (
        <p className="text-xs text-foreground-muted">Keep it somewhere safe and private, like a password manager. It won’t be shown again.</p>
      )}
    </div>
  )
}

export type ConfirmOutcome = 'saved' | 'replaced'

/**
 * "I've saved it" for a code on screen: the box, then a server check that
 * it's still the account's current code. A code replaced since (on another
 * device) can't be confirmed: the caller offers a fresh one. Any other failure
 * keeps the code on screen with a way to try again.
 */
export function useConfirmRecovery(code: string, onReplaced: () => void) {
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    if (!saved || busy) return
    setBusy(true)
    setError(null)
    try {
      await confirmRecoverySaved(code)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'recovery_replaced') {
        recoveryNotice.dismiss()
        onReplaced()
        return
      }
      setError(e instanceof Error && e.message ? e.message : 'That didn’t go through. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return { saved, setSaved, busy, error, confirm }
}

/** The "I've saved it somewhere safe" box. */
export function SavedCheckbox({ checked, onChange, disabled }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[0.9375rem] text-ink">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 accent-[var(--color-accent)]"
      />
      I’ve saved it somewhere safe
    </label>
  )
}

/**
 * Asks for the password, then makes a new recovery code (the old one stops
 * working). The new code appears wherever this device shows one: the welcome,
 * or RecoveryCodeDialog. `inDialog` lays it out in a Dialog's body and footer.
 */
export function NewRecoveryCodeForm({
  inDialog = false,
  onDone,
  onCancel,
  intro = 'Your old recovery code will stop working. Enter your password to make a new one.',
  cancelLabel = 'Cancel',
}: {
  inDialog?: boolean
  onDone?: () => void
  onCancel?: () => void
  intro?: string
  cancelLabel?: string
}) {
  const { formProps, errorFor, formError, pending } = useAuthForm(deleteAccountSchema, async ({ password }) => {
    await makeRecoveryCode(password)
    onDone?.()
  })
  const fields = (
    <div className="flex flex-col gap-4">
      <FormAlert message={formError} />
      {intro && <p className="text-sm text-foreground-secondary">{intro}</p>}
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">Your password</legend>
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          revealable
          required
          error={errorFor('password')}
          data-autofocus
        />
      </fieldset>
    </div>
  )
  const actions = (
    <>
      {onCancel && (
        <button type="button" onClick={onCancel} className="btn btn-ghost px-4">
          {cancelLabel}
        </button>
      )}
      <button type="submit" aria-disabled={pending} className={`btn btn-primary px-5 ${inDialog ? '' : 'w-full py-3'}`}>
        {pending ? 'Making a new code…' : 'Make a new code'}
      </button>
    </>
  )
  if (inDialog) {
    return (
      <form {...formProps} className="flex min-h-0 flex-1 flex-col">
        <DialogBody>{fields}</DialogBody>
        <DialogFooter>{actions}</DialogFooter>
      </form>
    )
  }
  return (
    <form {...formProps} className="flex flex-col gap-5">
      {fields}
      <div className="flex flex-col-reverse gap-2">{actions}</div>
    </form>
  )
}

/**
 * Shown on the dashboard after a password reset, a new code from Profile, or
 * a sign-in that renewed an unconfirmed code: it stays until the person
 * confirms they kept the code, because without it a forgotten password means
 * losing the data. (New accounts see their code on the welcome page instead.)
 */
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

function ConfirmInDialog({ code, email, onReplaced }: { code: string; email: string; onReplaced: () => void }) {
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
          {busy ? 'Saving…' : error ? 'Try again' : 'Continue'}
        </button>
      </DialogFooter>
    </>
  )
}
