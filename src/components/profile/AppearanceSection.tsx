import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useReducer } from 'react'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { useThemePreference } from '~/hooks/useThemePreference'
import { usePreferences } from '~/hooks/usePreferences'
import { setPreferences } from '~/lib/preferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { setThemePreference } from '~/lib/theme'
import * as messages from '~/paraglide/messages.js'
import { ProfileSection } from './ProfileSection'
import { SwitchRow } from './SwitchRow'
import { THEME_LABELS } from './theme-labels'

/** How ORORA looks and opens on this device. */
export function AppearanceSection({ className }: { className?: string }) {
  const { defaultPeriod, shortcuts } = usePreferences()
  const theme = useThemePreference()
  // "Auto" on a device already showing that theme changes nothing the store sees: re-render anyway.
  const [, rerender] = useReducer((previous: number) => previous + 1, 0)
  return (
    <ProfileSection id="appearance-title" title={messages.profile_appearance_title()} className={className}>
      <p className="text-sm text-foreground-muted">{messages.profile_appearance_saved_here()}</p>
      <div className="mt-4">
        <Segmented
          label={messages.profile_appearance_theme_label()}
          value={theme}
          onChange={(next) => {
            setThemePreference(next)
            rerender()
          }}
          options={(['light', 'dark', 'system'] as const).map((value) => ({ value, label: THEME_LABELS[value]() }))}
        />
      </div>
      <SelectField
        id="default-period"
        label={messages.profile_appearance_period_label()}
        value={defaultPeriod}
        onChange={(next) => setPreferences({ defaultPeriod: next })}
        options={PERIOD_OPTIONS.map((option) => ({ value: option.id, label: option.label }))}
      />
      {/* Touch screens have no keyboard to press it on. */}
      <SwitchRow
        className="mt-3 pointer-coarse:hidden"
        title={messages.profile_appearance_shortcut_title()}
        detail={
          <ParaglideMessage
            message={messages.profile_appearance_shortcut_detail}
            inputs={{ shortcut: 'N' }}
            markup={{ kbd: ({ children }) => <kbd className="rounded border border-border px-1 font-mono text-xs">{children}</kbd> }}
          />
        }
        checked={shortcuts}
        onChange={(on) => setPreferences({ shortcuts: on })}
      />
    </ProfileSection>
  )
}
