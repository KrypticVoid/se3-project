import '@tanstack/react-start/server-only'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import {
  deleteRequestSchema,
  loginRequestSchema,
  passwordRequestSchema,
  preloginRequestSchema,
  profileUpdateSchema,
  recoveryFinishSchema,
  recoveryRotateSchema,
  recoveryStartSchema,
  registerRequestSchema,
  setupRequestSchema,
  type FieldErrors,
  type SignOutReason,
  type User,
} from '~/lib/auth'
import { newDataKey, newRecoveryCode, newSalt, passwordKeys, PBKDF2_ITERATIONS, recoveryKeys, wrapKey } from '~/lib/crypto/keys'
import { DEMO_CREDENTIALS } from '~/lib/demo'
import * as messages from '~/paraglide/messages.js'
import {
  burn,
  clearedCookie,
  currentSession,
  hashKey,
  knowsSecretOf,
  sessionCookie,
  startSession,
  tokenHashOf,
  verifyKey,
  type ActiveSession,
} from './auth.server'
import { readBody, saysJson } from './body.server'
import { clientIp, limiter, RULES, type Rule } from './rate-limit.server'
import { keyedHash } from './secret.server'
import { announceEnded, connectSessionBus, endedMessage, endedReason, openSessionStream } from './session-events.server'
import { accountStore, type AccountStore, type UserRecord } from './store.server'

const MAX_BODY_BYTES = 16 * 1024

/* -------------------------------------------------------------- responses */

function json(body: unknown, status = 200, extra?: { cookie?: string; retryAfter?: number }) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (extra?.cookie) headers.append('Set-Cookie', extra.cookie)
  if (extra?.retryAfter) headers.set('Retry-After', String(extra.retryAfter))
  return Response.json(body, { status, headers })
}

function empty(cookie?: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (cookie) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 204, headers })
}

const fail = (status: number, code: string, message: string, fields?: FieldErrors) =>
  json({ error: { code, message, ...(fields && { fields }) } }, status)

/** No session. When it ended recently, the reason says why, so the device can tell the person. */
const unauthorized = (reason: SignOutReason | null = null) =>
  json({ error: { code: 'unauthorized', message: endedMessage(reason), ...(reason && { reason }) } }, 401)
const demoLocked = () => fail(403, 'demo_locked', messages.error_demo_locked())

function tooMany(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return json(
    { error: { code: 'rate_limited', message: messages.error_rate_limited_attempts({ minutes }) } },
    429,
    { retryAfter: seconds },
  )
}

/** The parsed body, or the response to send instead. */
async function read<T>(request: Request, schema: z.ZodType<T>): Promise<{ data: T } | { response: Response }> {
  if (!saysJson(request)) return { response: fail(415, 'unsupported_type', messages.error_request_invalid()) }
  const text = await readBody(request, MAX_BODY_BYTES)
  if (text === null) return { response: fail(413, 'too_large', messages.error_request_too_large()) }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return { response: fail(400, 'validation_error', messages.error_request_invalid()) }
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return {
      response: fail(400, 'validation_error', messages.error_check_fields(), z.flattenError(parsed.error).fieldErrors as FieldErrors),
    }
  }
  return { data: parsed.data }
}

const publicUser = (user: UserRecord): User => ({
  id: user.id,
  name: user.name,
  email: user.email,
  createdAt: new Date(user.createdAt).toISOString(),
  ...(user.demo && { demo: true }),
  // The shared demo account is never sent through the welcome.
  setup: { recoverySaved: user.demo || user.recoverySavedAt !== null, started: user.demo || user.startedAt !== null },
})

const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** For an email with no account: stable and real-looking, so asking reveals nothing. */
const fakeKdf = (email: string) => ({
  salt: keyedHash(`kdf-salt|${email}`).subarray(0, 16).toString('base64'),
  iterations: PBKDF2_ITERATIONS,
})

/* ------------------------------------------------------------------- store */

let ready: Promise<AccountStore> | null = null

