import { useSyncExternalStore } from 'react'
import { getThemePreference, themeStore, type ThemePreference } from '~/lib/theme'

/** The theme as chosen (light, dark or the device's), kept live when it changes elsewhere. */
export function useThemePreference(): ThemePreference {
  useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  return getThemePreference()
}
