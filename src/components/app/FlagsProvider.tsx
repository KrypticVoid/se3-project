import { useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_FLAGS, type Flags } from '~/lib/flags'
import { loadFlags } from '~/lib/flags-client'
import { FlagsContext, FlagsReadyContext } from './flags-context'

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
