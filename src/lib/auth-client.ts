import { ApiError, apiRequest, readToken, TOKEN_KEY, writeToken } from './api'
import {
  authResponseSchema,
  meResponseSchema,
  type LoginInput,
  type PasswordChange,
  type ProfileUpdate,
  type RegisterInput,
  type User,
} from './auth'
import { z } from 'zod'

// Client-side auth store. A plain module (not React state) so route guards
// (`beforeLoad`) and components (`useAuth`) read the same session.

export type AuthState =
  | { status: 'unknown' } // not checked yet (always the case during SSR)
  | { status: 'authenticated'; user: User }
  | { status: 'unauthenticated' }

const UNKNOWN: AuthState = { status: 'unknown' }

let state: AuthState = UNKNOWN
const listeners = new Set<() => void>()

function setState(next: AuthState) {
  state = next
  listeners.forEach((listener) => listener())
}

export const authStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  getSnapshot: () => state,
  getServerSnapshot: () => UNKNOWN,
}

let pendingSession: Promise<User | null> | null = null

/**
 * Resolve the current session once, deduplicating concurrent callers.
 * Safe to call from route guards and effects alike.
 */
export function ensureSession(): Promise<User | null> {
  if (state.status === 'authenticated') return Promise.resolve(state.user)
  if (state.status === 'unauthenticated') return Promise.resolve(null)
  pendingSession ??= loadSession().finally(() => {
    pendingSession = null
  })
  return pendingSession
}

async function loadSession(): Promise<User | null> {
  if (!readToken()) {
    setState({ status: 'unauthenticated' })
    return null
  }
  try {
    const { user } = meResponseSchema.parse(await apiRequest('/api/auth/me'))
    setState({ status: 'authenticated', user })
    return user
  } catch (error) {
    if (error instanceof ApiError && error.code === 'unauthorized') writeToken(null)
    setState({ status: 'unauthenticated' })
    return null
  }
}

async function startSession(path: string, input: LoginInput | RegisterInput) {
  const { token, user } = authResponseSchema.parse(
    await apiRequest(path, { method: 'POST', body: JSON.stringify(input) }),
  )
  writeToken(token)
  setState({ status: 'authenticated', user })
  return user
}

export const login = (input: LoginInput) => startSession('/api/auth/login', input)

export const register = (input: RegisterInput) => startSession('/api/auth/register', input)

export async function logout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' })
  } catch {
    // Sign out locally even if the server call fails.
  } finally {
    writeToken(null)
    setState({ status: 'unauthenticated' })
  }
}

// Keep tabs in sync: signing in or out in one tab updates the others.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== TOKEN_KEY) return
    setState(UNKNOWN)
    void ensureSession()
  })
}

/** Save a new name or email; the session's user updates everywhere at once. */
export async function updateProfile(changes: ProfileUpdate): Promise<User> {
  const { user } = meResponseSchema.parse(await apiRequest('/api/auth/me', { method: 'PATCH', body: JSON.stringify(changes) }))
  setState({ status: 'authenticated', user })
  return user
}

export async function changePassword(input: PasswordChange): Promise<void> {
  await apiRequest('/api/auth/password', { method: 'POST', body: JSON.stringify(input) })
}

/** How many devices are signed in to this account, including this one. */
export async function sessionCount(): Promise<number> {
  return z.object({ count: z.number() }).parse(await apiRequest('/api/auth/sessions')).count
}

/** Sign out every other device; this one stays signed in. Returns how many were signed out. */
export async function signOutOtherSessions(): Promise<number> {
  return z.object({ ended: z.number() }).parse(await apiRequest('/api/auth/sessions/revoke-others', { method: 'POST' })).ended
}

/** Close the account for good. The caller then clears on-device data. */
export async function deleteAccount(password: string): Promise<void> {
  await apiRequest('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) })
  writeToken(null)
  setState({ status: 'unauthenticated' })
}
