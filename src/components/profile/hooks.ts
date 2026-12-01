import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { sessionCount } from '~/lib/auth-client'
import { getThemePreference, themeStore, type ThemePreference } from '~/lib/theme'

export const THEME_LABELS: Record<ThemePreference, string> = { light: 'Light', dark: 'Dark', system: 'Auto' }

/** The theme as chosen (light, dark or following the device), kept live when it changes elsewhere (the header toggle, the OS). */
export function useThemePreference(): ThemePreference {
  useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  return getThemePreference()
}

/**
 * How many devices are signed in to the account, this one included: null
 * while checking or if it can't be told. Asked again whenever the page comes
 * back into view (another device may have signed in or out meanwhile) and
 * when `refresh` is called (after signing the others out).
 */
export function useSignedInDevices(): { devices: number | null; refresh: () => void } {
  const [devices, setDevices] = useState<number | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = () =>
      sessionCount().then(
        (n) => !cancelled && setDevices(n),
        () => !cancelled && setDevices(null),
      )
    void load()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [nonce])

  const refresh = useCallback(() => setNonce((n) => n + 1), [])
  return { devices, refresh }
}
