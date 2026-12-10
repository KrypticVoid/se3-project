import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { WelcomePage } from '~/components/onboarding/WelcomePage'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/welcome')({
  head: () => ({ meta: [{ title: messages.shell_meta_welcome_title() }] }),
  // `next`: the page a deep link was heading for, opened once the welcome is done.
  validateSearch: z.object({ next: z.string().max(500).optional().catch(undefined) }),
  component: WelcomePage,
})
