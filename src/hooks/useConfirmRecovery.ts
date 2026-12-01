import { useState } from 'react'
import { ApiError } from '~/lib/api'
import { confirmRecoverySaved, recoveryNotice } from '~/lib/auth-client'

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
    } catch (e) {
      if (e instanceof ApiError && e.code === 'recovery_replaced') {
        recoveryNotice.dismiss()
        onReplaced()
        return
      }
      setError(e instanceof Error && e.message ? e.message : 'That didn’t go through. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return { saved, setSaved, busy, error, confirm }
}
