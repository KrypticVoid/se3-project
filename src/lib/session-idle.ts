import { IDLE_SIGN_OUT_MS } from './auth'

/** "Still there?" shows this long before the sign-out. */
export const IDLE_WARNING_MS = 60_000
/** Tells the server someone is here at most this often. */
export const ACTIVITY_PING_MS = 60_000

const LAST_ACTIVITY_KEY = 'orora.last-activity'

export type IdleState = { phase: 'active' } | { phase: 'warning'; secondsLeft: number } | { phase: 'ended' }

export function idleState(lastActivity: number, now: number): IdleState {
  const left = lastActivity + IDLE_SIGN_OUT_MS - now
  if (left <= 0) return { phase: 'ended' }
  if (left <= IDLE_WARNING_MS) return { phase: 'warning', secondsLeft: Math.ceil(left / 1000) }
  return { phase: 'active' }
}

export const sameIdleState = (a: IdleState, b: IdleState) =>
  a.phase === b.phase && (a.phase !== 'warning' || a.secondsLeft === (b as typeof a).secondsLeft)

// For a browser that blocks storage.
let inMemory = 0

/** Shared by every tab of this browser. */
export function markActive(now = Date.now()) {
  inMemory = now
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now))
  } catch {
    // Storage blocked: this tab keeps its own.
  }
}

/** A missing stamp, or one from the future, counts as now. */
export function lastActivity(now = Date.now()) {
  let last = inMemory
  try {
    last = Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || 0
  } catch {
    // Storage blocked: this tab's own.
  }
  if (last > 0 && last <= now) return last
  markActive(now)
  return now
}
