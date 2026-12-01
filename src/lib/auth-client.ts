import { z } from 'zod'
import { abortSessionRequests, ApiError, apiRequest, onSessionLost } from './api'
import {
  apiErrorSchema,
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
  type SetupRequest,
  signOutReasonSchema,
  type SignOutReason,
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
import { mocksEnabled } from './env'
import { dataKeyBytes, forgetAllOnDevice, forgetOnDevice, lock, rememberOnDevice, unlock, unlockFromDevice } from './keyring'
import { registerSignOutCleanup, runSignOutCleanup } from './session-reset'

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
  // Signed in again (here or in another tab): an old "you were signed out" note no longer applies.
  if (next.status === 'authenticated') setSignedOutNotice(null)
  // A recovery code belongs to the account it was made for: never show it to whoever signs in next.
  if (notice && (next.status !== 'authenticated' || next.user.id !== notice.userId)) clearRecoveryCode()
  followSession()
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

// A new recovery code, shown once (on the welcome page, or by RecoveryCodeDialog)
// until the person confirms they kept it, then forgotten. Kept in memory only:
// written anywhere, it would be as good as the password. So a reload or a
// closed tab loses it, and the person makes a fresh one with their password.
let notice: { code: string; userId: string } | null = null
const noticeListeners = new Set<() => void>()

export const recoveryNotice = {
  subscribe(listener: () => void) {
    noticeListeners.add(listener)
    return () => {
      noticeListeners.delete(listener)
    }
  },
  /** The code to show the signed-in account, if there is one. */
  getSnapshot: () => notice?.code ?? null,
  getServerSnapshot: () => null,
  dismiss() {
    clearRecoveryCode()
  },
}

function showRecoveryCode(code: string, userId: string) {
  notice = { code, userId }
  noticeListeners.forEach((l) => l())
}

function clearRecoveryCode() {
  if (!notice) return
  notice = null
  noticeListeners.forEach((l) => l())
}

/* ------------------------------------------------------ signed-out notice */

// Why this device was signed out, for one calm line on the sign-in page
// (src/components/auth/SignedOutNote.tsx). Memory only: gone on reload.
let signedOut: SignOutReason | null = null
const signedOutListeners = new Set<() => void>()

export const signedOutNotice = {
  subscribe(listener: () => void) {
    signedOutListeners.add(listener)
    return () => {
      signedOutListeners.delete(listener)
    }
  },
  getSnapshot: () => signedOut,
  getServerSnapshot: (): SignOutReason | null => null,
  dismiss() {
    setSignedOutNotice(null)
  },
}

function setSignedOutNotice(reason: SignOutReason | null) {
  if (signedOut === reason) return
  signedOut = reason
  signedOutListeners.forEach((l) => l())
}

/* ----------------------------------------------------- the session's end */

// While signed in, this browser listens for its session ending elsewhere
// (src/lib/session-watch.ts), and any 401 from the server says the same
// (src/lib/api.ts). Either way, and when the person signs out or closes the
// account here, everything goes through endSession.

let stopWatch: (() => void) | null = null
let watchedUser: string | null = null

/** Start the watch when signed in, stop it otherwise. Loaded lazily, so the server never loads it. */
function followSession() {
  if (typeof window === 'undefined') return
  const userId = state.status === 'authenticated' ? state.user.id : null
  if (userId === watchedUser) return
  stopWatch?.()
  stopWatch = null
  watchedUser = userId
  if (!userId) return
  let cancelled = false
  let stopInner: (() => void) | null = null
  stopWatch = () => {
    cancelled = true
    stopInner?.()
  }
  void import('./session-watch')
    .then(({ startSessionWatch }) => {
      if (!cancelled) stopInner = startSessionWatch((reason) => endSession(reason))
    })
    .catch((error: unknown) => console.warn('[auth] couldn’t watch the session', error))
}

type EndOptions = {
  /** Show why on the sign-in page. Not when the person signed out or closed the account here. */
  note?: boolean
  /** Another tab of this browser already handled the server and told the others. */
  relayed?: boolean
}

/**
 * The one way out of a session. Stops what was in flight, forgets the keys
 * (in memory and on this device) and every cache that belonged to the account,
 * tells the other tabs, and leaves the app: the dashboard unmounts, dropping
 * everything it had decrypted, and lands on the sign-in page.
 */
export function endSession(reason: SignOutReason, { note = reason !== 'signed_out', relayed = false }: EndOptions = {}) {
  const user = currentUser()
  // Already out, or still finding out (a page that's loading shows no note for an ordinary signed-out visit).
  if (!user) return
  abortSessionRequests()
  stopWatch?.()
  stopWatch = null
  watchedUser = null
  forgetOnDevice(user.id)
  lock()
  void forgetAccount(user.id, reason)
  if (note) setSignedOutNotice(reason)
  if (!relayed) {
    signalTabs({ kind: 'signed-out', reason, note })
    // Ended by the server, not by asking it: the browser still holds the dead cookie. Let it go.
    if (note) void apiRequest('/api/auth/logout?ended=1', { method: 'POST' }).catch(() => undefined)
  }
  setState({ status: 'unauthenticated' })
}

/** Reasons that also clear on-device records (src/lib/vault-db.ts), which must run even if the vault hadn't loaded. */
const CLEARS_DEVICE: ReadonlySet<SignOutReason> = new Set(['signed_out_elsewhere', 'password_changed', 'password_reset', 'account_closed'])

async function forgetAccount(userId: string, reason: SignOutReason) {
  if (CLEARS_DEVICE.has(reason)) await import('./vault-db').catch(() => undefined)
  await runSignOutCleanup(userId, reason)
}

// The mock bank's links to other banks go with a closed account (they live in localStorage).
registerSignOutCleanup(async (userId, reason) => {
  if (reason === 'account_closed' && mocksEnabled) (await import('~/mocks/db')).mockDb.forgetUser(userId)
})

/** Why the session ended, asked once when a 401 didn't say; null when it hasn't ended after all. */
let asking: Promise<SignOutReason | null> | null = null
function whyEnded(): Promise<SignOutReason | null> {
  asking ??= fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' })
    .then(async (response) => {
      if (response.status !== 401) return null
      const body = apiErrorSchema.safeParse(await response.json().catch(() => null))
      return (body.success && body.data.error.reason) || 'expired'
    })
    // Offline: don't sign out on a guess; the next check will know.
    .catch(() => null)
    .finally(() => {
      asking = null
    })
  return asking
}

if (typeof window !== 'undefined') {
  onSessionLost((reason) => {
    if (!currentUser()) return
    if (reason) return endSession(reason)
    // A 401 that didn't say why (an AI request): make sure with the auth server before signing out.
    void whyEnded().then((why) => why && endSession(why))
  })
}

// Development: an edited copy of this module replaces this one; let go of the old watch.
import.meta.hot?.dispose(() => {
  stopWatch?.()
  stopWatch = null
  onSessionLost(null)
})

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
  } catch (error) {
    lock()
    // The session ended while this page was closed (or asleep): say why, and clear what it left here.
    if (error instanceof ApiError && error.code === 'unauthorized' && error.reason) {
      const reason = error.reason
      for (const userId of forgetAllOnDevice()) void forgetAccount(userId, reason)
      if (reason !== 'signed_out') {
        setSignedOutNotice(reason)
        void apiRequest('/api/auth/logout?ended=1', { method: 'POST' }).catch(() => undefined)
      }
    }
    setState({ status: 'unauthenticated' })
    return null
  }
}

