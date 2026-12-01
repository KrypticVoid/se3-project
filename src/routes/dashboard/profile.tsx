import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { z } from 'zod'
import { ProfileColumns } from '~/components/profile/ProfileColumns'
import { ProfileHome } from '~/components/profile/ProfileHome'
import { ProfileView } from '~/components/profile/ProfileView'
import { PROFILE_VIEWS, type ProfileViewName } from '~/components/profile/views'
import { useAuth } from '~/hooks/useAuth'
import { useCompact } from '~/hooks/useMediaQuery'
import { useSpending } from '~/hooks/useSpending'

export const Route = createFileRoute('/dashboard/profile')({
  head: () => ({ meta: [{ title: 'Profile · ORORA' }] }),
  // The section a phone has open on its own; large screens show them all.
  validateSearch: z.object({ view: z.enum(PROFILE_VIEWS).optional().catch(undefined) }),
  component: ProfilePage,
})

/**
 * Profile. Large screens: three columns that each scroll inside themselves,
 * so the page never does. Phones: a short list that fits the screen, each row
 * opening its section on its own, one story at a time, with Back to return.
 * Only one of the two renders, so headings and ids never clash.
 */
function ProfilePage() {
  const auth = useAuth()
  const { user: fallback } = useSpending()
  const user = auth.status === 'authenticated' ? auth.user : fallback
  const wide = !useCompact()
  const { view } = Route.useSearch()

  // The section last open, so the list can put focus back on its row.
  const last = useRef<ProfileViewName | undefined>(undefined)
  useEffect(() => {
    if (view) last.current = view
  }, [view])

  if (wide) return <ProfileColumns user={user} />
  return view ? <ProfileView view={view} user={user} /> : <ProfileHome user={user} returnFrom={last.current} />
}
