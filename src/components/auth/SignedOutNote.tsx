import { useSyncExternalStore } from 'react'
import { Icon } from '~/components/ui/Icon'
import type { SignOutReason } from '~/lib/auth'
import { signedOutNotice } from '~/lib/auth-client'
import { m } from '~/paraglide/messages.js'

// Signing out here never shows a note, so 'signed_out' is only a fallback.
const SIGN_OUT_TEXT: Record<SignOutReason, () => string> = {
  signed_out_elsewhere: m.auth_signed_out_elsewhere,
  password_changed: m.auth_signed_out_password_changed,
  password_reset: m.auth_signed_out_password_reset,
  account_closed: m.auth_signed_out_account_closed,
  signed_out: m.auth_signed_out_default,
  expired: m.auth_signed_out_expired,
  inactive: m.auth_signed_out_inactive,
}

/** A quiet, dismissible line when this device was signed out from elsewhere; informational, not an error. */
export function SignedOutNote() {
  const reason = useSyncExternalStore(signedOutNotice.subscribe, signedOutNotice.getSnapshot, signedOutNotice.getServerSnapshot)
  return (
    <div role="status" aria-live="polite">
      {reason && (
        <div className="mb-8 flex items-start gap-3 rounded-control bg-surface py-3 pr-2 pl-4 text-sm text-foreground-secondary animate-fade-up">
          <Icon name="lock" className="mt-0.5 size-4 shrink-0 text-success" />
          <p className="min-w-0 flex-1">{SIGN_OUT_TEXT[reason]()}</p>
          <button
            type="button"
            onClick={signedOutNotice.dismiss}
            aria-label={m.common_dismiss()}
            className="btn btn-ghost -my-1 size-7 min-h-7 shrink-0 p-0"
          >
            <Icon name="close" className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
