import { useSyncExternalStore } from 'react'
import { recoveryNotice } from '~/lib/auth-client'

/** The new recovery code this device holds for the account, until it's confirmed as kept. */
export function useRecoveryCode() {
  return useSyncExternalStore(recoveryNotice.subscribe, recoveryNotice.getSnapshot, recoveryNotice.getServerSnapshot)
}
