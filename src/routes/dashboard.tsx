import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { DashboardError } from '~/components/app/DashboardError'
import { DashboardLayout } from '~/components/app/DashboardLayout'
import { ensureSession } from '~/lib/auth-client'
import { preloadMockBank } from '~/lib/mocking'
import { afterWelcome, needsWelcome } from '~/lib/onboarding'
import { periodSchema } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard')({
  // The session and the encrypted vault both live in the browser, so the app renders client-side only.
  ssr: false,
  validateSearch: z.object({ period: periodSchema.optional().catch(undefined) }),
  beforeLoad: async ({ location }) => {
    // Load the mock bank while the session is checked; the dashboard needs it.
    void preloadMockBank()?.catch(() => undefined)
    const user = await ensureSession()
    if (!user) throw redirect({ to: '/', search: { redirect: location.href } })
    // A new account sets up first, whatever page it asked for; after that the welcome is behind it.
    const onWelcome = /^\/dashboard\/welcome\/?$/.test(location.pathname)
    if (needsWelcome(user) && !onWelcome) {
      throw redirect({ to: '/dashboard/welcome', search: location.href === '/dashboard' ? {} : { next: location.href }, replace: true })
    }
    if (!needsWelcome(user) && onWelcome) {
      throw redirect({ href: afterWelcome((location.search as { next?: string }).next), replace: true })
    }
    return { user }
  },
  component: DashboardLayout,
  errorComponent: DashboardError,
})
