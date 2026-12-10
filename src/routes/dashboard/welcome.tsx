import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { WelcomePage } from '~/components/onboarding/WelcomePage'
import { m } from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/welcome')({
  head: () => ({ meta: [{ title: m.shell_meta_welcome_title() }] }),
  // `next`: the page a deep link was heading for, opened once the welcome is done.
  validateSearch: z.object({ next: z.string().max(500).optional().catch(undefined) }),
  component: WelcomePage,
})
