import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Avatar } from '~/components/auth/Avatar'
import { Icon } from '~/components/ui/Icon'
import { useAuth } from '~/hooks/useAuth'
import { useSignedInDevices } from '~/hooks/useSignedInDevices'
import { useSpending } from '~/hooks/useSpending'
import { useThemePreference } from '~/hooks/useThemePreference'
import type { User } from '~/lib/auth'
import { usePreferences } from '~/hooks/usePreferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import * as messages from '~/paraglide/messages.js'
import { AiModeRow } from './AiModeRow'
import { VIEW_ROW } from './profile-classes'
import type { ProfileViewName } from './profile-views'
import { ProfileViewLink } from './ProfileViewLink'
import { ProfileViewRow } from './ProfileViewRow'
import { THEME_LABELS } from './theme-labels'

/** Profile on a phone: one short list that fits the screen; coming back from a section refocuses its row. */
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

  const period = PERIOD_OPTIONS.find((option) => option.id === defaultPeriod)?.label ?? ''
  return (
    <div ref={root} className="flex flex-col gap-4 border-t border-border-light px-5 pt-4 pb-6 sm:px-7">
      <ProfileViewLink view="details" className={`${VIEW_ROW} gap-3.5`}>
        <Avatar name={user.name} className="size-12 text-base" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg text-ink">{user.name}</span>
          <span className="block truncate text-sm text-foreground-secondary">{user.email}</span>
        </span>
        <Icon name="chevron-right" className="size-4 shrink-0 text-foreground-muted" />
        <span className="sr-only">{messages.profile_home_details_sr()}</span>
      </ProfileViewLink>

      <AiModeRow />

      <ul className="divide-y divide-border-light">
        <ProfileViewRow view="appearance" icon="sun" label={messages.profile_appearance_title()} value={`${THEME_LABELS[theme]()} · ${period}`} />
        <ProfileViewRow
          view="security"
          icon="key"
          label={messages.profile_security_title()}
          value={devices === null ? '' : devices === 1 ? messages.profile_devices_only_this() : messages.profile_home_devices_count({ count: devices })}
        />
        <ProfileViewRow
          view="data"
          icon="lock"
          label={messages.profile_data_title()}
          value={user.demo ? messages.profile_home_data_local() : backup === 'on' ? messages.profile_home_data_backed_up() : messages.profile_home_data_encrypted()}
        />
      </ul>

      <button
        type="button"
        onClick={() => void auth.logout().then(() => navigate({ to: '/', replace: true }))}
        className="btn btn-ghost -ml-3 self-start px-3 text-md"
      >
        <Icon name="logout" className="size-5" />
        {messages.common_sign_out()}
      </button>
    </div>
  )
}
