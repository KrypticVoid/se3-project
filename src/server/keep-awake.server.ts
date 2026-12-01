import '@tanstack/react-start/server-only'

// Render's free plan sleeps after 15 idle minutes. Visiting the public address (localhost doesn't
// count) every 10 minutes keeps it awake; ORORA_KEEP_AWAKE=false lets it sleep.
const VISIT_EVERY_MS = 10 * 60 * 1000

let timer: ReturnType<typeof setInterval> | null = null

/** Starts once; later calls do nothing. Returns a stop function, for tests. */
export function keepAwake(everyMs = VISIT_EVERY_MS): () => void {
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
