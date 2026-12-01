import { useContext } from 'react'
import { FlagsReadyContext } from '~/components/app/flags-context'

/** Whether the account's flags have arrived; a failed load counts, as the defaults are the answer then. */
export function useFlagsReady(): boolean {
  return useContext(FlagsReadyContext)
}
