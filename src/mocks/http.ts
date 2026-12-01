import { HttpResponse } from 'msw'
import type { FieldErrors } from '~/lib/auth'
import { authStore } from '~/lib/auth-client'

/** Simulated network latency: enough to see loading states, not enough to wait on. */
export const LATENCY_MS = 150

export function apiError(status: number, code: string, message: string, fields?: FieldErrors) {
  return HttpResponse.json({ error: { code, message, ...(fields && { fields }) } }, { status })
}

/** The page's own sign-in state: the HttpOnly session cookie can't be read here, and needn't be. */
export function requestUser(_request: Request) {
  const state = authStore.getSnapshot()
  return state.status === 'authenticated' ? state.user : undefined
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}
