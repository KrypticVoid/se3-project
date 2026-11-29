import { z } from 'zod'
import { ApiError, apiRequest } from './api'
import {
  loginResponseSchema,
  meResponseSchema,
  preloginResponseSchema,
  recoveryStartResponseSchema,
  sessionResponseSchema,
  type LoginInput,
  type PasswordChange,
  type ProfileUpdate,
  type RecoverInput,
  type RegisterInput,
  type User,
} from './auth'
import {
  newDataKey,
  newRecoveryCode,
  newSalt,
  passwordKeys,
  PBKDF2_ITERATIONS,
  recoveryKeys,
  unwrapKey,
  wrapKey,
  type KdfParams,
} from './crypto/keys'
import { dataKeyBytes, forgetOnDevice, lock, rememberOnDevice, unlock, unlockFromDevice } from './keyring'

// Client-side auth store. A plain module (not React state) so route guards
// (`beforeLoad`) and components (`useAuth`) read the same session.
//
// The password never leaves this browser: it's stretched here into an auth
// key (sent to the server to sign in) and a wrap key (which unlocks the data
// key the server keeps wrapped). See src/lib/crypto/keys.ts.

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

const currentUser = () => (state.status === 'authenticated' ? state.user : null)

/* --------------------------------------------------------- recovery notice */

// A new recovery code, shown once (by RecoveryCodeDialog) and then forgotten.
// Kept in memory only: written anywhere, it would be as good as the password.
let notice: string | null = null
const noticeListeners = new Set<() => void>()

export const recoveryNotice = {
  subscribe(listener: () => void) {
    noticeListeners.add(listener)
    return () => {
      noticeListeners.delete(listener)
    }
  },
  getSnapshot: () => notice,
  getServerSnapshot: () => null,
  dismiss() {
    notice = null
    noticeListeners.forEach((l) => l())
  },
}

function showRecoveryCode(code: string) {
  notice = code
  noticeListeners.forEach((l) => l())
}

/* ---------------------------------------------------------------- sessions */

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
  try {
    const { user, deviceKey } = sessionResponseSchema.parse(await apiRequest('/api/auth/me'))
    // Signed in, but this device has no copy of the key (storage cleared): sign in again.
    if (!(await unlockFromDevice(user.id, deviceKey))) {
      await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
      setState({ status: 'unauthenticated' })
      return null
    }
    setState({ status: 'authenticated', user })
    return user
  } catch {
    lock()
    setState({ status: 'unauthenticated' })
    return null
  }
}

/** Tell other tabs that the session changed, so they check again. */
const SIGNAL_KEY = 'orora.auth.signal'
function signalTabs() {
  try {
    localStorage.setItem(SIGNAL_KEY, String(Date.now()))
  } catch {
    // Storage blocked: other tabs find out on their next request.
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== SIGNAL_KEY) return
    lock()
    setState(UNKNOWN)
    void ensureSession()
  })
}

const post = (path: string, body: unknown) => apiRequest(path, { method: 'POST', body: JSON.stringify(body) })

/** The account's PBKDF2 settings (made-up ones if the email has no account). */
async function kdfFor(email: string): Promise<KdfParams> {
  return preloginResponseSchema.parse(await post('/api/auth/prelogin', { email })).kdf
}

const freshKdf = (): KdfParams => ({ salt: newSalt(), iterations: PBKDF2_ITERATIONS })

/** Unlock, keep the key on this device for reloads, and tell everyone. */
async function begin(user: User, raw: Uint8Array<ArrayBuffer>, deviceKey: string) {
  await unlock(user.id, raw)
  await rememberOnDevice(user.id, raw, deviceKey)
  signalTabs()
  setState({ status: 'authenticated', user })
  return user
}

export async function login(input: LoginInput): Promise<User> {
  const keys = await passwordKeys(input.password, await kdfFor(input.email))
  const { user, deviceKey, passwordKey } = loginResponseSchema.parse(
    await post('/api/auth/login', { email: input.email, authKey: keys.authKey }),
  )
  let raw: Uint8Array<ArrayBuffer>
  try {
    raw = await unwrapKey(passwordKey, keys.wrapKey, 'password')
  } catch {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    throw new Error('Your account’s key couldn’t be unlocked. Please try again, or use your recovery code.')
  }
  return begin(user, raw, deviceKey)
}

