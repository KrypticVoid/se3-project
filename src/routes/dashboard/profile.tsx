import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { ProfilePage } from '~/components/profile/ProfilePage'
import { PROFILE_VIEWS } from '~/components/profile/profile-views'

export const Route = createFileRoute('/dashboard/profile')({
  head: () => ({ meta: [{ title: 'Profile · ORORA' }] }),
  // The section a phone has open on its own; large screens show them all.
  validateSearch: z.object({ view: z.enum(PROFILE_VIEWS).optional().catch(undefined) }),
  component: ProfilePage,
})
