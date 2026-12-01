import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSpending } from '~/hooks/useSpending'
import { loadRead, prepareRead, readyRead } from '~/lib/ai/client'
import type { AiRead } from '~/lib/ai/read'
import { ApiError } from '~/lib/api'
import type { Dashboard } from '~/lib/spending/insights'
import { useAiMode } from './useAiMode'

export type ReadView =
  /** The flag or AI mode is off, the server has no model, or the customer said no: the app's own notes only. */
  | { mode: 'hidden' }
  /** Not asked yet: offer it, and send nothing until they say yes. */
  | { mode: 'offer' }
  | { mode: 'loading' }
  | { mode: 'ready'; read: AiRead }
  | { mode: 'error'; message: string }

/** Errors that mean "not here", not "try again": the read just stays out of the way. 'aborted': AI was just turned off. */
const QUIET = new Set(['ai_unavailable', 'feature_off', 'unauthorized', 'aborted'])

/**
 * ORORA's read of the dashboard's period, for the overview: written by Claude
 * from the period's summaries (src/lib/ai/read.ts), only while AI mode is on
 * and once the customer has said yes to the read. The same data is read once
 * per visit; a change to it (a new period, a budget, a sync) asks again after
 * a short pause.
 */
export function useAiRead(d: Dashboard) {
  const { on: aiOn, read: aiRead, setRead } = useAiMode()
  const { user } = useSpending()
  // An empty period has nothing to read: nothing is offered or sent.
  const on = aiOn && aiRead === true && d.transactions.length > 0
  const prepared = useMemo(() => (on ? prepareRead(user.id, d) : null), [on, user.id, d])
  const [outcome, setOutcome] = useState<{ key: string; read: AiRead | null; error: ApiError | null } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!prepared || readyRead(prepared)) return
    let cancelled = false
    // A short pause, so a burst of rebuilds (a sync, a backup catch-up) asks once.
    const timer = setTimeout(() => {
      loadRead(prepared).then(
        (read) => !cancelled && setOutcome({ key: prepared.key, read, error: null }),
        (error: unknown) =>
          !cancelled &&
          setOutcome({ key: prepared.key, read: null, error: error instanceof ApiError ? error : new ApiError('ORORA’s read didn’t arrive.', 'unknown_error') }),
      )
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [prepared, attempt])

  // Turned off: forget how the last attempt went (a stopped read), so turning it back on starts clean.
  useEffect(() => {
    if (!on) setOutcome(null)
  }, [on])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const answer = useCallback((yes: boolean) => setRead(yes, 'overview'), [setRead])

  let view: ReadView
  if (!aiOn || aiRead === false || d.transactions.length === 0) view = { mode: 'hidden' }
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