/** Creates the account with a new data key, and shows its recovery code once. */
export async function register(input: RegisterInput): Promise<User> {
  const kdf = freshKdf()
  const keys = await passwordKeys(input.password, kdf)
  const code = newRecoveryCode()
  const recovery = await recoveryKeys(code)
  const raw = newDataKey()
  const { user, deviceKey } = sessionResponseSchema.parse(
    await post('/api/auth/register', {
      name: input.name,
      email: input.email,
      kdf,
      authKey: keys.authKey,
      passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
      recoveryAuthKey: recovery.authKey,
      recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
    }),
  )
  showRecoveryCode(code)
  return begin(user, raw, deviceKey)
}

/** Sign out here: the server forgets this session's device key, and this device forgets its copy. */
export async function logout() {
  const user = currentUser()
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' })
  } catch {
    // Sign out locally even if the server call fails.
  } finally {
    if (user) forgetOnDevice(user.id)
    lock()
    signalTabs()
    setState({ status: 'unauthenticated' })
  }
}

/**
 * Forgot the password: the recovery code unlocks the data key, which is then
 * locked again under the new password and a new recovery code (shown once).
 * Every other device is signed out.
 */
export async function recoverAccount(input: RecoverInput): Promise<User> {
  let recovery
  try {
    recovery = await recoveryKeys(input.code)
  } catch {
    throw new ApiError('Check the highlighted fields.', 'validation_error', {
      code: ['That isn’t a recovery code. It looks like XXXX-XXXX-XXXX-XXXX-XXXX-XXXX'],
    })
  }
  const { recoveryKey } = recoveryStartResponseSchema.parse(
    await post('/api/auth/recovery/start', { email: input.email, recoveryAuthKey: recovery.authKey }),
  )
  const raw = await unwrapKey(recoveryKey, recovery.wrapKey, 'recovery').catch(() => {
    throw new Error('That recovery code couldn’t unlock your data.')
  })
  const kdf = freshKdf()
  const keys = await passwordKeys(input.newPassword, kdf)
  const code = newRecoveryCode()
  const next = await recoveryKeys(code)
  const { user, deviceKey } = sessionResponseSchema.parse(
    await post('/api/auth/recovery/finish', {
      email: input.email,
      recoveryAuthKey: recovery.authKey,
      kdf,
      authKey: keys.authKey,
      passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
      newRecoveryAuthKey: next.authKey,
      newRecoveryKey: await wrapKey(raw, next.wrapKey, 'recovery'),
    }),
  )
  showRecoveryCode(code)
  return begin(user, raw, deviceKey)
}

/* ------------------------------------------------------------- the account */

function signedInUser(): User {
  const user = currentUser()
  if (!user) throw new ApiError('Your session has expired. Please sign in again.', 'unauthorized')
  return user
}

/** The auth key for the signed-in account's password, to confirm a sensitive change. */
async function proofOf(password: string) {
  const user = signedInUser()
  const keys = await passwordKeys(password, await kdfFor(user.email))
  return { user, keys }
}

/** Save a new name or email; the session's user updates everywhere at once. */
export async function updateProfile(changes: ProfileUpdate): Promise<User> {
  const { user } = meResponseSchema.parse(await apiRequest('/api/auth/me', { method: 'PATCH', body: JSON.stringify(changes) }))
  setState({ status: 'authenticated', user })
  return user
}

/** Lock the data key under a new password. Returns how many other devices were signed out. */
export async function changePassword(input: PasswordChange): Promise<number> {
  const { user, keys: current } = await proofOf(input.currentPassword)
  const kdf = freshKdf()
  const next = await passwordKeys(input.newPassword, kdf)
  const { ended } = z.object({ ended: z.number() }).parse(
    await post('/api/auth/password', {
      currentAuthKey: current.authKey,
      kdf,
      authKey: next.authKey,
      passwordKey: await wrapKey(dataKeyBytes(user.id), next.wrapKey, 'password'),
    }),
  )
  return ended
}

/** Replace the recovery code. Returns the new one, to show once. */
export async function makeRecoveryCode(password: string): Promise<string> {
  const { user, keys } = await proofOf(password)
  const code = newRecoveryCode()
  const recovery = await recoveryKeys(code)
  await post('/api/auth/recovery/rotate', {
    authKey: keys.authKey,
    recoveryAuthKey: recovery.authKey,
    recoveryKey: await wrapKey(dataKeyBytes(user.id), recovery.wrapKey, 'recovery'),
  })
  return code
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
  const { user, keys } = await proofOf(password)
  await apiRequest('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ authKey: keys.authKey }) })
  forgetOnDevice(user.id)
  lock()
  signalTabs()
  setState({ status: 'unauthenticated' })
}
