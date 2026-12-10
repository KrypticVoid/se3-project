import * as messages from '~/paraglide/messages.js'
import { apiErrorSchema, type FieldErrors, type SignOutReason } from './auth'
import { bankFetch, isMocked } from './mocking'

// Plain fields, not parameter properties, so `node --test` can load this file as is.
export class ApiError extends Error {
  readonly code: string
  readonly fields: FieldErrors
  /** The whole error response, for errors that carry more (a backup conflict's current copies). */
  readonly body: unknown
  /** On a 401: why the session ended, when the server knows. */
  readonly reason: SignOutReason | undefined

  constructor(message: string, code: string, fields: FieldErrors = {}, body: unknown = null, reason?: SignOutReason) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.fields = fields
    this.body = body
    this.reason = reason
  }
}

// Aborted when the session ends, so nothing started for it (a backup save, a sync) lands after.
let sessionAbort = new AbortController()

/** In-flight requests reject with 'signed_out'; later ones run as normal. */
export function abortSessionRequests() {
  sessionAbort.abort()
  sessionAbort = new AbortController()
}

let sessionLostListener: ((reason?: SignOutReason) => void) | null = null

/** Called on a 401 'unauthorized' only: never for wrong passwords, other errors or a dead network. */
export function onSessionLost(listener: ((reason?: SignOutReason) => void) | null) {
  sessionLostListener = listener
}

function combineSignals(a: AbortSignal, b: AbortSignal): { signal: AbortSignal; release(): void } {
  if (typeof AbortSignal.any === 'function') return { signal: AbortSignal.any([a, b]), release() {} }
  // Safari before 17.4 lacks AbortSignal.any: join by hand, then let go of the session signal.
  const both = new AbortController()
  const abort = () => both.abort()
  if (a.aborted || b.aborted) both.abort()
  a.addEventListener('abort', abort, { once: true })
  b.addEventListener('abort', abort, { once: true })
  return {
    signal: both.signal,
    release() {
      a.removeEventListener('abort', abort)
      b.removeEventListener('abort', abort)
    },
  }
}

const signedOut = () => new ApiError(messages.error_signed_out(), 'signed_out')
const stopped = () => new ApiError(messages.error_stopped(), 'aborted')

/** Rejects with 'aborted' when `init.signal` aborts and 'signed_out' when the session ends. */
export async function apiRequest(path: string, init?: RequestInit): Promise<unknown> {
  const session = sessionAbort.signal
  const own = init?.signal ?? null
  if (own?.aborted) throw stopped()
  // The bank's routes are answered by the mock bank in the page, until a real one exists.
  const send = isMocked(path) ? bankFetch : fetch
  const joined = own ? combineSignals(own, session) : { signal: session, release() {} }
  const abortError = () => (session.aborted ? signedOut() : own?.aborted ? stopped() : null)

  try {
    let response: Response
    try {
      response = await send(path, {
        ...init,
        signal: joined.signal,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          // FormData (file uploads) sets its own multipart boundary.
          ...(!(init?.body instanceof FormData) && { 'Content-Type': 'application/json' }),
        },
      })
    } catch {
      throw abortError() ?? new ApiError(messages.error_network(), 'network_error')
    }

    if (response.status === 204) return null
    const body: unknown = await response.json().catch(() => null)
    // Stopped while the answer was arriving: the caller asked not to get it.
    const aborted = abortError()
    if (aborted) throw aborted

    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(body)
      if (parsed.success) {
        const { code, message, fields, reason } = parsed.data.error
        if (response.status === 401 && code === 'unauthorized') sessionLostListener?.(reason)
        throw new ApiError(message, code, fields, body, reason)
      }
      throw new ApiError(messages.error_generic(), 'unknown_error')
    }
    return body
  } finally {
    joined.release()
  }
}
