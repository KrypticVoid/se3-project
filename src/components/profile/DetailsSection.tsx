import { useState } from 'react'
import { Avatar } from '~/components/auth/Avatar'
import { Dialog } from '~/components/ui/Dialog'
import { Icon } from '~/components/ui/Icon'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'
import { DemoNote } from './DemoNote'
import { EditProfileForm } from './EditProfileForm'
import { ProfileSection } from './ProfileSection'

const memberSinceFmt = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })

export function DetailsSection({ user, className }: { user: User; className?: string }) {
  const [editing, setEditing] = useState(false)
  return (
    <ProfileSection id="details-title" title={messages.profile_details_title()} className={className}>
      <div className="mt-3 flex items-center gap-3">
        <Avatar name={user.name} className="size-14 text-xl" />
        <div className="min-w-0">
          <p className="truncate font-display text-lg text-ink">{user.name}</p>
          <p className="truncate text-sm text-foreground-secondary">{user.email}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-foreground-muted">{messages.profile_details_member_since()}</dt>
          <dd className="text-ink">{memberSinceFmt.format(new Date(user.createdAt))}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-foreground-muted">{messages.profile_details_customer_id()}</dt>
          <dd className="truncate font-mono text-xs leading-5 text-ink">{user.id}</dd>
        </div>
      </dl>
      <button type="button" onClick={() => setEditing(true)} disabled={user.demo} className="btn btn-secondary mt-4 px-4 text-sm">
        <Icon name="pencil" className="size-4" />
        {messages.profile_details_edit()}
      </button>
      {user.demo && <DemoNote />}
      <Dialog open={editing} onClose={() => setEditing(false)} title={messages.profile_edit_title()}>
        {editing && <EditProfileForm user={user} onDone={() => setEditing(false)} />}
      </Dialog>
    </ProfileSection>
  )
}
