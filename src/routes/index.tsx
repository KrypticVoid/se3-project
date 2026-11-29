import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import Avatar from '~/components/auth/Avatar'
import Login from '~/components/auth/Login'
import Register from '~/components/auth/Register'
import Recover from '~/components/auth/Recover'
import Card from '~/components/ui/Card'
import { Icon } from '~/components/ui/Icon'
import Illustration, { type IllustrationName } from '~/components/ui/Illustration'
import { useAuth } from '~/hooks/useAuth'
import { safeRedirectPath, type User } from '~/lib/auth'

export const Route = createFileRoute('/')({
  // `?redirect=/account` is set by protected routes so sign-in returns the user there.
  validateSearch: z.object({ redirect: z.string().max(500).optional().catch(undefined) }),
  component: Home,
})

const FEATURES: { illustration: IllustrationName; title: string; body: string }[] = [
  {
    illustration: 'receipt',
    title: 'Every rand, sorted',
    body: 'Card swipes and debit orders grouped into clear categories you can adjust.',
  },
  {
    illustration: 'jar',
    title: 'Budgets that keep up',
    body: 'Monthly limits with a month-end forecast, suggested from your own history.',
  },
  {
    illustration: 'padlock',
    title: 'Private by design',
    body: 'Your data is encrypted on this device with a key only your password unlocks. Not even ORORA can read it.',
  },
]

function Home() {
  return (
    // Fits the viewport; on very short screens the content scrolls inside this panel, never the page.
    <div className="relative h-full overflow-hidden">
      <Illustration
        name="hero-corner"
        width={520}
        height={400}
        className="absolute top-0 right-0 hidden w-[min(38vw,27rem)] lg:block"
      />
      <div className="scroll-area relative h-full">
      <div className="mx-auto grid min-h-full w-full max-w-6xl grid-cols-1 content-center items-center gap-6 px-4 py-6 sm:gap-10 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <section className="animate-fade-up">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Spending insights
          </p>
          <h1 className="font-display text-4xl leading-[1.05] font-bold tracking-tight text-ink sm:text-5xl lg:text-6xl">
            See where your money <span className="text-accent-text">really goes</span>
          </h1>
          <p className="mt-3 max-w-lg text-base text-foreground-secondary sm:mt-5 sm:text-lg">
            ORORA turns your account activity into plain answers: what you spend on, what changed, which subscriptions
            crept up, and whether you’re on track this month.
          </p>

          <ul className="mt-10 hidden gap-5 sm:grid sm:grid-cols-3">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="flex gap-3 sm:flex-col sm:gap-1">
                <Illustration name={feature.illustration} className="-ml-2 w-20 shrink-0 sm:-mb-1" />
                <div>
                  <h2 className="font-display text-base font-bold text-ink">{feature.title}</h2>
                  <p className="mt-0.5 text-sm text-foreground-secondary">{feature.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="w-full max-w-md animate-fade-up [animation-delay:80ms] lg:justify-self-end">
          <Card className="p-6 sm:p-8">
            <AuthPanel />
          </Card>
        </div>
      </div>
      </div>
    </div>
  )
}

function AuthPanel() {
  const auth = useAuth()
  const { redirect } = Route.useSearch()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>('login')

  const handleSuccess = (_user: User) => {
    void navigate({ href: safeRedirectPath(redirect), replace: true })
  }

  if (auth.status === 'unknown') return <PanelSkeleton />

  if (auth.status === 'authenticated') {
    return (
      <div>
        <div className="flex items-center gap-3">
          <Avatar name={auth.user.name} className="size-12 text-lg" />
          <div className="min-w-0">
            <p className="text-sm text-foreground-secondary">Welcome back</p>
            <p className="truncate font-display text-xl font-bold text-ink">{auth.user.name}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <Link to="/dashboard" className="btn btn-primary w-full px-5 py-3">
            Open your dashboard
            <Icon name="arrow-right" className="size-4" />
          </Link>
          <button type="button" onClick={() => void auth.logout()} className="btn btn-secondary w-full px-5 py-3">
            Sign out
          </button>
        </div>
      </div>
    )
  }

  if (mode === 'recover') return <Recover onSuccess={handleSuccess} onBack={() => setMode('login')} />
  return mode === 'login' ? (
    <Login onSuccess={handleSuccess} onSwitchToRegister={() => setMode('register')} onForgotPassword={() => setMode('recover')} />
  ) : (
    <Register onSuccess={handleSuccess} onSwitchToLogin={() => setMode('login')} />
  )
}

/** Placeholder while the stored session is checked, sized like the sign-in form to avoid a jump. */
function PanelSkeleton() {
  return (
    <div aria-busy="true" aria-label="Checking your session" className="animate-pulse">
      <div className="h-7 w-28 rounded-md bg-surface" />
      <div className="mt-2 h-4 w-56 rounded bg-surface" />
      <div className="mt-6 space-y-4">
        <div className="h-18 rounded-control bg-surface" />
        <div className="h-18 rounded-control bg-surface" />
        <div className="h-12 rounded-control bg-surface" />
      </div>
    </div>
  )
}
