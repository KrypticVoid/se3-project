import { apiErrorSchema, signOutReasonSchema, type SignOutReason } from './auth'
import { apiRequest } from './api'

// The browser's side of the session stream (src/server/session-events.server.ts):
// how a device hears, within about a second, that its session was ended from
// elsewhere (signed out from another device, a password changed or reset, the
// account closed).
//
// - One tab per browser holds the stream: tabs share the session cookie, so one
//   is enough, and a browser allows only six connections per site over HTTP/1.1.
//   Web Locks pick it; when that tab closes, the next one takes over.
// - The stream is read with fetch, not EventSource, to see the 401 that says why
//   and to choose when to reconnect.
// - Coming back to the page (shown, focused, online again, back from the
//   back-forward cache) asks the server once, in every tab, so a device that was
//   asleep or offline finds out as soon as it wakes.
// - If something between here and the server holds the stream back, this page
//   asks once a minute instead.
//
// Signing out itself is the caller's job (src/lib/auth-client.ts endSession).

const EVENTS_PATH = '/api/auth/events'
const SESSION_PATH = '/api/auth/session'
const LOCK_NAME = 'orora:session-watch'

/** The server pings every 25 s; two missed in a row means the connection died quietly. */
const WATCHDOG_MS = 60_000
/** The server says 'ready' at once; if it doesn't arrive, something is buffering the stream. */
const READY_TIMEOUT_MS = 10_000
/** A stream that lasted this long was healthy: the next drop retries from the shortest wait. */
const HEALTHY_MS = 60_000
/** At most one "am I still signed in?" per tab this often, however many events ask. */
const CHECK_EVERY_MS = 15_000
/** Without a usable stream: ask this often while the page is visible. */
const POLL_MS = 60_000
/** No real event comes close; more without a blank line means it isn't our stream. */
const MAX_BUFFER = 64 * 1024

/* --------------------------------------------------------------- pure parts */

export type SseEvent = { event: string; data: string }

/**
 * Split server-sent events out of what has arrived so far. `rest` is an
 * unfinished event, to put in front of the next chunk. Comment lines (": ping")
 * are skipped; an event without data isn't one (as the spec says).
 */
export function parseSse(buffer: string): { events: SseEvent[]; rest: string } {
  // A chunk can end between the \r and \n of one line break: keep the \r for next time.
  const held = buffer.endsWith('\r') ? '\r' : ''
  const text = (held ? buffer.slice(0, -1) : buffer).replace(/\r\n?/g, '\n')
  const blocks = text.split('\n\n')
  const rest = blocks.pop() ?? ''
  const events: SseEvent[] = []
  for (const block of blocks) {
    let event = 'message'
    const data: string[] = []
    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon === -1 ? line : line.slice(0, colon)
      let value = colon === -1 ? '' : line.slice(colon + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'event') event = value
      else if (field === 'data') data.push(value)
    }
    if (data.length) events.push({ event, data: data.join('\n') })
  }
  return { events, rest: rest + held }
}

/** How long to wait before reconnect number `attempt` (from 0): 1 s, 2 s, 4 s … up to 30 s, give or take 30%. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30_000, 1000 * 2 ** Math.max(0, Math.min(attempt, 10)))
  return Math.round(base * (0.7 + 0.6 * random()))
}

/** The reason in an `ended` event's data; one this build doesn't know reads as a plain ending. */
export function reasonFrom(data: string): SignOutReason {
  try {
    const parsed = signOutReasonSchema.safeParse((JSON.parse(data) as { reason?: unknown } | null)?.reason)
    return parsed.success ? parsed.data : 'expired'
  } catch {
    return 'expired'
  }
}

/* ------------------------------------------------------------------ watching */

type Outcome = 'retry' | 'stop' | 'unneeded' | 'buffered'

const running = new Set<() => void>()

/**
 * Watch this browser's session until the returned function is called. Calls
 * `onEnded` once if the server says the session ended. (A 401 from the check
 * signs out through apiRequest instead: src/lib/api.ts.)
 */
