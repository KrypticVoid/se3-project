import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { AUTH_MODES } from '~/components/auth/auth-modes'
import { LandingPage } from '~/components/auth/LandingPage'

export const Route = createFileRoute('/')({
  validateSearch: z.object({
    // Set by protected routes, so sign-in returns the user there.
    redirect: z.string().max(500).optional().catch(undefined),
    // Which form shows, in the URL so Back, a refresh and a link to sign-up all land on it.
    auth: z.enum(AUTH_MODES).optional().catch(undefined),
  }),
  component: LandingPage,
})
