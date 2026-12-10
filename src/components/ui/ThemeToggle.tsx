import { useSyncExternalStore } from 'react'
import { setTheme, themeStore } from '~/lib/theme'
import { m } from '~/paraglide/messages.js'
import { Icon } from './Icon'

export function ThemeToggle() {
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  const dark = theme === 'dark'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === null ? undefined : dark}
      aria-label={m.ui_theme_toggle_label()}
      title={dark ? m.ui_theme_toggle_to_light_title() : m.ui_theme_toggle_to_dark_title()}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className="btn btn-ghost size-10 p-0"
    >
      {/* Both icons render on the server; CSS shows the right one before hydration. */}
      <Icon name="moon" className="size-5 dark:hidden" />
      <Icon name="sun" className="hidden size-5 dark:block" />
    </button>
  )
}
