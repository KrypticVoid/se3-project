import { useCallback } from 'react'
import { errorText } from '~/lib/error-text'
import * as messages from '~/paraglide/messages.js'
import { useToast } from './useToast'

/** Runs an async action and reports a failure as an error toast instead of failing silently. */
export function useSafeAction() {
  const { notify } = useToast()
  return useCallback(
    async (task: () => Promise<unknown>, failure: string = messages.shell_action_failed()) => {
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
