import { useState } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'
import { DeleteAccountForm } from './DeleteAccountForm'
import { DemoNote } from './DemoNote'
import { ProfileSection } from './ProfileSection'

export function CloseAccountSection({ user, className }: { user: User; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <ProfileSection id="close-title" title={messages.profile_close_title()} className={className}>
      <p className="mt-1 text-sm text-foreground-secondary">{messages.profile_close_body()}</p>
      <button type="button" onClick={() => setOpen(true)} disabled={user.demo} className="btn btn-danger mt-3 px-4 text-sm">
        {messages.profile_close_open()}
      </button>
      {user.demo && <DemoNote />}
      <Dialog open={open} onClose={() => setOpen(false)} title={messages.profile_close_dialog_title()} description={messages.profile_close_dialog_description()}>
        {open && <DeleteAccountForm onCancel={() => setOpen(false)} />}
      </Dialog>
    </ProfileSection>
  )
}
