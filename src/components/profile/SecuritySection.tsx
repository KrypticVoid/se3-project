import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { NewRecoveryCodeForm, useRecoveryCode } from '~/components/auth/RecoveryCode'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { useToast } from '~/components/ui/Toast'
import { useAuth } from '~/hooks/useAuth'
import { useAuthForm } from '~/hooks/useAuthForm'
import { passwordChangeFormSchema, type User } from '~/lib/auth'
import { changePassword, signOutOtherSessions } from '~/lib/auth-client'
import { useSignedInDevices } from './hooks'
import { DemoNote, Section } from './parts'
import { devicesText, errorText } from './views'

function Row({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-ink">{title}</p>
        {detail && <p className="text-foreground-secondary">{detail}</p>}
      </div>
      {children}
    </li>
  )
}

/** Password, recovery code, the devices signed in, and signing out here. */
export function SecuritySection({ user, className }: { user: User; className?: string }) {
  const { notify } = useToast()
  const auth = useAuth()
  const navigate = useNavigate()
  const [changing, setChanging] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const { devices, refresh } = useSignedInDevices()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The new code itself shows in RecoveryCodeDialog until confirmed; while it's on screen it isn't "unsaved" here.
  const shownCode = useRecoveryCode()
  const unsaved = user.setup?.recoverySaved === false && shownCode === null

  async function signOutOthers() {
    setBusy(true)
    setError(null)
    try {
      const ended = await signOutOtherSessions()
      notify({
        message: ended
          ? `The other ${ended === 1 ? 'device was' : `${ended} devices were`} signed out at once`
          : 'No other devices were signed in',
      })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      // The server's count, not a guess: another device may have signed in meanwhile.
      refresh()
    }
  }

  return (
    <Section id="security-title" title="Sign-in & security" className={className}>
      <ul className="mt-2 divide-y divide-border-light text-sm">
        <Row title="Password" detail="Use at least 8 characters.">
          <button type="button" onClick={() => setChanging(true)} disabled={user.demo} className="btn btn-secondary shrink-0 px-3 text-sm">
            <Icon name="key" className="size-4" />
            Change
          </button>
        </Row>
        {/* A code that was shown but never confirmed (the page closed) may be nowhere: say so, and offer a new one. */}
        <Row title="Recovery code" detail={unsaved ? 'Not saved yet. Without it, a forgotten password means losing your data.' : 'Resets your password if you forget it.'}>
          <button
            type="button"
            onClick={() => setRenewing(true)}
            disabled={user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            <Icon name="refresh" className="size-4" />
            {unsaved ? 'Make a new one' : 'New code'}
          </button>
        </Row>
        <Row title="Signed-in devices" detail={devicesText(devices)}>
          <button
            type="button"
            onClick={() => void signOutOthers()}
            disabled={busy || devices === 1 || user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            {busy ? 'Signing out…' : 'Sign out others'}
          </button>
        </Row>
        <Row title="This device">
          <button
            type="button"
            onClick={() => void auth.logout().then(() => navigate({ to: '/', replace: true }))}
            className="btn btn-ghost shrink-0 px-3 text-sm"
          >
            <Icon name="logout" className="size-4" />
            Sign out
          </button>
        </Row>
      </ul>
      {user.demo && <DemoNote />}
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}
      <Dialog open={changing} onClose={() => setChanging(false)} title="Change your password">
        {changing && <ChangePasswordForm onDone={() => setChanging(false)} />}
      </Dialog>
      <Dialog open={renewing} onClose={() => setRenewing(false)} title="New recovery code">
        {renewing && <NewRecoveryCodeForm inDialog onDone={() => setRenewing(false)} onCancel={() => setRenewing(false)} />}
      </Dialog>
    </Section>
  )
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const { notify } = useToast()
  const { formProps, errorFor, formError, pending } = useAuthForm(
    passwordChangeFormSchema,
    async ({ currentPassword, newPassword }) => {
      const ended = await changePassword({ currentPassword, newPassword })
      onDone()
      notify({
        message: ended
          ? `Password changed. ${ended} other ${ended === 1 ? 'device was' : 'devices were'} signed out.`
          : 'Password changed',
      })
    },
    { linked: { newPassword: ['confirmPassword'] } },
  )
  return (
    <form {...formProps} className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
            <legend className="sr-only">Your current and new password</legend>
            <Field
              id="currentPassword"
              label="Current password"
              type="password"
              autoComplete="current-password"
              required
              error={errorFor('currentPassword')}
              data-autofocus
            />
            <Field
              id="newPassword"
              label="New password"
              type="password"
              autoComplete="new-password"
              revealable
              required
              hint="8 or more characters. A short phrase is easiest to remember."
              error={errorFor('newPassword')}
            />
            <Field id="confirmPassword" label="Retype new password" type="password" autoComplete="new-password" required error={errorFor('confirmPassword')} />
          </fieldset>
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" aria-disabled={pending} className="btn btn-primary px-5">
          {pending ? 'Saving…' : 'Change password'}
        </button>
      </DialogFooter>
    </form>
  )
}
