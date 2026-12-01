import '@tanstack/react-start/server-only'
import type { SignOutReason } from '~/lib/auth'
import type { ActiveSession } from './auth.server'
import type { AccountStore } from './store.server'

/*
 * Telling a device at once that its session ended.
 *
 * Every guarded request already re-checks the database, so a revoked session
 * can't do anything new. But a device that's open keeps its unlocked key and
 * decrypted dashboard until it next asks. So each signed-in browser holds one
 * quiet stream open (GET /api/auth/events, server-sent events; one tab per
 * browser leads, src/lib/session-watch.ts), and the handlers that delete
 * sessions announce exactly which ones ended, and why. The browser then drops
 * its keys and lands on the sign-in page.
 *
 * The hub lives in this process's memory: right for one server (the free plan
 * runs one). With several, a device on another instance would still learn
 * within RECHECK_MS, when its stream checks the database; Postgres
 * LISTEN/NOTIFY would make that instant.
 */

type Watcher = {
  userId: string
  /** Close the stream; with a reason, say why first. */
  end(reason?: SignOutReason): void
}

/** One per browser is normal (tabs share a session); more only where Web Locks are missing. */
const MAX_PER_SESSION = 8
/** Beyond this, new streams are turned away and browsers fall back to checking now and then. */
const MAX_STREAMS = 5000
/** How long the server remembers why a session ended, for the device's next request. */
const REMEMBER_MS = 24 * 60 * 60_000
const MAX_REMEMBERED = 20_000

const byToken = new Map<string, Watcher[]>()
const recentlyEnded = new Map<string, { reason: SignOutReason; at: number }>()

/** Follow one session. Returns the way to stop following it. */
export function watch(tokenHash: string, watcher: Watcher): () => void {
  const list = byToken.get(tokenHash) ?? []
  list.push(watcher)
  byToken.set(tokenHash, list)
  // The oldest is likeliest a connection that died without saying so.
  while (list.length > MAX_PER_SESSION) list.shift()!.end()
  return () => {
    const now = byToken.get(tokenHash)
    const at = now?.indexOf(watcher) ?? -1
    if (!now || at < 0) return
    now.splice(at, 1)
    if (!now.length) byToken.delete(tokenHash)
  }
}

function remember(tokenHash: string, reason: SignOutReason, now: number) {
  recentlyEnded.delete(tokenHash)
  recentlyEnded.set(tokenHash, { reason, at: now })
  if (recentlyEnded.size <= MAX_REMEMBERED) return
  for (const [hash, entry] of recentlyEnded) if (now - entry.at >= REMEMBER_MS) recentlyEnded.delete(hash)
  // Still too many: forget the oldest (a Map keeps insertion order). They'd only lose the reason.
  for (const hash of recentlyEnded.keys()) {
    if (recentlyEnded.size <= MAX_REMEMBERED) break
    recentlyEnded.delete(hash)
  }
}

/** These sessions just ended: tell the devices holding them, and remember why for their next request. */
export function announceEnded(tokenHashes: readonly string[], reason: SignOutReason, now = Date.now()) {
  for (const hash of tokenHashes) {
    remember(hash, reason, now)
    for (const watcher of [...(byToken.get(hash) ?? [])]) watcher.end(reason)
  }
}

/** Why a session ended, if it did in the last day (and this process saw it). */
export function endedReason(tokenHash: string | null, now = Date.now()): SignOutReason | null {
  if (!tokenHash) return null
  const entry = recentlyEnded.get(tokenHash)
  if (!entry) return null
  if (now - entry.at >= REMEMBER_MS) {
    recentlyEnded.delete(tokenHash)
    return null
  }
  return entry.reason
}

/** The message a 401 carries, by reason. */
export function endedMessage(reason: SignOutReason | null): string {
  switch (reason) {
    case 'signed_out_elsewhere':
      return 'You were signed out from another device. Please sign in again.'
    case 'password_changed':
      return 'Your password was changed on another device. Please sign in with the new one.'
    case 'password_reset':
      return 'Your password was reset with your recovery code. Please sign in with the new one.'
    case 'account_closed':
      return 'This account was closed.'
    case 'signed_out':
      return 'You signed out. Please sign in again.'
    default:
      return 'Your session has expired. Please sign in again.'
  }
}

/** How many streams are open (tests, and the cap). */
export function watcherCount() {
  let count = 0
  for (const list of byToken.values()) count += list.length
  return count
}

