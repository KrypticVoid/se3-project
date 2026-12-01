import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useAiMode } from '~/components/ai/useAiMode'
import Avatar from '~/components/auth/Avatar'
import { Icon, type IconName } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { useAuth } from '~/hooks/useAuth'
import { useSpending } from '~/hooks/useSpending'
import type { User } from '~/lib/auth'
import { usePreferences } from '~/lib/preferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { THEME_LABELS, useSignedInDevices, useThemePreference } from './hooks'
import type { ProfileViewName } from './views'

/** Opens one Profile section on its own, keeping the rest of the address (the period). */
function ViewLink({ view, className, children }: { view: ProfileViewName; className: string; children: ReactNode }) {
  return (
    <Link to="/dashboard/profile" search={(prev) => ({ ...prev, view })} data-view={view} className={className}>
      {children}
    </Link>
  )
}

/** A row that opens a section: full width, with the hover tint reaching a little past the text on both sides. */
const ROW = '-mx-2 flex min-h-14 items-center rounded-control px-2 py-2 outline-offset-0 hover:bg-glass'

function Row({ view, icon, label, value }: { view: ProfileViewName; icon: IconName; label: string; value: string }) {
  return (
    <li>
      <ViewLink view={view} className={`${ROW} gap-3`}>
        <Icon name={icon} className="size-5 shrink-0 text-foreground-muted" />
        <span className="text-[0.9375rem] text-ink">{label}</span>
        <span className="ml-auto min-w-0 truncate text-sm text-foreground-muted">{value}</span>
        <Icon name="chevron-right" className="size-4 shrink-0 text-foreground-muted" />
      </ViewLink>
    </li>
  )
}

/**
 * Profile on a phone: one short list that fits the screen without scrolling.
 * Each row opens its section on its own (?view=); AI mode can be switched
 * right here. Coming back from a section puts focus back on its row.
 */
export function ProfileHome({ user, returnFrom }: { user: User; returnFrom?: ProfileViewName }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const { backup } = useSpending()
  const { defaultPeriod } = usePreferences()
  const theme = useThemePreference()
  const { devices } = useSignedInDevices()
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (returnFrom) root.current?.querySelector<HTMLElement>(`[data-view="${returnFrom}"]`)?.focus()
  }, [returnFrom])

  const period = PERIOD_OPTIONS.find((o) => o.id === defaultPeriod)?.label ?? ''
  return (
    <div ref={root} className="flex flex-col gap-4 border-t border-border-light px-5 pt-4 pb-6 sm:px-7">
      <ViewLink view="details" className={`${ROW} gap-3.5`}>
        <Avatar name={user.name} className="size-12 text-base" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg text-ink">{user.name}</span>
          <span className="block truncate text-sm text-foreground-secondary">{user.email}</span>
        </span>
        <Icon name="chevron-right" className="size-4 shrink-0 text-foreground-muted" />
        <span className="sr-only">Your details and account</span>
      </ViewLink>

      <AiRow />

      <ul className="divide-y divide-border-light">
        <Row view="appearance" icon="sun" label="Appearance" value={`${THEME_LABELS[theme]} · ${period}`} />
        <Row
          view="security"
          icon="key"
          label="Sign-in & security"
          value={devices === null ? '' : devices === 1 ? 'Only this device' : `${devices} devices`}
        />
        <Row view="data" icon="lock" label="Your data" value={user.demo ? 'On this device' : backup === 'on' ? 'Encrypted · backed up' : 'Encrypted'} />
      </ul>

      <button
        type="button"
        onClick={() => void auth.logout().then(() => navigate({ to: '/', replace: true }))}
        className="btn btn-ghost -ml-3 self-start px-3 text-[0.9375rem]"
      >
        <Icon name="logout" className="size-5" />
        Sign out
      </button>
    </div>
  )
}

/** What AI is doing while it's on: asking always, the read and sorting only once said yes to. */
function inUse(read: boolean, sort: boolean) {
  if (read && sort) return 'Ask, read and sorting'
  if (read) return 'Ask and ORORA’s read'
  if (sort) return 'Ask and sorting'
  return 'Ask about your money'
}

/**
 * AI mode on a frosted panel: the switch for one tap, and the words open the
 * AI section. Its height is kept while the flags load, so the list doesn't
 * jump; it goes when the account doesn't have ORORA's AI.
 */
function AiRow() {
  const ai = useAiMode()
  const titleId = useId()
  if (!ai.ready) return <div aria-hidden="true" className="min-h-[4.5rem]" />
  if (!ai.available) return null
  return (
    <div className="glass relative flex min-h-[4.5rem] items-center gap-3 py-2 pr-3 pl-4">
      <Icon name="sparkle" className="size-5 shrink-0 text-accent-text" />
      <ViewLink view="ai" className="row-action min-w-0 flex-1">
        <span id={titleId} className="block text-[0.9375rem] text-ink">
          AI mode
        </span>
        <span className="block truncate text-sm text-foreground-muted">{ai.on ? `On · ${inUse(ai.read === true, ai.sort)}` : 'Off · nothing is sent to Claude'}</span>
      </ViewLink>
      <Switch checked={ai.on} onChange={(on) => ai.setOn(on, 'profile')} labelledBy={titleId} className="relative z-10" />
    </div>
  )
}
