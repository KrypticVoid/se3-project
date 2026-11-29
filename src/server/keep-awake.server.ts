import '@tanstack/react-start/server-only'

/*
 * Render's free plan puts a web service to sleep after 15 minutes without a
 * visitor, and the next one waits about a minute for it to wake. On Render
 * (which sets RENDER_EXTERNAL_URL), the server visits its own public address
 * every 10 minutes, so it never sleeps. Requests going out and back in through
 * Render's edge count as visits; requests to localhost wouldn't.
 *
 * Awake around the clock, one service uses about 730 of the 750 free instance
 * hours Render gives a workspace each month. Set ORORA_KEEP_AWAKE=false to let
 * it sleep again.
 */

const EVERY_MS = 10 * 60 * 1000

let timer: ReturnType<typeof setInterval> | null = null

/** Starts the visits once (later calls do nothing). Returns a way to stop them, for tests. */
export function keepAwake(everyMs = EVERY_MS): () => void {
  const stop = () => {
    if (timer) clearInterval(timer)
    timer = null
  }
  if (timer) return stop
  const base = process.env.RENDER_EXTERNAL_URL
  if (!base || process.env.ORORA_KEEP_AWAKE === 'false' || process.env.NODE_ENV !== 'production') return stop

  let url: string
  try {
    url = new URL('/api/health', base).href
  } catch {
    console.warn('[keep-awake] RENDER_EXTERNAL_URL isn’t a web address, so the site may sleep when idle.')
    return stop
  }
  timer = setInterval(() => {
    fetch(url, { headers: { 'user-agent': 'orora-keep-awake' }, signal: AbortSignal.timeout(30_000) }).catch((error: unknown) =>
      console.warn('[keep-awake] visit failed:', error instanceof Error ? error.message : error),
    )
  }, everyMs)
  // Never the reason the process stays up when it's asked to stop.
  timer.unref()
  console.info(`[keep-awake] visiting ${url} every ${everyMs >= 60_000 ? `${everyMs / 60_000} minutes` : `${everyMs} ms`}`)
  return stop
}
