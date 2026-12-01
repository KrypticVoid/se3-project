import { useSyncExternalStore } from 'react'
import { PREFERENCE_DEFAULTS, readPreferences, subscribeToPreferences, type Preferences } from '~/lib/preferences'

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribeToPreferences, readPreferences, () => PREFERENCE_DEFAULTS)
}
