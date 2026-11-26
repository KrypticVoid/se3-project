import { HttpResponse } from 'msw'
import type { FieldErrors } from '~/lib/auth'
import { mockDb } from './db'

/** Simulated network latency so loading states are visible. */
export const LATENCY_MS = 450

export function apiError(status: number, code: string, message: string, fields?: FieldErrors) {
  return HttpResponse.json({ error: { code, message, ...(fields && { fields }) } }, { status })
}

export function bearerToken(request: Request) {
  const header = request.headers.get('Authorization')
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null
}

/** The signed-in user for a request, or undefined if the token is missing or expired. */
export function requestUser(request: Request) {
  const token = bearerToken(request)
  return token ? mockDb.findUserByToken(token) : undefined
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}
