import { useState } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import type { User } from '~/lib/auth'
import { DeleteAccountForm } from './DeleteAccountForm'
import { DemoNote } from './DemoNote'
import { ProfileSection } from './ProfileSection'

export function CloseAccountSection({ user, className }: { user: User; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <ProfileSection id="close-title" title="Close your account" className={className}>
      <p className="mt-1 text-sm text-foreground-secondary">
        Deletes your ORORA profile and your backup, disconnects your banks and removes everything stored on this device.
      </p>
      <button type="button" onClick={() => setOpen(true)} disabled={user.demo} className="btn btn-danger mt-3 px-4 text-sm">
        Close account
      </button>
      {user.demo && <DemoNote />}
      <Dialog open={open} onClose={() => setOpen(false)} title="Close your account?" description="This can’t be undone.">
        {open && <DeleteAccountForm onCancel={() => setOpen(false)} />}
      </Dialog>
    </ProfileSection>
  )
}
