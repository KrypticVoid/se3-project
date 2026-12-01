import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { useRecoveryCode } from '~/components/auth/RecoveryCode'
import { RecoveryCodeStep, RenewCodeStep } from '~/components/onboarding/RecoveryStep'
import { StartStep } from '~/components/onboarding/StartStep'
import { useAuth } from '~/hooks/useAuth'
import { track } from '~/lib/analytics'
import { todayIso } from '~/lib/dates'
import { afterWelcome, periodShowing, setupOf, stepLine, welcomeStep } from '~/lib/onboarding'

export const Route = createFileRoute('/dashboard/welcome')({
  head: () => ({ meta: [{ title: 'Welcome · ORORA' }] }),
  // `next`: the page inside the app a deep link was heading for, opened once the welcome is done.
  validateSearch: z.object({ next: z.string().max(500).optional().catch(undefined) }),
  component: WelcomePage,
})

/**
 * A new account's first page, one step at a time (src/lib/onboarding.ts). The
 * step comes from the account's setup on the server and the code this device
 * holds, so a refresh, Back or another device always lands on the right one.
 * The dashboard guard (src/routes/dashboard.tsx) sends a new account here, and
 * sends anyone who has started away.
 */
function WelcomePage() {
  const auth = useAuth()
  const code = useRecoveryCode()
  const { next } = Route.useSearch()
  const navigate = useNavigate()
  const { user: guardUser } = Route.useRouteContext()
  const user = auth.status === 'authenticated' ? auth.user : guardUser
  // The code on screen was replaced on another device: the fresh-code step says so.
  const [replaced, setReplaced] = useState(false)
  const setup = setupOf(user)
  const step = welcomeStep(setup, code !== null)
  const line = stepLine(step)
  // Where a statement just brought in shows best, when no deep link is waiting.
  const landing = useRef<string | null>(null)

  // Started (here, or on another device and this page just heard): open the app.
  useEffect(() => {
    if (step === 'done') void navigate({ href: (!next && landing.current) || afterWelcome(next), replace: true })
  }, [step, next, navigate])

  // The server just confirmed the recovery code, here on the welcome (shown, or made afresh with the password).
  const savedBefore = useRef(setup.recoverySaved)
  useEffect(() => {
    if (setup.recoverySaved && !savedBefore.current) track('onboarding_recovery_saved')
    savedBefore.current = setup.recoverySaved
  }, [setup.recoverySaved])

  // Each new step starts at its heading, for keyboards and screen readers alike.
  const shown = useRef(step)
  useEffect(() => {
    if (shown.current === step) return
    shown.current = step
    document.querySelector<HTMLElement>('[data-welcome-heading]')?.focus({ preventScroll: true })
  }, [step])

  return (
    <div key={step} className="animate-fade-up">
      {step === 'recovery-show' && code && (
        <RecoveryCodeStep line={line} code={code} email={user.email} onReplaced={() => setReplaced(true)} />
      )}
      {step === 'recovery-renew' && <RenewCodeStep line={line} replaced={replaced} />}
      {step === 'start' && (
        <StartStep
          line={line}
          onStatement={(statement) => {
            const period = periodShowing(statement.to, todayIso())
            landing.current = period === 'this-month' ? null : `/dashboard?period=${period}`
          }}
        />
      )}
      {step === 'done' && (
        <p role="status" className="text-center text-foreground-secondary">
          Opening ORORA…
        </p>
      )}
    </div>
  )
}
