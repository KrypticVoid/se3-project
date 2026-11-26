import { createFileRoute, Outlet, redirect, useLocation, useNavigate, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'
import { z } from 'zod'
import { AppShell, FRAME } from '~/components/app/AppShell'
import { QuickAddProvider } from '~/components/dashboard/QuickAdd'
import { Icon } from '~/components/ui/Icon'
import Illustration, { type IllustrationName } from '~/components/ui/Illustration'
import { ToastProvider } from '~/components/ui/Toast'
import { SpendingProvider, useSpending, type Activity } from '~/hooks/useSpending'
import { useAuth } from '~/hooks/useAuth'
import { ensureSession } from '~/lib/auth-client'
import { formatRelativeTime } from '~/lib/dates'
import { usePreferences } from '~/lib/preferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { periodSchema, type Period } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard')({
  // The session and the encrypted vault both live in the browser, so the
  // app renders client-side only.
  ssr: false,
  validateSearch: z.object({ period: periodSchema.optional().catch(undefined) }),
  beforeLoad: async ({ location }) => {
    const user = await ensureSession()
    if (!user) throw redirect({ to: '/', search: { redirect: location.href } })
    return { user }
  },
  component: DashboardLayout,
  errorComponent: DashboardError,
})

/** A render error inside the app: say so plainly and offer a retry, instead of a blank screen. */
function DashboardError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div className="flex h-dvh items-center justify-center p-4">
      <div role="alert" className="card flex max-w-md flex-col items-center px-6 py-10 text-center">
        <Illustration name="compass" className="w-28" />
        <h1 className="mt-3 font-display text-xl font-bold text-ink">Something went wrong</h1>
        <p className="mt-1 text-sm text-foreground-secondary">
          This page hit an error. Your data is safe on this device. Try again, or reload the page.
        </p>
        <button
          type="button"
          className="btn btn-primary mt-5 px-5"
          onClick={() => {
            reset()
            void router.invalidate()
          }}
        >
          Try again
        </button>
      </div>
    </div>
  )
}

function DashboardLayout() {
  const { user: guardUser } = Route.useRouteContext()
  const auth = useAuth()
  const navigate = useNavigate()
  // Live auth state, so a renamed profile shows everywhere at once.
  const user = auth.status === 'authenticated' ? auth.user : guardUser

  // Signed out (here or in another tab): drop the decrypted data and leave.
  useEffect(() => {
    if (auth.status === 'unauthenticated') void navigate({ to: '/', replace: true })
  }, [auth.status, navigate])
  const { defaultPeriod } = usePreferences()
  const { period = defaultPeriod } = Route.useSearch()
  if (auth.status === 'unauthenticated') return null
  return (
    <SpendingProvider key={user.id} user={user} period={period}>
      <ToastProvider>
        <QuickAddProvider>
          <AppShell user={user}>
            <AppPage />
          </AppShell>
        </QuickAddProvider>
      </ToastProvider>
    </SpendingProvider>
  )
}

const ACTIVITY_TEXT: Record<Exclude<Activity, null>, string> = {
  syncing: 'Fetching and encrypting your transactions…',
  building: 'Decrypting and crunching the numbers…',
}

/** `art`: the chalk sketch that sits on the page's end of the ink band. */
type PageMeta = { title: string; period?: boolean; needsData: boolean; art: IllustrationName }

function greeting(name: string) {
  const hour = new Date().getHours()
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return `${part}, ${name.split(' ')[0]}`
}

function pageFor(pathname: string, name: string): PageMeta {
  if (pathname.startsWith('/dashboard/transactions')) return { title: 'Transactions', period: true, needsData: true, art: 'receipt' }
  if (pathname.startsWith('/dashboard/budgets')) return { title: 'Budgets & goals', needsData: true, art: 'jar' }
  if (pathname.startsWith('/dashboard/accounts')) return { title: 'Accounts & statements', needsData: true, art: 'card' }
  if (pathname.startsWith('/dashboard/profile')) return { title: 'Profile', needsData: false, art: 'key' }
  return { title: greeting(name), period: true, needsData: true, art: 'chart' }
}

/**
 * The page: its title row continues the masthead's ink band, and the page
 * itself sits on the plain surface below, filling whatever height is left.
 * Pages scroll inside their own sections, never here.
 */
