import { parseSse, type SseEvent } from '~/lib/session-watch'

/**
 * Tests only: reads a text/event-stream Response the way the browser does
 * (with the browser's own parser, so both ends of the wire format are tested
 * together), with timeouts so a missing event fails instead of hanging.
 */
export function readStream(response: Response) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let raw = ''
  let buffer = ''
  let done = false
  const pending: SseEvent[] = []
  // A read that timed out is kept, not dropped, so its chunk isn't lost.
  let reading: Promise<ReadableStreamReadResult<string>> | null = null

  async function pull(ms: number): Promise<'data' | 'done' | 'timeout'> {
    reading ??= reader.read()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), Math.max(0, ms))
    })
    const result = await Promise.race([reading, timeout])
    clearTimeout(timer)
    if (result === 'timeout') return 'timeout'
    reading = null
    if (result.done) {
      done = true
      return 'done'
    }
    raw += result.value
    const parsed = parseSse(buffer + result.value)
    buffer = parsed.rest
    pending.push(...parsed.events)
    return 'data'
  }

  return {
    /** The next event (pings are skipped). Fails if none comes within `ms` or the stream ends. */
    async next(ms = 1000): Promise<SseEvent> {
      const until = Date.now() + ms
      while (!pending.length) {
        if (done) throw new Error('the stream ended')
        if ((await pull(until - Date.now())) === 'timeout') throw new Error(`no event within ${ms} ms`)
      }
      return pending.shift()!
    },
    /** Whether the raw text (comments included) shows `text` within `ms`. */
    async sees(text: string, ms = 1000): Promise<boolean> {
      const until = Date.now() + ms
      while (!raw.includes(text)) {
        if (done || (await pull(until - Date.now())) === 'timeout') return raw.includes(text)
      }
      return true
    },
    /** True when nothing but pings arrives for `ms` and the stream stays open. */
    async quiet(ms = 200): Promise<boolean> {
      const until = Date.now() + ms
      while (Date.now() < until) {
        const result = await pull(until - Date.now())
        if (result === 'timeout') break
        if (result === 'done') return false
      }
      return pending.length === 0
    },
    /** True when the server closes the stream within `ms`, with no further events. */
    async closes(ms = 1000): Promise<boolean> {
      const until = Date.now() + ms
      while (!done) {
        if ((await pull(until - Date.now())) === 'timeout') return false
      }
      return pending.length === 0
    },
    cancel: () => reader.cancel().catch(() => undefined),
  }
}
