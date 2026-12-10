import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { ProfileViewName } from './profile-views'

/** Opens one Profile section on its own, keeping the rest of the address (the period). */
export function ProfileViewLink({ view, className, children }: { view: ProfileViewName; className: string; children: ReactNode }) {
  return (
    <Link to="/dashboard/profile" search={(previous) => ({ ...previous, view })} data-view={view} className={className}>
      {children}
    </Link>
  )
}