function AppPage() {
  const { dashboard, activity, error, user, retry, lost } = useSpending()
  const { pathname } = useLocation()
  const page = pageFor(pathname, user.name)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="ink-band shrink-0">
        <div
          className={`${FRAME} flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-5 pt-2 pb-5 sm:px-7 lg:flex-nowrap lg:px-10 lg:pt-4 lg:pb-8 lg:short:pt-2 lg:short:pb-5`}
        >
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl leading-tight font-bold tracking-tight text-band-ink lg:text-[2.1rem] lg:short:text-[1.75rem]">
              {page.title}
            </h1>
            <SyncStatus />
          </div>
          <div className="flex items-end gap-6">
            {page.period && <PeriodSentence />}
            {/* Rests on the band's bottom edge: the negative margin matches the band's bottom padding. */}
            <Illustration
              name={page.art}
              tone="dark"
              width={96}
              height={96}
              className="-mb-8 hidden w-24 shrink-0 lg:block lg:short:-mb-5 lg:short:w-[4.5rem]"
            />
          </div>
        </div>
      </header>

      <div className={`${FRAME} flex min-h-0 flex-1 flex-col`}>
        {!page.needsData ? (
          <Outlet />
        ) : error && !dashboard ? (
          <LoadError message={error} onRetry={retry} />
        ) : !dashboard ? (
          <FirstLoad activity={activity} />
        ) : (
          <>
            {lost.length > 0 && (
              <p
                role="status"
                className="mx-5 my-3 shrink-0 rounded-control border border-warning/40 bg-warning-soft px-4 py-2 text-sm text-warning-text sm:mx-7 lg:mx-10"
              >
                Some saved items ({lost.join(', ')}) couldn’t be opened on this device and are left out for now. Nothing has
                been deleted.
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="mx-5 my-3 shrink-0 rounded-control border border-danger/30 bg-danger-soft px-4 py-2 text-sm text-danger-text sm:mx-7 lg:mx-10"
              >
                {error}{' '}
                <button type="button" onClick={retry} className="font-semibold underline">
                  Try again
                </button>
              </p>
            )}
            {/* Refetch keeps the frame: the last dashboard stays, dimmed, while the next one loads. */}
            <div
              aria-busy={activity !== null}
              className={`flex min-h-0 flex-1 flex-col transition-opacity duration-200 ${activity ? 'opacity-60' : ''}`}
            >
              <Outlet />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function SyncStatus() {
  const { meta, activity, sync } = useSpending()
  return (
    <div className="mt-1 flex items-center gap-1.5 text-sm text-band-muted">
      <Icon name="lock" className="size-3.5 shrink-0 text-highlight" />
      <p aria-live="polite" className="truncate">
        {activity ? (
          ACTIVITY_TEXT[activity]
        ) : meta ? (
          <>
            Encrypted on this device<span className="hidden sm:inline"> · synced {formatRelativeTime(meta.syncedAt)}</span>
          </>
        ) : (
          'Encrypted on this device'
        )}
      </p>
      <button
        type="button"
        onClick={sync}
        disabled={activity !== null}
        className="btn btn-on-band size-7 min-h-7 p-0"
        aria-label="Sync now"
        title="Sync now"
      >
        <Icon name="refresh" className={`size-3.5 ${activity === 'syncing' ? 'animate-spin' : ''}`} />
      </button>
    </div>
  )
}

/** The period, chosen inside a sentence: "Showing [this month ▾]". It scopes everything on the page. */
function PeriodSentence() {
  const { period } = useSpending()
  const { defaultPeriod } = usePreferences()
  const navigate = useNavigate()
  const choose = (next: Period) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, period: next === defaultPeriod ? undefined : next, page: undefined }),
      replace: true,
    })

  return (
    <label className="flex items-baseline gap-2 text-base text-band-muted lg:text-lg">
      Showing
      <span className="relative inline-flex">
        <select className="inline-select" value={period} onChange={(e) => choose(e.target.value as Period)}>
          {PERIOD_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label.charAt(0).toLowerCase() + o.label.slice(1)}
            </option>
          ))}
        </select>
        <Icon
          name="chevron-down"
          className="pointer-events-none absolute top-1/2 right-0.5 size-4 -translate-y-1/2 text-band-muted"
        />
      </span>
    </label>
  )
}

function FirstLoad({ activity }: { activity: Activity }) {
  const steps = [
    { key: 'syncing', label: 'Fetch your transactions and seal them with your key' },
    { key: 'building', label: 'Open them on the server and work out your insights' },
  ] as const
  const current = steps.findIndex((s) => s.key === activity)
  return (
    <div className="mx-auto my-auto flex max-w-lg flex-col items-center px-6 py-10 text-center" aria-busy="true">
      <Illustration name="padlock" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-bold text-ink">Getting your insights ready</h2>
      <p className="mt-1 text-sm text-foreground-secondary">
        Your transactions are stored encrypted on this device. Only ORORA’s server holds the key.
      </p>
      <ol className="mt-6 flex w-full flex-col gap-3 text-left text-sm">
        {steps.map((step, i) => {
          const done = current > i || current === -1
          const active = current === i
          return (
            <li key={step.key} className="flex items-center gap-3">
              <span
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full ${
                  done ? 'bg-success-soft text-success-text' : active ? 'bg-accent-bg text-accent-text' : 'bg-surface text-foreground-muted'
                }`}
              >
                {done ? (
                  <Icon name="check" className="size-4" title="Done" />
                ) : active ? (
                  <Icon name="refresh" className="size-4 animate-spin" title="In progress" />
                ) : (
                  <span className="text-xs font-bold">{i + 1}</span>
                )}
              </span>
              <span className={active ? 'font-semibold text-ink' : 'text-foreground-secondary'}>{step.label}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto my-auto flex max-w-lg flex-col items-center px-6 py-10 text-center">
      <Illustration name="compass" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-bold text-ink">We couldn’t load your insights</h2>
      <p className="mt-1 text-sm text-foreground-secondary">{message}</p>
      <button type="button" onClick={onRetry} className="btn btn-primary mt-5 px-5">
        Try again
      </button>
    </div>
  )
}
