import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { ProfilePage } from '~/components/profile/ProfilePage'
import { PROFILE_VIEWS } from '~/components/profile/profile-views'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/profile')({
  head: () => ({ meta: [{ title: messages.shell_meta_profile_title() }] }),
  // The section a phone has open on its own; large screens show them all.
  validateSearch: z.object({ view: z.enum(PROFILE_VIEWS).optional().catch(undefined) }),
  component: ProfilePage,
})
