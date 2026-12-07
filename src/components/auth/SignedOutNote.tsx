import { useSyncExternalStore } from 'react'
import { Icon } from '~/components/ui/Icon'
import type { SignOutReason } from '~/lib/auth'
import { signedOutNotice } from '~/lib/auth-client'

// Signing out here never shows a note, so 'signed_out' is only a fallback.
const SIGN_OUT_TEXT: Record<SignOutReason, string> = {
  signed_out_elsewhere: 'You were signed out here from another device. Your data stays encrypted. Sign in to carry on.',
  password_changed: 'Your password was changed on another device, so this one was signed out. Sign in with the new password.',
  password_reset: 'Your password was reset with your recovery code, so every device was signed out. Sign in with the new password.',
  account_closed: 'This account was closed on another device, and what it kept here has been cleared.',
  signed_out: 'You’re signed out. Sign in to carry on.',
  expired: 'Your session ended. Sign in again to carry on.',
  inactive: 'You were signed out after 15 minutes without activity. Your data stays encrypted. Sign in to carry on.',
}

/** A quiet, dismissible line when this device was signed out from elsewhere; informational, not an error. */
export function SignedOutNote() {
  const reason = useSyncExternalStore(signedOutNotice.subscribe, signedOutNotice.getSnapshot, signedOutNotice.getServerSnapshot)
  return (
    <div role="status" aria-live="polite">
      {reason && (
        <div className="mb-8 flex items-start gap-3 rounded-control bg-surface py-3 pr-2 pl-4 text-sm text-foreground-secondary animate-fade-up">
          <Icon name="lock" className="mt-0.5 size-4 shrink-0 text-success" />
          <p className="min-w-0 flex-1">{SIGN_OUT_TEXT[reason]}</p>
          <button
            type="button"
            onClick={signedOutNotice.dismiss}
            aria-label="Dismiss"
            className="btn btn-ghost -my-1 size-7 min-h-7 shrink-0 p-0"
          >
            <Icon name="close" className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
