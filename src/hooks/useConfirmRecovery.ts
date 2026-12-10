import { useState } from 'react'
import { ApiError } from '~/lib/api'
import { confirmRecoverySaved, recoveryNotice } from '~/lib/auth-client'
import { errorText } from '~/lib/error-text'
import * as messages from '~/paraglide/messages.js'

/** "I've saved it" for a code on screen; a code replaced since on another device calls `onReplaced`. */
export function useConfirmRecovery(code: string, onReplaced: () => void) {
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    if (!saved || busy) return
    setBusy(true)
    setError(null)
    try {
      await confirmRecoverySaved(code)
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'recovery_replaced') {
        recoveryNotice.dismiss()
        onReplaced()
        return
      }
      setError(errorText(failure, messages.welcome_error_generic()))
    } finally {
      setBusy(false)
    }
  }

  return { saved, setSaved, busy, error, confirm }
}
