import { apiErrorSchema, type FieldErrors } from './auth'
import { ensureMocking, isMocked } from './mocking'

// Fetch wrapper for ORORA's API: /api/auth/* is the real server; the bank
// endpoints are answered by the MSW mock API while banks are mocked.
// Sessions ride in an HttpOnly cookie, which page scripts can't read or send
// anywhere else; the browser attaches it to these same-origin requests itself.

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly fields: FieldErrors = {},
    /** The whole error response, for errors that carry more (a backup conflict carries the current copies). */
    readonly body: unknown = null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function apiRequest(path: string, init?: RequestInit): Promise<unknown> {
  if (isMocked(path)) await ensureMocking()
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        // FormData (file uploads) sets its own multipart boundary.
        ...(!(init?.body instanceof FormData) && { 'Content-Type': 'application/json' }),
      },
    })
  } catch {
    throw new ApiError('We couldn’t reach ORORA. Check your connection and try again.', 'network_error')
  }

  if (response.status === 204) return null
  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body)
    if (parsed.success) {
      const { code, message, fields } = parsed.data.error
      throw new ApiError(message, code, fields, body)
    }
    throw new ApiError('Something went wrong. Please try again.', 'unknown_error')
  }
  return body
}
