import { getRouteApi, Outlet, useMatch, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { AskOroraProvider } from '~/components/ai/AskOroraProvider'
import { RecoveryCodeDialog } from '~/components/auth/recovery-code/RecoveryCodeDialog'
import { SessionTimeout } from '~/components/auth/SessionTimeout'
import { QuickAddProvider } from '~/components/dashboard/quick-add/QuickAddProvider'
import { WelcomeShell } from '~/components/onboarding/WelcomeShell'
import { ToastProvider } from '~/components/ui/ToastProvider'
import { useAuth } from '~/hooks/useAuth'
import { usePreferences } from '~/hooks/usePreferences'
import { AppPage } from './AppPage'
import { AppShell } from './AppShell'
import { FlagsProvider } from './FlagsProvider'
import { SpendingProvider } from './SpendingProvider'

const routeApi = getRouteApi('/dashboard')

export function DashboardLayout() {
  const { user: guardUser } = routeApi.useRouteContext()
  const auth = useAuth()
  const navigate = useNavigate()
  // Live auth state, so a renamed profile shows everywhere at once.
  const user = auth.status === 'authenticated' ? auth.user : guardUser

  // Signed out (here or in another tab): drop the decrypted data and leave.
  useEffect(() => {
    if (auth.status === 'unauthenticated') void navigate({ to: '/', replace: true })
  }, [auth.status, navigate])
  const { defaultPeriod } = usePreferences()
  const { period = defaultPeriod } = routeApi.useSearch()
  // Matched page, not address (which changes as navigation starts), so frame and page swap together.
  const welcome = useMatch({ from: '/dashboard/welcome', shouldThrow: false }) !== undefined
  if (auth.status === 'unauthenticated') return null
  return (
    <SpendingProvider key={user.id} user={user} period={period}>
      <ToastProvider>
        <QuickAddProvider>
          <FlagsProvider userId={user.id}>
            <AskOroraProvider>
              {welcome ? (
                <WelcomeShell user={user}>
                  <Outlet />
                </WelcomeShell>
              ) : (
                <AppShell user={user}>
                  <AppPage />
                </AppShell>
              )}
            </AskOroraProvider>
          </FlagsProvider>
          {/* A new code to confirm after a reset or from Profile; the welcome shows a new account's own. */}
          {!welcome && <RecoveryCodeDialog email={user.email} />}
          <SessionTimeout />
        </QuickAddProvider>
      </ToastProvider>
    </SpendingProvider>
  )
}