/** Tell other tabs that the session changed. Signing out says why, so they can follow at once. */
const SIGNAL_KEY = 'orora.auth.signal'
type TabSignal = { at: number; kind: 'signed-in' } | { at: number; kind: 'signed-out'; reason: SignOutReason; note: boolean }

function signalTabs(signal: { kind: 'signed-in' } | { kind: 'signed-out'; reason: SignOutReason; note: boolean }) {
  try {
    localStorage.setItem(SIGNAL_KEY, JSON.stringify({ at: Date.now(), ...signal } satisfies TabSignal))
  } catch {
    // Storage blocked: other tabs find out from their own stream or next request.
  }
}

function readSignal(value: string | null): TabSignal | null {
  try {
    const parsed = JSON.parse(value ?? '') as Partial<TabSignal> | number
    if (typeof parsed !== 'object' || parsed === null) return null
    if (parsed.kind === 'signed-out') {
      const reason = signOutReasonSchema.safeParse(parsed.reason)
      return reason.success ? { at: Number(parsed.at), kind: 'signed-out', reason: reason.data, note: parsed.note === true } : null
    }
    return parsed.kind === 'signed-in' ? { at: Number(parsed.at), kind: 'signed-in' } : null
  } catch {
    return null
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== SIGNAL_KEY) return
    const signal = readSignal(event.newValue)
    // Follow at once, saying why. Storage events never reach the tab that wrote them, so this can't echo back.
    // A tab that isn't signed in has nothing to end (one still loading finds out from its own check).
    if (signal?.kind === 'signed-out') return currentUser() ? endSession(signal.reason, { note: signal.note, relayed: true }) : undefined
    // Someone signed in (or an older tab's signal): check again.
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
  signalTabs({ kind: 'signed-in' })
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
  // An account whose recovery code was never confirmed as kept lands on the welcome,
  // which asks for the code they kept, or makes a fresh one with the password. Nothing
  // is replaced here: someone may have written the code down and only missed the confirm.
  return begin(user, raw, deviceKey)
}