/** Joins the other instances (with Postgres), and creates the demo account unless ORORA_DEMO_ACCOUNT=false. */
export function store(): Promise<AccountStore> {
  ready ??= accountStore()
    .then(async (accountStore) => {
      // Without it, other instances' devices still hear at their stream's next check: not worth failing for.
      if (accountStore.sessionBus) await connectSessionBus(accountStore.sessionBus).catch((error: unknown) => console.error('[sessions] not listening for other instances', error))
      if (process.env.ORORA_DEMO_ACCOUNT !== 'false') await ensureDemoAccount(accountStore)
      return accountStore
    })
    .catch((error: unknown) => {
      ready = null
      throw error
    })
  return ready
}

// Made from its public password, without a recovery code; remade if a replaced secret broke its hash.
async function ensureDemoAccount(accountStore: AccountStore) {
  const existing = await accountStore.userByEmail(DEMO_CREDENTIALS.email)
  if (existing && knowsSecretOf(existing.authHash)) return
  if (existing) announceEnded(await accountStore.deleteUser(existing.id), 'expired')
  const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
  const keys = await passwordKeys(DEMO_CREDENTIALS.password, kdf)
  const recovery = await recoveryKeys(newRecoveryCode())
  const raw = newDataKey()
  await accountStore.insertUser({
    id: 'usr_demo',
    email: DEMO_CREDENTIALS.email,
    name: DEMO_CREDENTIALS.name,
    createdAt: Date.parse('2026-01-15T09:00:00.000Z'),
    authHash: await hashKey(keys.authKey),
    kdfSalt: kdf.salt,
    kdfIterations: kdf.iterations,
    passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
    recoveryHash: await hashKey(recovery.authKey),
    recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
    demo: true,
    recoverySavedAt: Date.parse('2026-01-15T09:00:00.000Z'),
    startedAt: Date.parse('2026-01-15T09:00:00.000Z'),
  })
}

let lastSweep = 0
function sweepExpired(accountStore: AccountStore, now: number) {
  if (now - lastSweep < 60 * 60 * 1000) return
  lastSweep = now
  void accountStore.deleteExpiredSessions(now).catch((error: unknown) => console.error('[auth] sweeping sessions failed', error))
}

/* ---------------------------------------------------------------- handlers */

type Context = { request: Request; store: AccountStore; ip: string }

// Failures count per account and address, and per account from every address (a higher limit).
const failureLimits = (context: Context, account: string): [string, Rule][] => [
  [`fail|${account}|${context.ip}`, RULES.accountAddressFailures],
  [`fail|${account}`, RULES.accountFailures],
]

async function blockedBy(limits: [string, Rule][]) {
  for (const [name, rule] of limits) {
    const wait = await limiter.blocked(name, rule)
    if (wait) return wait
  }
  return null
}

async function countFailure(limits: [string, Rule][]) {
  for (const [name, rule] of limits) await limiter.fail(name, rule)
}

/** Answered exactly as a wrong key would be, same time and limits, so replies reveal no emails. */
async function noSuchAccount(context: Context, email: string, wrong: () => Response) {
  const limits = failureLimits(context, email)
  const wait = await blockedBy(limits)
  if (wait) return tooMany(wait)
  await burn()
  await countFailure(limits)
  return wrong()
}

/** Null when the key matches, else the response to send. Failures count against the account. */
async function prove(context: Context, user: UserRecord, key: string, stored: string, wrong: () => Response) {
  // The demo's password is public: nothing to guess, and a lock would shut every visitor out.
  const limits = user.demo ? [] : failureLimits(context, user.id)
  const wait = await blockedBy(limits)
  if (wait) return tooMany(wait)
  const { ok, stale } = await verifyKey(key, stored)
  if (!ok) {
    await countFailure(limits)
    return wrong()
  }
  // Only this address's count: clearing the account's would give spread-out guessing a fresh start.
  if (limits[0]) await limiter.clear(limits[0][0])
  // Made with a previous server secret: re-make it with the current one while we have the key.
  if (stale) await context.store.updateUser(user.id, stored === user.authHash ? { authHash: await hashKey(key) } : { recoveryHash: await hashKey(key) })
  return null
}

