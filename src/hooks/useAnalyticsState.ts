import { useSyncExternalStore } from 'react'
import { analyticsStore } from '~/lib/analytics'

export function useAnalyticsState() {
  return useSyncExternalStore(analyticsStore.subscribe, analyticsStore.getSnapshot, analyticsStore.getServerSnapshot)
}
