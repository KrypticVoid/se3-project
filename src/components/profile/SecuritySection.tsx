import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { NewRecoveryCodeForm } from '~/components/auth/recovery-code/NewRecoveryCodeForm'
import { Dialog } from '~/components/ui/Dialog'
import { Icon } from '~/components/ui/Icon'
import { useAuth } from '~/hooks/useAuth'
import { useRecoveryCode } from '~/hooks/useRecoveryCode'
import { useSignedInDevices } from '~/hooks/useSignedInDevices'
import { useToast } from '~/hooks/useToast'
import type { User } from '~/lib/auth'
import { signOutOtherSessions } from '~/lib/auth-client'
import { errorText } from '~/lib/error-text'
import { ChangePasswordForm } from './ChangePasswordForm'
import { DemoNote } from './DemoNote'
import { devicesText } from './devices-text'
import { ProfileSection } from './ProfileSection'
import { SecurityRow } from './SecurityRow'

export function SecuritySection({ user, className }: { user: User; className?: string }) {
  const { notify } = useToast()
  const auth = useAuth()
  const navigate = useNavigate()
  const [changing, setChanging] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const { devices, refresh } = useSignedInDevices()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A code still on screen in RecoveryCodeDialog isn't "unsaved" here.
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
    <ProfileSection id="security-title" title="Sign-in & security" className={className}>
      <ul className="mt-2 divide-y divide-border-light text-sm">
        <SecurityRow title="Password" detail="Use at least 8 characters.">
          <button type="button" onClick={() => setChanging(true)} disabled={user.demo} className="btn btn-secondary shrink-0 px-3 text-sm">
            <Icon name="key" className="size-4" />
            Change
          </button>
        </SecurityRow>
        {/* A code shown but never confirmed may be nowhere: say so, and offer a new one. */}
        <SecurityRow title="Recovery code" detail={unsaved ? 'Not saved yet. Without it, a forgotten password means losing your data.' : 'Resets your password if you forget it.'}>
          <button
            type="button"
            onClick={() => setRenewing(true)}
            disabled={user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            <Icon name="refresh" className="size-4" />
            {unsaved ? 'Make a new one' : 'New code'}
          </button>
        </SecurityRow>
        <SecurityRow title="Signed-in devices" detail={devicesText(devices)}>
          <button
            type="button"
            onClick={() => void signOutOthers()}
            disabled={busy || devices === 1 || user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            {busy ? 'Signing out…' : 'Sign out others'}
          </button>
        </SecurityRow>
        <SecurityRow title="This device">
          <button
            type="button"
            onClick={() => void auth.logout().then(() => navigate({ to: '/', replace: true }))}
            className="btn btn-ghost shrink-0 px-3 text-sm"
          >
            <Icon name="logout" className="size-4" />
            Sign out
          </button>
        </SecurityRow>
      </ul>
      {user.demo && <DemoNote />}
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}
      <Dialog open={changing} onClose={() => setChanging(false)} title="Change your password">
        {changing && <ChangePasswordForm user={user} onDone={() => setChanging(false)} />}
      </Dialog>
      <Dialog open={renewing} onClose={() => setRenewing(false)} title="New recovery code">
        {renewing && <NewRecoveryCodeForm inDialog onDone={() => setRenewing(false)} onCancel={() => setRenewing(false)} />}
      </Dialog>
    </ProfileSection>
  )
}
