import { createFileRoute, Outlet, redirect, useLocation, useMatch, useNavigate, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'
import { z } from 'zod'
import { AskOroraProvider } from '~/components/ai/AskOrora'
import { AppShell, FRAME } from '~/components/app/AppShell'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import { QuickAddProvider } from '~/components/dashboard/QuickAdd'
import { Icon } from '~/components/ui/Icon'
import Illustration from '~/components/ui/Illustration'
import { ToastProvider } from '~/components/ui/Toast'
import { FlagsProvider } from '~/hooks/useFlags'
import { SpendingProvider, useSpending, type Activity } from '~/hooks/useSpending'
import { RecoveryCodeDialog } from '~/components/auth/RecoveryCode'
import { WelcomeShell } from '~/components/onboarding/WelcomeShell'
import { useAuth } from '~/hooks/useAuth'
import { ensureSession } from '~/lib/auth-client'
import { ensureMocking } from '~/lib/mocking'
import { afterWelcome, needsWelcome } from '~/lib/onboarding'
import { formatRelativeTime } from '~/lib/dates'
import { usePreferences } from '~/lib/preferences'
import { periodSchema } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard')({
  // The session and the encrypted vault both live in the browser, so the
  // app renders client-side only.
  ssr: false,
  validateSearch: z.object({ period: periodSchema.optional().catch(undefined) }),
  beforeLoad: async ({ location }) => {
    // Warm up the mock bank while the session is checked; the dashboard needs it.
    void ensureMocking()
    const user = await ensureSession()
    if (!user) throw redirect({ to: '/', search: { redirect: location.href } })
    // A new account sets up first (src/routes/dashboard/welcome.tsx), whichever page it asked for;
    // once it has, the welcome is behind it. This runs on every navigation inside /dashboard.
    const onWelcome = isWelcome(location.pathname)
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

const isWelcome = (pathname: string) => /^\/dashboard\/welcome\/?$/.test(pathname)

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
  // The welcome has its own bare frame, but the same providers, so the data loads quietly behind
  // it and the bank and statement dialogs work there. Decided by the page on screen (not the
  // address, which changes as soon as a navigation starts), so the frame and its page swap together.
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
          {/* A new code to confirm after a reset or from Profile. The welcome shows a new account's code itself. */}
          {!welcome && <RecoveryCodeDialog email={user.email} />}
        </QuickAddProvider>
      </ToastProvider>
    </SpendingProvider>
  )
}

const ACTIVITY_TEXT: Record<Exclude<Activity, null>, string> = {
  syncing: 'Gathering and encrypting your transactions…',
  building: 'Decrypting and crunching the numbers…',
}

type PageMeta = {
  title: string
  /** A shorter title for phones, where the long one would be cut off. */
  short?: string
  period?: boolean
  needsData: boolean
  /** The page places the period picker itself (the overview, just above its first card) instead of the title row. */
  ownPeriod?: boolean
  /**
   * Phones: the page keeps the screen and scrolls (or fits) inside its own list, instead of the
   * whole page scrolling as one column. For pages that are one list with a bar at its foot
   * (Transactions and its pager, Ask and its composer).
   */
  fixedOnPhone?: boolean
}

function greeting(name: string) {
  const hour = new Date().getHours()
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return `${part}, ${name.split(' ')[0]}`
}

function pageFor(pathname: string, name: string): PageMeta {
  if (pathname.startsWith('/dashboard/transactions')) return { title: 'Transactions', period: true, needsData: true, fixedOnPhone: true }
  if (pathname.startsWith('/dashboard/budgets')) return { title: 'Budgets & goals', needsData: true }
  if (pathname.startsWith('/dashboard/accounts')) return { title: 'Accounts & statements', short: 'Accounts', needsData: true }
  if (pathname.startsWith('/dashboard/profile')) return { title: 'Profile', needsData: false }
  if (pathname.startsWith('/dashboard/ask')) return { title: 'Ask ORORA', needsData: true, fixedOnPhone: true }
  return { title: greeting(name), period: true, needsData: true, ownPeriod: true }
}

/**
 * The page: the title, large and close to the masthead in the same place on
 * every page, then the page itself on the same open surface, filling the rest.
 * On large screens pages scroll inside their own sections, never here. Phones
 * scroll the whole page as one column instead, title included, so the content
 * gets the screen between the masthead and the bottom bar; pages that are one
 * list (fixedOnPhone) keep the screen and the list fits or scrolls inside.
 *
 * Phones keep the title block small: the greeting on the overview, a slightly
 * smaller title elsewhere, the period picker on the title's own row, and the
 * encryption line only on the overview (elsewhere it shows while syncing).
 */
