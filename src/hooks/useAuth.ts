import { useEffect, useSyncExternalStore } from 'react'
import { authStore, ensureSession, login, logout, register } from '~/lib/auth-client'

/**
 * Current session plus auth actions. During SSR and the first client render the
 * status is 'unknown'; the effect then resolves it from the stored token.
 */
export function useAuth() {
  const state = useSyncExternalStore(authStore.subscribe, authStore.getSnapshot, authStore.getServerSnapshot)

  useEffect(() => {
    void ensureSession()
  }, [])

  return { ...state, login, register, logout }
}