export function startSessionWatch(onEnded: (reason: SignOutReason) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const stopped = new AbortController()
  /** This tab's turn at the stream: waiting for the lock, or holding it. */
  let turn: AbortController | null = null
  /** Cut the wait before the next reconnect short (the page came back, or the network did). */
  let wake: (() => void) | null = null
  /** False once the stream proved unusable (buffered) or unneeded (the demo account). */
  let streaming = true
  let poll: ReturnType<typeof setInterval> | null = null
  let lastCheck = Date.now()
  let ended = false

  const end = (reason: SignOutReason) => {
    if (ended || stopped.signal.aborted) return
    ended = true
    onEnded(reason)
  }

  /** Ask once whether the session still stands. */
  function check() {
    const now = Date.now()
    if (stopped.signal.aborted || now - lastCheck < CHECK_EVERY_MS) return
    lastCheck = now
    void apiRequest(SESSION_PATH).catch(() => undefined)
  }

  function startPolling() {
    poll ??= setInterval(() => {
      if (document.visibilityState === 'visible') check()
    }, POLL_MS)
  }

  /** Wait `ms`, or until woken, or until this turn ends. */
  function pause(signal: AbortSignal, ms: number) {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', done)
        if (wake === done) wake = null
        resolve()
      }
      const timer = Number.isFinite(ms) ? setTimeout(done, ms) : undefined
      signal.addEventListener('abort', done, { once: true })
      wake = done
    })
  }

  /** One connection, read until it ends. */
  async function connect(signal: AbortSignal): Promise<Outcome> {
    const attempt = new AbortController()
    const abort = () => attempt.abort()
    signal.addEventListener('abort', abort, { once: true })
    let buffered = false
    let watchdog: ReturnType<typeof setTimeout> | undefined
    let readyTimer: ReturnType<typeof setTimeout> | undefined
    // Any bytes at all (pings included) prove the connection is alive. Also bounds a request that never answers.
    const alive = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(abort, WATCHDOG_MS)
    }
    try {
      alive()
      const response = await fetch(EVENTS_PATH, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { accept: 'text/event-stream' },
        signal: attempt.signal,
      })
      // Nothing can end this session from elsewhere (the shared demo account).
      if (response.status === 204) return 'unneeded'
      if (response.status === 401) {
        const body = apiErrorSchema.safeParse(await response.json().catch(() => null))
        end((body.success && body.data.error.reason) || 'expired')
        return 'stop'
      }
      if (!response.ok || !response.body) return 'retry'

      let ready = false
      readyTimer = setTimeout(() => {
        if (ready) return
        buffered = true
        abort()
      }, READY_TIMEOUT_MS)
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        // The server closed it (its time limit, or a restart): connect again.
        if (done) return 'retry'
        alive()
        const parsed = parseSse(buffer + value)
        buffer = parsed.rest
        if (buffer.length > MAX_BUFFER) return 'retry'
        for (const { event, data } of parsed.events) {
          if (event === 'ready') ready = true
          if (event === 'ended') {
            end(reasonFrom(data))
            return 'stop'
          }
        }
      }
    } catch {
      if (buffered) return 'buffered'
      return signal.aborted ? 'stop' : 'retry'
    } finally {
      clearTimeout(watchdog)
      clearTimeout(readyTimer)
      signal.removeEventListener('abort', abort)
      // Closes the connection if it's still open.
      attempt.abort()
    }
  }

  /** Hold the stream for as long as this turn lasts, reconnecting with growing waits. */
  async function stream(signal: AbortSignal): Promise<Outcome> {
    let attempt = 0
    while (!signal.aborted) {
      if (!navigator.onLine) {
        await pause(signal, Infinity)
        continue
      }
      const opened = Date.now()
      const outcome = await connect(signal)
      if (outcome !== 'retry') return outcome
      if (Date.now() - opened >= HEALTHY_MS) attempt = 0
      await pause(signal, backoffDelay(attempt++))
    }
    return 'stop'
  }

  /** Take this tab's turn: wait for the lock, then hold the stream. */
  function lead() {
    if (turn || !streaming || stopped.signal.aborted) return
    const mine = new AbortController()
    turn = mine
    const run = () => stream(mine.signal)
    // Without Web Locks (very old browsers), every tab streams.
    const held = async (): Promise<Outcome> =>
      navigator.locks?.request ? await navigator.locks.request(LOCK_NAME, { signal: mine.signal }, run) : run()
    void held()
      .then((outcome) => {
        if (outcome === 'unneeded') streaming = false
        if (outcome === 'buffered') {
          streaming = false
          startPolling()
        }
      })
      // An aborted wait for the lock rejects; that's just this turn ending.
      .catch(() => undefined)
      .finally(() => {
        if (turn === mine) turn = null
      })
  }

  /** Give the stream (and the lock) up, e.g. so the page can go into the back-forward cache. */
  function stepDown() {
    turn?.abort()
    turn = null
  }

  const onVisibility = () => {
    if (document.visibilityState !== 'visible') return
    check()
    wake?.()
  }
  const onOnline = () => {
    check()
    wake?.()
  }
  const onFocus = () => check()
  const onPageShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return
    // Back from the back-forward cache: anything could have happened meanwhile.
    lastCheck = 0
    check()
    lead()
  }
  const onPageHide = () => stepDown()

  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', onOnline)
  window.addEventListener('focus', onFocus)
  window.addEventListener('pageshow', onPageShow)
  window.addEventListener('pagehide', onPageHide)
  lead()

  const stop = () => {
    if (stopped.signal.aborted) return
    stopped.abort()
    stepDown()
    if (poll) clearInterval(poll)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', onOnline)
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('pageshow', onPageShow)
    window.removeEventListener('pagehide', onPageHide)
    running.delete(stop)
  }
  running.add(stop)
  return stop
}

// An edited copy of this file replaces this one in development: let go of the old watches.
import.meta.hot?.dispose(() => {
  for (const stop of [...running]) stop()
})
