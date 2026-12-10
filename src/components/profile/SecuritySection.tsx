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
import * as messages from '~/paraglide/messages.js'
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
        message: ended ? messages.profile_security_others_signed_out({ count: ended }) : messages.profile_security_no_others(),
      })
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
      // The server's count, not a guess: another device may have signed in meanwhile.
      refresh()
    }
  }

  return (
    <ProfileSection id="security-title" title={messages.profile_security_title()} className={className}>
      <ul className="mt-2 divide-y divide-border-light text-sm">
        <SecurityRow title={messages.profile_security_password_title()} detail={messages.profile_security_password_detail()}>
          <button type="button" onClick={() => setChanging(true)} disabled={user.demo} className="btn btn-secondary shrink-0 px-3 text-sm">
            <Icon name="key" className="size-4" />
            {messages.profile_security_password_change()}
          </button>
        </SecurityRow>
        {/* A code shown but never confirmed may be nowhere: say so, and offer a new one. */}
        <SecurityRow
          title={messages.profile_security_recovery_title()}
          detail={unsaved ? messages.profile_security_recovery_unsaved() : messages.profile_security_recovery_detail()}
        >
          <button
            type="button"
            onClick={() => setRenewing(true)}
            disabled={user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            <Icon name="refresh" className="size-4" />
            {unsaved ? messages.profile_security_recovery_make() : messages.profile_security_recovery_new()}
          </button>
        </SecurityRow>
        <SecurityRow title={messages.profile_security_devices_title()} detail={devicesText(devices)}>
          <button
            type="button"
            onClick={() => void signOutOthers()}
            disabled={busy || devices === 1 || user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            {busy ? messages.profile_security_devices_pending() : messages.profile_security_devices_sign_out()}
          </button>
        </SecurityRow>
        <SecurityRow title={messages.profile_security_this_device()}>
          <button
            type="button"
            onClick={() => void auth.logout().then(() => navigate({ to: '/', replace: true }))}
            className="btn btn-ghost shrink-0 px-3 text-sm"
          >
            <Icon name="logout" className="size-4" />
            {messages.common_sign_out()}
          </button>
        </SecurityRow>
      </ul>
      {user.demo && <DemoNote />}
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}
      <Dialog open={changing} onClose={() => setChanging(false)} title={messages.profile_password_title()}>
        {changing && <ChangePasswordForm user={user} onDone={() => setChanging(false)} />}
      </Dialog>
      <Dialog open={renewing} onClose={() => setRenewing(false)} title={messages.profile_security_recovery_dialog_title()}>
        {renewing && <NewRecoveryCodeForm inDialog onDone={() => setRenewing(false)} onCancel={() => setRenewing(false)} />}
      </Dialog>
    </ProfileSection>
  )
}
