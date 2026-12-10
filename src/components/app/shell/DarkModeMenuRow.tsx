import { useId, useSyncExternalStore } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { setTheme, themeStore } from '~/lib/theme'
import * as messages from '~/paraglide/messages.js'

/** Dark mode in the account menu on phones, where the masthead has no theme toggle; the row toggles it. */
export function DarkModeMenuRow() {
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  const titleId = useId()
  return (
    <label className="menu-item cursor-pointer justify-between lg:hidden">
      <span className="flex items-center gap-[0.65rem]">
        <Icon name="moon" className="size-4.5 text-foreground-muted" />
        <span id={titleId}>{messages.shell_menu_dark_mode()}</span>
      </span>
      <Switch size="sm" checked={theme === 'dark'} onChange={(dark) => setTheme(dark ? 'dark' : 'light')} labelledBy={titleId} />
    </label>
  )
}
