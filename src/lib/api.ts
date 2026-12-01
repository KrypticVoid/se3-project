import { apiErrorSchema, type FieldErrors, type SignOutReason } from './auth'
import { ensureMocking, isMocked } from './mocking'

// Fetch wrapper for ORORA's API: /api/auth/* is the real server; the bank
// endpoints are answered by the MSW mock API while banks are mocked.
// Sessions ride in an HttpOnly cookie, which page scripts can't read or send
// anywhere else; the browser attaches it to these same-origin requests itself.

// Fields are written out (not constructor parameter properties) so `node --test` can load this file as is.
export class ApiError extends Error {
  readonly code: string
  readonly fields: FieldErrors
  /** The whole error response, for errors that carry more (a backup conflict carries the current copies). */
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

/* ------------------------------------------------------- the session's end */

// Every request made while signed in can be stopped at once when the session
// ends (src/lib/auth-client.ts endSession), so nothing started for the old
// session lands after it: a backup save, a bank sync, an AI read.
let sessionAbort = new AbortController()

/** Stop every request in flight; they reject with code 'signed_out'. Later requests run as normal. */
export function abortSessionRequests() {
  sessionAbort.abort()
  sessionAbort = new AbortController()
}

let lost: ((reason?: SignOutReason) => void) | null = null

/**
 * Who to tell when the server says this browser's session is gone (a 401 with
 * code 'unauthorized'): the auth store, which signs out if it was signed in.
 * Never called for wrong passwords ('invalid_credentials'), other errors, or
 * when the network is down.
 */
export function onSessionLost(listener: ((reason?: SignOutReason) => void) | null) {
  lost = listener
}

/** One signal that aborts when either does. */
function either(a: AbortSignal, b: AbortSignal): { signal: AbortSignal; release(): void } {
  if (typeof AbortSignal.any === 'function') return { signal: AbortSignal.any([a, b]), release() {} }
  // Older browsers (Safari before 17.4): join them by hand, and let go of the long-lived session signal after.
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

const signedOut = () => new ApiError('You’ve been signed out.', 'signed_out')
const stopped = () => new ApiError('Stopped.', 'aborted')

/**
 * A same-origin JSON request. A caller's own `init.signal` still works: when it
 * aborts, this rejects with code 'aborted' (the person pressed stop), unlike a
 * lost connection ('network_error') or the session ending ('signed_out').
 */
export async function apiRequest(path: string, init?: RequestInit): Promise<unknown> {
  const session = sessionAbort.signal
  const own = init?.signal ?? null
  if (own?.aborted) throw stopped()
  if (isMocked(path)) await ensureMocking()
  const joined = own ? either(own, session) : { signal: session, release() {} }
  /** Why the request stopped early, if it was stopped on purpose. */
  const cut = () => (session.aborted ? signedOut() : own?.aborted ? stopped() : null)

  try {
    let response: Response
    try {
      response = await fetch(path, {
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
      throw cut() ?? new ApiError('We couldn’t reach ORORA. Check your connection and try again.', 'network_error')
    }

    if (response.status === 204) return null
    const body: unknown = await response.json().catch(() => null)
    // Stopped while the answer was arriving: the caller asked not to get it.
    const early = cut()
    if (early) throw early

    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(body)
      if (parsed.success) {
        const { code, message, fields, reason } = parsed.data.error
        // The server no longer knows this session: signed out, wherever that happened.
        if (response.status === 401 && code === 'unauthorized') lost?.(reason)
        throw new ApiError(message, code, fields, body, reason)
      }
      throw new ApiError('Something went wrong. Please try again.', 'unknown_error')
    }
    return body
  } finally {
    joined.release()
  }
}
