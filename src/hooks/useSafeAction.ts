import { useCallback } from 'react'
import { errorText } from '~/lib/error-text'
import { useToast } from './useToast'

/** Runs an async action and reports a failure as an error toast instead of failing silently. */
export function useSafeAction() {
  const { notify } = useToast()
  return useCallback(
    async (task: () => Promise<unknown>, failure = 'That didn’t save. Please try again.') => {
      try {
        await task()
        return true
      } catch (error) {
        notify({ tone: 'error', message: errorText(error, failure) })
        return false
      }
    },
    [notify],
  )
}
