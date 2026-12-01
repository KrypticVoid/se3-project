import { getRouteApi } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useAuth } from '~/hooks/useAuth'
import { useCompact } from '~/hooks/useCompact'
import { useSpending } from '~/hooks/useSpending'
import type { ProfileViewName } from './profile-views'
import { ProfileColumns } from './ProfileColumns'
import { ProfileHome } from './ProfileHome'
import { ProfileView } from './ProfileView'

const routeApi = getRouteApi('/dashboard/profile')

/** Columns on large screens, one section at a time on phones; only one renders, so ids never clash. */
export function ProfilePage() {
  const auth = useAuth()
  const { user: fallback } = useSpending()
  const user = auth.status === 'authenticated' ? auth.user : fallback
  const wide = !useCompact()
  const { view } = routeApi.useSearch()

  // The section last open, so the list can put focus back on its row.
  const last = useRef<ProfileViewName | undefined>(undefined)
  useEffect(() => {
    if (view) last.current = view
  }, [view])

  if (wide) return <ProfileColumns user={user} />
  return view ? <ProfileView view={view} user={user} /> : <ProfileHome user={user} returnFrom={last.current} />
}
