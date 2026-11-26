import { apiErrorSchema, type FieldErrors } from './auth'

// Fetch wrapper for the ORORA API (answered by the MSW mock API while the backend is mocked).
// The session token lives in localStorage and goes out as a Bearer header.

export const TOKEN_KEY = 'orora.auth.token'

export function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Storage blocked: the session lasts until the page is closed.
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly fields: FieldErrors = {},
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function apiRequest(path: string, init?: RequestInit): Promise<unknown> {
  const token = readToken()
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        // FormData (file uploads) sets its own multipart boundary.
        ...(!(init?.body instanceof FormData) && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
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
      throw new ApiError(message, code, fields)
    }
    throw new ApiError('Something went wrong. Please try again.', 'unknown_error')
  }
  return body
}