function AppPage() {
  const { dashboard, activity, error, user, retry, lost, syncError, sync } = useSpending()
  const { pathname } = useLocation()
  const page = pageFor(pathname, user.name)
  // Nothing to choose a period for until there's something in it.
  const periodInTitle = page.period && !page.ownPeriod && dashboard !== null && !dashboard.empty

  return (
    // The router starts each new page at the top of this (scrollToTopSelectors in src/router.tsx), and
    // restores it on Back. overflow-anchor: none, so content swapping in never drags the position along.
    <div
      data-page-scroller
      className={`flex h-full min-h-0 flex-col ${
        page.fixedOnPhone ? '' : 'max-lg:block max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:[overflow-anchor:none]'
      }`}
    >
      <header className="shrink-0">
        <div
          className={`${FRAME} flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-5 pt-3.5 sm:px-7 lg:flex-nowrap lg:px-10 lg:pt-2.5 ${
            page.ownPeriod ? 'pb-5.5 phone-short:pb-4 lg:pb-3.5' : 'pb-4 sm:pb-5 lg:pb-8.5 lg:short:pb-4.5'
          } ${periodInTitle ? 'max-lg:flex-nowrap max-lg:items-baseline max-lg:gap-x-4' : ''}`}
        >
          <div className="min-w-0">
            <h1
              className={`truncate font-display leading-[1.1] font-normal tracking-tight text-ink lg:text-[3.25rem] lg:short:text-[2.75rem] ${
                page.ownPeriod ? 'text-[2rem] sm:text-[2.5rem]' : 'text-[1.75rem] sm:text-[2.25rem]'
              }`}
            >
              {page.short ? (
                <>
                  <span className="lg:hidden">{page.short}</span>
                  <span className="hidden lg:inline">{page.title}</span>
                </>
              ) : (
                page.title
              )}
            </h1>
            <SyncStatus quietOnPhone={!page.ownPeriod} />
          </div>
          {periodInTitle && <PeriodPicker bare className="shrink-0" />}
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
                className="mx-5 mb-3 shrink-0 rounded-control border border-warning/40 bg-warning-soft px-4 py-2 text-sm text-warning-text sm:mx-7 lg:mx-10"
              >
                Some saved items ({lost.join(', ')}) couldn’t be opened on this device and are left out for now. Nothing has
                been deleted.
              </p>
            )}
            {syncError && !error && (
              // The bank couldn't be reached: the page still works from what's on this device.
              <p
                role="status"
                className="mx-5 mb-3 shrink-0 rounded-control border border-border-light bg-surface px-4 py-2 text-sm text-foreground-secondary sm:mx-7 lg:mx-10"
              >
                {syncError}{' '}
                <button type="button" onClick={sync} className="inline-action font-medium text-ink underline">
                  Try again
                </button>
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="mx-5 mb-3 shrink-0 rounded-control border border-danger/30 bg-danger-soft px-4 py-2 text-sm text-danger-text sm:mx-7 lg:mx-10"
              >
                {error}{' '}
                <button type="button" onClick={retry} className="inline-action font-semibold underline">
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
      {!page.ownPeriod && <div aria-hidden="true" className="shrink-0 lg:h-[clamp(0rem,3vh,2rem)]" />}
    </div>
  )
}

const BACKUP_TEXT = {
  on: 'Encrypted and backed up',
  off: 'Encrypted on this device',
  unreachable: 'Encrypted on this device · backup unreachable',
} as const

/**
 * "Encrypted on this device · synced 2 min ago", with a quiet Sync now. On
 * phones, sub-pages keep it for screen readers only (it still announces) and
 * show it while a sync or a rebuild is running; the overview always shows it.
 */
function SyncStatus({ quietOnPhone = false }: { quietOnPhone?: boolean }) {
  const { meta, activity, backup, sync, syncError } = useSpending()
  const where = BACKUP_TEXT[backup ?? 'off']
  const quiet = quietOnPhone && activity === null
  return (
    <div className={`mt-1.5 flex items-center gap-1.5 text-sm text-foreground-muted ${quiet ? 'max-lg:sr-only' : ''}`}>
      <Icon name="lock" className="size-3.5 shrink-0 text-success" />
      <p aria-live="polite" className="truncate">
        {activity ? (
          ACTIVITY_TEXT[activity]
        ) : meta ? (
          <>
            {where}
            {!syncError && <span className="hidden sm:inline"> · synced {formatRelativeTime(meta.syncedAt)}</span>}
          </>
        ) : (
          where
        )}
      </p>
      {/* Its own size inside the line, with a 44px hit area around it on touch screens (inline-action). */}
      <button
        type="button"
        onClick={sync}
        disabled={activity !== null}
        className={`inline-action btn btn-ghost size-7 min-h-7 p-0 ${quiet ? 'max-lg:hidden' : ''}`}
        aria-label="Sync now"
        title="Sync now"
      >
        <Icon name="refresh" className={`size-3.5 ${activity === 'syncing' ? 'animate-spin' : ''}`} />
      </button>
    </div>
  )
}

/** The period, chosen inside a sentence: "Showing [this month ▾]". It scopes everything on the page. */
function FirstLoad({ activity }: { activity: Activity }) {
  const steps = [
    // Neutral words: plenty of people have no bank connected, only what they add or upload.
    { key: 'syncing', label: 'Gather your transactions and lock them with your key' },
    { key: 'building', label: 'Unlock them here and work out your insights' },
  ] as const
  const current = steps.findIndex((s) => s.key === activity)
  return (
    <div className="mx-auto my-auto flex max-w-lg flex-col items-center px-6 py-10 text-center" aria-busy="true">
      <Illustration name="padlock" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-normal text-ink">Getting your insights ready</h2>
      <p className="mt-1 text-sm text-foreground-secondary">
        Your transactions are encrypted on this device with a key only your password can unlock.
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
