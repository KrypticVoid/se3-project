import { useReducer } from 'react'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { setPreferences, usePreferences } from '~/lib/preferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Period } from '~/lib/spending/schema'
import { setThemePreference, type ThemePreference } from '~/lib/theme'
import { THEME_LABELS, useThemePreference } from './hooks'
import { Section, SwitchRow } from './parts'

/** How ORORA looks and opens on this device: the theme, the period the dashboard starts on, and the add shortcut. */
export function AppearanceSection({ className }: { className?: string }) {
  const { defaultPeriod, shortcuts } = usePreferences()
  const theme = useThemePreference()
  // Picking "Auto" when the device already shows that theme changes nothing the theme store sees: re-render anyway.
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  return (
    <Section id="appearance-title" title="Appearance" className={className}>
      <p className="text-sm text-foreground-muted">Saved on this device.</p>
      <div className="mt-4">
        <Segmented
          label="Theme"
          value={theme}
          onChange={(v) => {
            setThemePreference(v as ThemePreference)
            rerender()
          }}
          options={(['light', 'dark', 'system'] as const).map((value) => ({ value, label: THEME_LABELS[value] }))}
        />
      </div>
      <SelectField
        id="default-period"
        label="Open the dashboard on"
        value={defaultPeriod}
        onChange={(v) => setPreferences({ defaultPeriod: v as Period })}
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
    </Section>
  )
}
