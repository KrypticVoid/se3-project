import { useContext, useEffect, useState, type ReactNode } from 'react'
import { apiRequest } from '~/lib/api'
import { DEFAULT_FLAGS, FLAG_KEYS, flagsResponseSchema, type FlagKey, type Flags } from '~/lib/flags'
import { registerSignOutCleanup } from '~/lib/session-reset'
import { FlagsContext, FlagsReadyContext } from './flags-context'

/** Asked once per account per page load; the server decides (src/server/flags.server.ts). */
const answers = new Map<string, Promise<Flags>>()
// Asked again after signing in again: the answer may have changed meanwhile.
registerSignOutCleanup(() => answers.clear())

function loadFlags(userId: string): Promise<Flags> {
  let pending = answers.get(userId)
  if (!pending) {
    pending = apiRequest('/api/flags')
      .then((body) => {
        const { flags } = flagsResponseSchema.parse(body)
        return Object.fromEntries(FLAG_KEYS.map((key) => [key, flags[key] ?? DEFAULT_FLAGS[key]])) as Flags
      })
      .catch((error: unknown) => {
        // Defaults (gated features stay hidden), and ask again next time.
        console.warn('[flags] couldn’t load feature flags; using the defaults', error)
        answers.delete(userId)
        return DEFAULT_FLAGS
      })
    answers.set(userId, pending)
  }
  return pending
}

/** The signed-in account's feature flags. Gated features stay hidden until the answer arrives. */
export function FlagsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [flags, setFlags] = useState<Flags>(DEFAULT_FLAGS)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    void loadFlags(userId).then((loaded) => {
      if (cancelled) return
      setFlags(loaded)
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [userId])
  return (
    <FlagsReadyContext.Provider value={ready}>
      <FlagsContext.Provider value={flags}>{children}</FlagsContext.Provider>
    </FlagsReadyContext.Provider>
  )
}

/** Whether a feature is on for this account. The server enforces it too; this only decides what to show. */
export function useFlag(key: FlagKey): boolean {
  return useContext(FlagsContext)[key]
}

/** Whether the account's flags have arrived (a failed load counts: the defaults are the answer then). */
export function useFlagsReady(): boolean {
  return useContext(FlagsReadyContext)
}
