import { Link } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Icon } from '~/components/ui/Icon'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'
import type { ProfileViewName } from './profile-views'
import { ProfileViewBody } from './ProfileViewBody'

/** One Profile section on its own on a phone; focus moves to its heading, so a screen reader starts there. */
export function ProfileView({ view, user }: { view: ProfileViewName; user: User }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }, [view])

  return (
    <div ref={root} className="border-t border-border-light pb-6">
      <div className="px-3 pt-2 sm:px-5">
        <Link
          to="/dashboard/profile"
          search={(previous) => ({ ...previous, view: undefined })}
          className="btn btn-ghost min-h-11 gap-1 px-2 text-sm"
        >
          <Icon name="chevron-left" className="size-4" />
          {messages.profile_back_link()}
        </Link>
      </div>
      <div key={view} className="animate-settle">
        <ProfileViewBody view={view} user={user} />
      </div>
    </div>
  )
}
