import { useSyncExternalStore } from 'react'
import { setTheme, themeStore } from '~/lib/theme'
import { Icon } from './Icon'

/** Light / dark switch. Defaults to the OS setting until the customer picks one. */
export default function ThemeToggle() {
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  const dark = theme === 'dark'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === null ? undefined : dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className="btn btn-ghost size-10 p-0"
    >
      {/* Both icons render on the server; CSS shows the right one before hydration. */}
      <Icon name="moon" className="size-5 dark:hidden" />
      <Icon name="sun" className="hidden size-5 dark:block" />
    </button>
  )
}
