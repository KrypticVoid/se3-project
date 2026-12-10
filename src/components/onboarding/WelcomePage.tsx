import { getRouteApi, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '~/hooks/useAuth'
import { useRecoveryCode } from '~/hooks/useRecoveryCode'
import { track } from '~/lib/analytics'
import { todayIso } from '~/lib/dates'
import { afterWelcome, periodShowing, setupOf, stepLine, welcomeStep } from '~/lib/onboarding'
import * as messages from '~/paraglide/messages.js'
import { RecoveryCodeStep } from './RecoveryCodeStep'
import { RenewCodeStep } from './RenewCodeStep'
import { StartStep } from './StartStep'

const routeApi = getRouteApi('/dashboard/welcome')

/** One step at a time, from the server's setup and this device's code, so any device gets it right. */
export function WelcomePage() {
  const auth = useAuth()
  const code = useRecoveryCode()
  const { next } = routeApi.useSearch()
  const navigate = useNavigate()
  const { user: guardUser } = routeApi.useRouteContext()
  const user = auth.status === 'authenticated' ? auth.user : guardUser
  // The code on screen was replaced on another device; the fresh-code step says so.
  const [replaced, setReplaced] = useState(false)
  const setup = setupOf(user)
  const step = welcomeStep(setup, code !== null)
  const line = stepLine(step)
  // Where a statement just brought in shows best, when no deep link is waiting.
  const landing = useRef<string | null>(null)

  // Started here or on another device: open the app.
  useEffect(() => {
    if (step === 'done') void navigate({ href: (!next && landing.current) || afterWelcome(next), replace: true })
  }, [step, next, navigate])

  // The server just confirmed the recovery code, here on the welcome.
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
          {messages.welcome_opening()}
        </p>
      )}
    </div>
  )
}