/** Close every stream without a reason; browsers reconnect. For shutdown, and tests. */
export function closeAllStreams() {
  for (const list of [...byToken.values()]) for (const watcher of [...list]) watcher.end()
}

/** Tests only: forget every remembered reason. */
export function resetSessionEventsForTests() {
  closeAllStreams()
  recentlyEnded.clear()
}

/* ------------------------------------------------------------------ stream */

export type StreamTiming = {
  /** A comment line this often, so proxies (Cloudflare drops idle ones at ~100 s) keep it open. */
  heartbeatMs: number
  /** Check the database this often, in case an ending wasn't announced here (expiry, another instance). */
  recheckMs: number
  /** Close after this long without a reason; the browser reconnects. Bounds forgotten connections. */
  maxAgeMs: number
}

export const STREAM_TIMING: StreamTiming = { heartbeatMs: 25_000, recheckMs: 120_000, maxAgeMs: 30 * 60_000 }

let closesOnShutdown = false
/**
 * The production server (srvx) closes gracefully on SIGTERM, waiting up to 5 s
 * for open responses. Closing the streams at once lets a deploy go through
 * without that wait. Only added when something else already handles the
 * signal, so this never changes whether the process exits.
 */
function closeOnShutdown() {
  if (closesOnShutdown || typeof process === 'undefined' || !process.listenerCount) return
  closesOnShutdown = true
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    if (process.listenerCount(signal) > 0) process.once(signal, closeAllStreams)
  }
}

const encoder = new TextEncoder()

function busy() {
  return Response.json(
    { error: { code: 'busy', message: 'Too many devices are connected right now. Please try again in a moment.' } },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } },
  )
}

/**
 * The text/event-stream for one signed-in browser:
 *
 *   retry: 5000 / event: ready / data: {}     at once (flushes headers; proves nothing buffers it)
 *   : ping                                    every heartbeatMs
 *   event: ended / data: {"reason":"…"}       when the session ends, then the server closes
 *
 * It closes without a reason after maxAgeMs, on server shutdown, or when the
 * browser goes away.
 */
export function openSessionStream(s: AccountStore, active: ActiveSession, request: Request, timing: Partial<StreamTiming> = {}): Response {
  const { heartbeatMs, recheckMs, maxAgeMs } = { ...STREAM_TIMING, ...timing }
  if (watcherCount() >= MAX_STREAMS) return busy()
  closeOnShutdown()

  const hash = active.session.tokenHash
  let stop: () => void = () => {}

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let done = false
      const timers: ReturnType<typeof setTimeout>[] = []
      let unwatch: () => void = () => {}

      const send = (text: string) => {
        if (done) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          // The browser is gone.
          stop()
        }
      }

      // Idempotent: cancel(), the request's abort, a failed write and finish() all end here.
      stop = () => {
        if (done) return
        done = true
        for (const timer of timers) clearTimeout(timer)
        unwatch()
        request.signal.removeEventListener('abort', stop)
      }

      const finish = (reason?: SignOutReason) => {
        if (done) return
        if (reason) send(`event: ended\ndata: ${JSON.stringify({ reason })}\n\n`)
        stop()
        try {
          controller.close()
        } catch {
          // Already closed or cancelled.
        }
      }

      // Timers never keep the process alive on their own (or `node --test` from exiting).
      const every = (ms: number, fn: () => void) => {
        const timer = setInterval(fn, ms)
        timer.unref?.()
        timers.push(timer)
      }

      send('retry: 5000\nevent: ready\ndata: {}\n\n')
      unwatch = watch(hash, { userId: active.user.id, end: finish })
      request.signal.addEventListener('abort', stop, { once: true })
      // Gone before it started: set nothing up.
      if (request.signal.aborted) return finish()

      // Ended between the session check and now: the announcement came before this watcher.
      const already = endedReason(hash)
      if (already) return finish(already)

      every(heartbeatMs, () => send(': ping\n\n'))
      every(recheckMs, () => {
        // store.session, not currentSession: an idle stream mustn't keep the session alive.
        void s.session(hash).then(
          (row) => {
            if (!row || row.expiresAt <= Date.now()) finish(endedReason(hash) ?? 'expired')
          },
          () => undefined, // The database blinked: try again next time.
        )
      })
      const maxAge = setTimeout(() => finish(), maxAgeMs)
      maxAge.unref?.()
      timers.push(maxAge)
    },
    cancel() {
      stop()
    },
  })

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform: proxies mustn't compress or buffer it.
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
