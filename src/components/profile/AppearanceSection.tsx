import { useReducer } from 'react'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { useThemePreference } from '~/hooks/useThemePreference'
import { usePreferences } from '~/hooks/usePreferences'
import { setPreferences } from '~/lib/preferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { setThemePreference } from '~/lib/theme'
import { ProfileSection } from './ProfileSection'
import { SwitchRow } from './SwitchRow'
import { THEME_LABELS } from './theme-labels'

/** How ORORA looks and opens on this device. */
export function AppearanceSection({ className }: { className?: string }) {
  const { defaultPeriod, shortcuts } = usePreferences()
  const theme = useThemePreference()
  // "Auto" on a device already showing that theme changes nothing the store sees: re-render anyway.
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  return (
    <ProfileSection id="appearance-title" title="Appearance" className={className}>
      <p className="text-sm text-foreground-muted">Saved on this device.</p>
      <div className="mt-4">
        <Segmented
          label="Theme"
          value={theme}
          onChange={(v) => {
            setThemePreference(v)
            rerender()
          }}
          options={(['light', 'dark', 'system'] as const).map((value) => ({ value, label: THEME_LABELS[value] }))}
        />
      </div>
      <SelectField
        id="default-period"
        label="Open the dashboard on"
        value={defaultPeriod}
        onChange={(v) => setPreferences({ defaultPeriod: v })}
        options={PERIOD_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
      />
      {/* Touch screens have no keyboard to press it on. */}
      <SwitchRow
        className="mt-3 pointer-coarse:hidden"
        title="Keyboard shortcut"
        detail={
          <>
            Press <kbd className="rounded border border-border px-1 font-mono text-xs">N</kbd> anywhere to add a transaction.
          </>
        }
        checked={shortcuts}
        onChange={(on) => setPreferences({ shortcuts: on })}
      />
    </ProfileSection>
  )
}
