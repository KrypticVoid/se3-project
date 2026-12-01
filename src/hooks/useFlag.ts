import { useContext } from 'react'
import { FlagsContext } from '~/components/app/flags-context'
import type { FlagKey } from '~/lib/flags'

/** Whether a feature is on for this account. The server enforces it too; this only decides what to show. */
export function useFlag(key: FlagKey): boolean {
  return useContext(FlagsContext)[key]
}