async function signedIn(context: Context, user: UserRecord, status: number, extra: Record<string, unknown> = {}) {
  const now = Date.now()
  const { token, session } = await startSession(context.store, user.id, now)
  sweepExpired(context.store, now)
  return json({ user: publicUser(user), deviceKey: session.deviceKey, ...extra }, status, {
    cookie: sessionCookie(context.request, token),
  })
}

const invalidCredentials = () => fail(401, 'invalid_credentials', messages.error_invalid_credentials())
const wrongCode = () =>
  fail(400, 'wrong_code', messages.error_recovery_code_wrong(), { code: [messages.error_recovery_code_wrong_field()] })

/** Sign-in and recovery attempts from one address, right or wrong. */
const attempt = (context: Context) => limiter.take(`try|${context.ip}`, RULES.addressAttempts)

const routes: Record<string, (context: Context) => Promise<Response>> = {
  async 'POST prelogin'(context) {
    const input = await read(context.request, preloginRequestSchema)
    if ('response' in input) return input.response
    const email = normalizeEmail(input.data.email)
    const user = await context.store.userByEmail(email)
    return json({ kdf: user ? { salt: user.kdfSalt, iterations: user.kdfIterations } : fakeKdf(email) })
  },

  async 'POST register'(context) {
    const wait = await limiter.take(`register|${context.ip}`, RULES.registrations)
    if (wait) return tooMany(wait)
    const input = await read(context.request, registerRequestSchema)
    if ('response' in input) return input.response
    const body = input.data
    const user: UserRecord = {
      id: `usr_${randomBytes(9).toString('base64url')}`,
      email: normalizeEmail(body.email),
      name: body.name.trim(),
      createdAt: Date.now(),
      authHash: await hashKey(body.authKey),
      kdfSalt: body.kdf.salt,
      kdfIterations: body.kdf.iterations,
      passwordKey: body.passwordKey,
      recoveryHash: await hashKey(body.recoveryAuthKey),
      recoveryKey: body.recoveryKey,
      demo: false,
      // Set up on the welcome page: the recovery code first, then how they'd like to start.
      recoverySavedAt: null,
      startedAt: null,
    }
    if (!(await context.store.insertUser(user))) {
      return fail(409, 'email_taken', messages.error_email_taken(), { email: [messages.error_email_taken_field()] })
    }
    return signedIn(context, user, 201)
  },

  async 'POST login'(context) {
    const wait = await attempt(context)
    if (wait) return tooMany(wait)
    const input = await read(context.request, loginRequestSchema)
    if ('response' in input) return input.response
    const email = normalizeEmail(input.data.email)
    const user = await context.store.userByEmail(email)
    if (!user) return noSuchAccount(context, email, invalidCredentials)
    const refused = await prove(context, user, input.data.authKey, user.authHash, invalidCredentials)
    if (refused) return refused
    return signedIn(context, user, 200, { passwordKey: user.passwordKey })
  },

  async 'POST logout'(context) {
    const active = await currentSession(context.store, context.request)
    // ?ended=1 drops a dead cookie, but never ends a session another tab has since started.
    if (new URL(context.request.url).searchParams.get('ended') === '1') return active ? empty() : empty(clearedCookie(context.request))
    if (active) {
      await context.store.deleteSession(active.session.tokenHash)
      // Other tabs in this browser share the session; the one holding the stream hears it here.
      const inactive = new URL(context.request.url).searchParams.get('reason') === 'inactive'
      announceEnded([active.session.tokenHash], inactive ? 'inactive' : 'signed_out')
    }
    return empty(clearedCookie(context.request))
  },

  async 'POST recovery/start'(context) {
    const wait = await attempt(context)
    if (wait) return tooMany(wait)
    const input = await read(context.request, recoveryStartSchema)
    if ('response' in input) return input.response
    const email = normalizeEmail(input.data.email)
    const user = await context.store.userByEmail(email)
    if (!user) return noSuchAccount(context, email, wrongCode)
    const refused = await prove(context, user, input.data.recoveryAuthKey, user.recoveryHash, wrongCode)
    if (refused) return refused
    return json({ recoveryKey: user.recoveryKey })
  },

  async 'POST recovery/finish'(context) {
    const wait = await attempt(context)
    if (wait) return tooMany(wait)
    const input = await read(context.request, recoveryFinishSchema)
    if ('response' in input) return input.response
    const body = input.data
    const email = normalizeEmail(body.email)
    const user = await context.store.userByEmail(email)
    if (!user) return noSuchAccount(context, email, wrongCode)
    const refused = await prove(context, user, body.recoveryAuthKey, user.recoveryHash, wrongCode)
    if (refused) return refused
    // A used recovery code is replaced, every device signs in again, and the person confirms the new code.
    const changes = {
      authHash: await hashKey(body.authKey),
      kdfSalt: body.kdf.salt,
      kdfIterations: body.kdf.iterations,
      passwordKey: body.passwordKey,
      recoveryHash: await hashKey(body.newRecoveryAuthKey),
      recoveryKey: body.newRecoveryKey,
      recoverySavedAt: null,
    }
    await context.store.updateUser(user.id, changes)
    // Before the new session starts, so only the old ones hear it.
    announceEnded(await context.store.deleteSessions(user.id), 'password_reset')
    return signedIn(context, { ...user, ...changes }, 200)
  },
}

