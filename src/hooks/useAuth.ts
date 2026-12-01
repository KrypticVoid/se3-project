import { useEffect, useSyncExternalStore } from 'react'
import { authStore, ensureSession, login, logout, register } from '~/lib/auth-client'

/** The session and auth actions; 'unknown' until the stored token is checked after the first render. */
export function useAuth() {
  const state = useSyncExternalStore(authStore.subscribe, authStore.getSnapshot, authStore.getServerSnapshot)

  useEffect(() => {
    void ensureSession()
  }, [])

  return { ...state, login, register, logout }
}