/** The slow parts of making an account, in order, for progress text people can follow. */
export type RegisterStage = 'securing' | 'creating' | 'opening'

/**
 * Creates the account with a new data key, and shows its recovery code once.
 * `onStage` hears each slow part as it starts: stretching the password, the
 * server creating the account, and unlocking it on this device.
 */
export async function register(input: RegisterInput, { onStage }: { onStage?: (stage: RegisterStage) => void } = {}): Promise<User> {
  onStage?.('securing')
  const kdf = freshKdf()
  const keys = await passwordKeys(input.password, kdf)
  const code = newRecoveryCode()
  const recovery = await recoveryKeys(code)
  const raw = newDataKey()
  onStage?.('creating')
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
  onStage?.('opening')
  const signedIn = await begin(user, raw, deviceKey)
  showRecoveryCode(code, user.id)
  return signedIn
}

/** Sign out here: the server forgets this session's device key, and this device forgets its copy. */
export async function logout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' })
  } catch {
    // Sign out locally even if the server call fails.
  } finally {
    // The stream may have heard the server first and done this already.
    endSession('signed_out', { note: false })
    if (state.status !== 'unauthenticated') {
      lock()
      setState({ status: 'unauthenticated' })
    }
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
  const signedIn = await begin(user, raw, deviceKey)
  showRecoveryCode(code, user.id)
  return signedIn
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

/**
 * A new recovery code for the signed-in account, proven with the password's
 * auth key. The old code stops working. The new one is shown (recoveryNotice)
 * until the person confirms they kept it.
 */
async function rotateRecovery(user: User, authKey: string): Promise<string> {
  const code = newRecoveryCode()
  const recovery = await recoveryKeys(code)
  const { user: updated } = meResponseSchema.parse(
    await post('/api/auth/recovery/rotate', {
      authKey,
      recoveryAuthKey: recovery.authKey,
      recoveryKey: await wrapKey(dataKeyBytes(user.id), recovery.wrapKey, 'recovery'),
    }),
  )
  setState({ status: 'authenticated', user: updated })
  showRecoveryCode(code, user.id)
  return code
}

/** Replace the recovery code. Returns the new one, which is also shown until confirmed (recoveryNotice). */
export async function makeRecoveryCode(password: string): Promise<string> {
  const { user, keys } = await proofOf(password)
  return rotateRecovery(user, keys.authKey)
}

/* ------------------------------------------------------------ setting up */

async function setupStep(body: SetupRequest): Promise<User> {
  const { user } = meResponseSchema.parse(await post('/api/auth/setup', body))
  setState({ status: 'authenticated', user })
  return user
}

/**
 * The person says they kept this recovery code. The key stretched from it
 * shows the server it's the account's current code; a code replaced since
 * (on another device) is refused with 'recovery_replaced'.
 */
export async function confirmRecoverySaved(code: string): Promise<User> {
  const { authKey } = await recoveryKeys(code)
  const user = await setupStep({ step: 'recovery-saved', recoveryAuthKey: authKey })
  if (notice?.code === code) clearRecoveryCode()
  return user
}

/** Read the account again (its setup may have moved on, or back, on another device). */
export async function refreshUser(): Promise<User> {
  const { user } = sessionResponseSchema.parse(await apiRequest('/api/auth/me'))
  setState({ status: 'authenticated', user })
  return user
}

/** The welcome is done, whichever way the person chose to start. Refused until the recovery code is saved. */
export function markStarted(): Promise<User> {
  return setupStep({ step: 'started' })
}

/** How many devices are signed in to this account, including this one. */
export async function sessionCount(): Promise<number> {
  return z.object({ count: z.number() }).parse(await apiRequest('/api/auth/sessions')).count
}

/** Sign out every other device; this one stays signed in. Returns how many were signed out. */
export async function signOutOtherSessions(): Promise<number> {
  return z.object({ ended: z.number() }).parse(await apiRequest('/api/auth/sessions/revoke-others', { method: 'POST' })).ended
}

/** Close the account for good. What it kept on this device (sealed records, bank links) is cleared too. */
export async function deleteAccount(password: string): Promise<void> {
  const { keys } = await proofOf(password)
  await apiRequest('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ authKey: keys.authKey }) })
  endSession('account_closed', { note: false })
}