const sessionRoutes: Record<string, (context: Context, active: ActiveSession) => Promise<Response>> = {
  async 'GET me'(_ctx, { user, session }) {
    return json({ user: publicUser(user), deviceKey: session.deviceKey })
  },

  /** A cheap check for a returning device; unlike /me it hands out no device key. */
  async 'GET session'() {
    return json({ ok: true })
  },

  /** Someone is using an open tab, even without asking the server for anything. */
  async 'POST activity'() {
    return empty()
  },

  /** The tab's quiet session-ended stream. The demo can't be signed out elsewhere, so it gets 204. */
  async 'GET events'(context, active) {
    if (active.user.demo) return empty()
    return openSessionStream(context.store, active, context.request)
  },

  async 'PATCH me'(context, { user }) {
    if (user.demo) return demoLocked()
    const input = await read(context.request, profileUpdateSchema)
    if ('response' in input) return input.response
    const changes = { name: input.data.name.trim(), email: normalizeEmail(input.data.email) }
    if (!(await context.store.updateUser(user.id, changes))) {
      return fail(409, 'email_taken', messages.error_email_in_use(), { email: [messages.error_email_in_use_field()] })
    }
    return json({ user: publicUser({ ...user, ...changes }) })
  },

  async 'DELETE me'(context, { user, session }) {
    if (user.demo) return demoLocked()
    const input = await read(context.request, deleteRequestSchema)
    if ('response' in input) return input.response
    const refused = await prove(context, user, input.data.authKey, user.authHash, () =>
      fail(400, 'wrong_password', messages.error_password_wrong(), { password: [messages.error_password_wrong_field()] }),
    )
    if (refused) return refused
    const ended = await context.store.deleteUser(user.id)
    // This device clears itself; every other one is told at once.
    announceEnded(
      ended.filter((hash) => hash !== session.tokenHash),
      'account_closed',
    )
    return empty(clearedCookie(context.request))
  },

  async 'POST password'(context, { user, session }) {
    if (user.demo) return demoLocked()
    const input = await read(context.request, passwordRequestSchema)
    if ('response' in input) return input.response
    const body = input.data
    const refused = await prove(context, user, body.currentAuthKey, user.authHash, () =>
      fail(400, 'wrong_password', messages.error_current_password_wrong(), { currentPassword: [messages.error_current_password_wrong_field()] }),
    )
    if (refused) return refused
    await context.store.updateUser(user.id, { authHash: await hashKey(body.authKey), kdfSalt: body.kdf.salt, kdfIterations: body.kdf.iterations, passwordKey: body.passwordKey })
    // Anyone who knew the old password is signed out everywhere else, at once.
    const ended = await context.store.deleteSessions(user.id, session.tokenHash)
    announceEnded(ended, 'password_changed')
    return json({ ended: ended.length })
  },

  async 'POST recovery/rotate'(context, { user }) {
    if (user.demo) return demoLocked()
    const input = await read(context.request, recoveryRotateSchema)
    if ('response' in input) return input.response
    const body = input.data
    const refused = await prove(context, user, body.authKey, user.authHash, () =>
      fail(400, 'wrong_password', messages.error_password_wrong(), { password: [messages.error_password_wrong_field()] }),
    )
    if (refused) return refused
    // A new code is shown once; until the person confirms they kept it, it counts as unsaved.
    const changes = { recoveryHash: await hashKey(body.recoveryAuthKey), recoveryKey: body.recoveryKey, recoverySavedAt: null }
    await context.store.updateUser(user.id, changes)
    return json({ user: publicUser({ ...user, ...changes }) })
  },

  /** Only account metadata changes here. The demo account is always set up, so it's answered as is. */
  async 'POST setup'(context, { user }) {
    const input = await read(context.request, setupRequestSchema)
    if ('response' in input) return input.response
    if (user.demo) return json({ user: publicUser(user) })
    const now = Date.now()
    if (input.data.step === 'recovery-saved') {
      // A code replaced on another device isn't a guess, so it isn't counted as a failure.
      const { ok } = await verifyKey(input.data.recoveryAuthKey, user.recoveryHash)
      if (!ok) {
        return fail(409, 'recovery_replaced', messages.error_recovery_replaced())
      }
      const changes = { recoverySavedAt: user.recoverySavedAt ?? now }
      await context.store.updateUser(user.id, changes)
      return json({ user: publicUser({ ...user, ...changes }) })
    }
    if (user.recoverySavedAt === null) {
      return fail(409, 'recovery_unsaved', messages.error_recovery_unsaved())
    }
    const changes = { startedAt: user.startedAt ?? now }
    await context.store.updateUser(user.id, changes)
    return json({ user: publicUser({ ...user, ...changes }) })
  },

  async 'GET sessions'(context, { user }) {
    return json({ count: await context.store.countSessions(user.id, Date.now()) })
  },

  async 'POST sessions/revoke-others'(context, { user, session }) {
    if (user.demo) return demoLocked()
    // Tabs in this browser share this session, so they stay signed in.
    const ended = await context.store.deleteSessions(user.id, session.tokenHash)
    announceEnded(ended, 'signed_out_elsewhere')
    return json({ ended: ended.length })
  },
}

/** A tab's own background checks: their own rate budget, and they never slide the session. */
const WATCH_ROUTES = new Set(['GET events', 'GET session'])

export async function handleAuth(request: Request, path: string): Promise<Response> {
  const ip = clientIp(request)
  const key = `${request.method} ${path.replace(/\/+$/, '')}`
  const watching = WATCH_ROUTES.has(key)
  const wait = await (watching ? limiter.take(`watch|${ip}`, RULES.sessionWatch) : limiter.take(`any|${ip}`, RULES.addressRequests))
  if (wait) return tooMany(wait)
  try {
    const context: Context = { request, store: await store(), ip }
    const open = routes[key]
    if (open) return await open(context)
    const guarded = sessionRoutes[key]
    if (!guarded) return fail(404, 'not_found', messages.error_not_found())
    const active = await currentSession(context.store, request, Date.now(), { extend: !watching })
    if (!active) return unauthorized(endedReason(tokenHashOf(request)))
    return await guarded(context, active)
  } catch (error) {
    console.error('[auth]', key, error)
    return fail(500, 'server_error', messages.error_server())
  }
}
