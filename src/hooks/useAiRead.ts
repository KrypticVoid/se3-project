import { useCallback, useEffect, useMemo, useState } from 'react'
import { loadRead, prepareRead, readyRead } from '~/lib/ai/client'
import type { AiRead } from '~/lib/ai/read'
import { ApiError } from '~/lib/api'
import type { Dashboard } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import { useAiMode } from './useAiMode'
import { useSpending } from './useSpending'

export type ReadView =
  /** AI is off or unavailable, or the customer said no: the app's own notes only. */
  | { mode: 'hidden' }
  /** Not asked yet: send nothing until they say yes. */
  | { mode: 'offer' }
  | { mode: 'loading' }
  | { mode: 'ready'; read: AiRead }
  | { mode: 'error'; message: string }

// "Not here" rather than "try again"; 'aborted' means AI was just turned off.
const QUIET = new Set(['ai_unavailable', 'feature_off', 'unauthorized', 'aborted'])

/** ORORA's read of the period, once AI mode is on and the customer has said yes; read once per visit. */
export function useAiRead(dashboard: Dashboard) {
  const { on: aiOn, read: aiRead, setRead } = useAiMode()
  const { user } = useSpending()
  // An empty period has nothing to read: nothing is offered or sent.
  const on = aiOn && aiRead === true && dashboard.transactions.length > 0
  const prepared = useMemo(() => (on ? prepareRead(user.id, dashboard) : null), [on, user.id, dashboard])
  const [outcome, setOutcome] = useState<{ key: string; read: AiRead | null; error: ApiError | null } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!prepared || readyRead(prepared)) return
    let cancelled = false
    // A short pause, so a burst of rebuilds asks once.
    const timer = setTimeout(() => {
      loadRead(prepared).then(
        (read) => !cancelled && setOutcome({ key: prepared.key, read, error: null }),
        (error: unknown) =>
          !cancelled &&
          setOutcome({ key: prepared.key, read: null, error: error instanceof ApiError ? error : new ApiError(messages.ai_read_error(), 'unknown_error') }),
      )
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [prepared, attempt])

  // Turned off: forget the last attempt, so turning it back on starts clean.
  useEffect(() => {
    if (!on) setOutcome(null)
  }, [on])

  const retry = useCallback(() => setAttempt((previous) => previous + 1), [])
  const answer = useCallback((yes: boolean) => setRead(yes, 'overview'), [setRead])

  let view: ReadView
  if (!aiOn || aiRead === false || dashboard.transactions.length === 0) view = { mode: 'hidden' }
  else if (aiRead === null || !prepared) view = { mode: 'offer' }
  else {
    const mine = outcome?.key === prepared.key ? outcome : null
    const read = readyRead(prepared) ?? mine?.read ?? null
    if (read) view = { mode: 'ready', read }
    else if (mine?.error && QUIET.has(mine.error.code)) view = { mode: 'hidden' }
    else if (mine?.error) view = { mode: 'error', message: mine.error.message }
    else view = { mode: 'loading' }
  }
  return { view, retry, answer }
}
