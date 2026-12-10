import { useCallback, useEffect, useState } from 'react'
import { sessionCount } from '~/lib/auth-client'

/** Devices signed in, this one included; null while checking. Asked again when the page is shown. */
export function useSignedInDevices(): { devices: number | null; refresh: () => void } {
  const [devices, setDevices] = useState<number | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = () =>
      sessionCount().then(
        (count) => !cancelled && setDevices(count),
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

  const refresh = useCallback(() => setNonce((previous) => previous + 1), [])
  return { devices, refresh }
}
