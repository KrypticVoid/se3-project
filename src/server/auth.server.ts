import '@tanstack/react-start/server-only'
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { secrets } from './secret.server'
import type { AccountStore, SessionRecord, UserRecord } from './store.server'

/*
 * Sign-in on the server: hashing the keys browsers prove passwords with, and
 * sessions held in an HttpOnly cookie that page scripts can't read.
 */

/* ------------------------------------------------------------------ hashing */

const scryptAsync = promisify(scrypt) as (password: Buffer, salt: Buffer, keylen: number, options: object) => Promise<Buffer>

// The auth key is already stretched by 600 000 PBKDF2 rounds in the browser, and
// can't be tested without the server secret, so this only has to make a stolen
// hash expensive to test, not slow every sign-in. 2^12 (4 MiB) takes ~10 ms of
// CPU: about a tenth of a second on a free-plan server's tenth of a core.
const LOG_N = 12
const scryptOptions = (logN: number) => ({ N: 2 ** logN, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
const HASH_BYTES = 32

const pepper = (value: string, secret: Buffer) => createHmac('sha256', secret).update(value).digest()

/** "s2$<secret id>$<log2 N>$<salt>$<hash>": scrypt over the auth key, peppered with the server secret. */
export async function hashKey(authKey: string): Promise<string> {
  const { current } = secrets()
  const salt = randomBytes(16)
  const hash = await scryptAsync(pepper(authKey, current.value), salt, HASH_BYTES, scryptOptions(LOG_N))
  return ['s2', current.id, String(LOG_N), salt.toString('base64'), hash.toString('base64')].join('$')
}

/** Reads "s2$id$logN$salt$hash", and the older "s1$id$salt$hash" (always 2^14). */
function parse(stored: string) {
  const parts = stored.split('$')
  if (parts[0] === 's1' && parts.length === 4) return { secretId: parts[1]!, logN: 14, salt: parts[2]!, hash: parts[3]! }
  if (parts[0] === 's2' && parts.length === 5) {
    const logN = Number(parts[2])
    if (Number.isInteger(logN) && logN >= 10 && logN <= 20) return { secretId: parts[1]!, logN, salt: parts[3]!, hash: parts[4]! }
  }
  return null
}

/** Whether a hash was made with a secret this server still has (if not, nothing can ever match it). */
export function knowsSecretOf(stored: string) {
  const parsed = parse(stored)
  return !!parsed && secrets().all.some((s) => s.id === parsed.secretId)
}

/** Whether the key matches, and whether the hash should be re-made (older secret or settings). */
export async function verifyKey(authKey: string, stored: string): Promise<{ ok: boolean; stale: boolean }> {
  const parsed = parse(stored)
  const { current, all } = secrets()
  const secret = parsed && all.find((s) => s.id === parsed.secretId)
  if (!parsed || !secret) {
    await burn()
    return { ok: false, stale: false }
  }
  const expected = Buffer.from(parsed.hash, 'base64')
  const actual = await scryptAsync(pepper(authKey, secret.value), Buffer.from(parsed.salt, 'base64'), expected.length, scryptOptions(parsed.logN))
  const ok = actual.length === expected.length && timingSafeEqual(actual, expected)
  return { ok, stale: ok && (secret.id !== current.id || parsed.logN !== LOG_N) }
}

/** The same work as a real check, for emails with no account, so timing doesn't reveal which exist. */
export async function burn() {
  await scryptAsync(Buffer.alloc(32), Buffer.alloc(16), HASH_BYTES, scryptOptions(LOG_N))
}

/* ----------------------------------------------------------------- sessions */

/** Sessions last 30 days from the last time they were used. */
const SESSION_MS = 30 * 24 * 60 * 60 * 1000
/** Only push the expiry forward once a day, so ordinary requests don't all write. */
const EXTEND_AFTER_MS = 24 * 60 * 60 * 1000

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export async function startSession(store: AccountStore, userId: string, now = Date.now()) {
  const token = randomBytes(32).toString('base64url')
  const session: SessionRecord = {
    tokenHash: sha256(token),
    userId,
    deviceKey: randomBytes(32).toString('base64'),
    createdAt: now,
    expiresAt: now + SESSION_MS,
  }
  await store.insertSession(session)
  return { token, session }
}

export type ActiveSession = { user: UserRecord; session: SessionRecord }

/**
 * The stored hash of the request's session token, or null without a usable
 * cookie. Also names a session that has already ended, so a 401 can say why
 * (src/server/session-events.server.ts).
 */
export function tokenHashOf(request: Request): string | null {
  const token = readCookie(request)
  if (!token || token.length > 100) return null
  return sha256(token)
}

/**
 * The signed-in account for a request, or null; expired sessions are removed on
 * sight. A session in use slides forward once a day; `extend: false` looks without sliding, for the background checks an open
 * tab makes by itself, so a forgotten tab doesn't keep a session alive forever.
 */
export async function currentSession(
  store: AccountStore,
  request: Request,
  now = Date.now(),
  { extend = true }: { extend?: boolean } = {},
): Promise<ActiveSession | null> {
  const hash = tokenHashOf(request)
  if (!hash) return null
  const session = await store.session(hash)
  if (!session) return null
  if (session.expiresAt <= now) {
    await store.deleteSession(session.tokenHash)
    return null
  }
  const user = await store.userById(session.userId)
  if (!user) return null
  if (extend && session.expiresAt - now < SESSION_MS - EXTEND_AFTER_MS) {
    session.expiresAt = now + SESSION_MS
    await store.extendSession(session.tokenHash, session.expiresAt)
  }
  return { user, session }
}

/* ------------------------------------------------------------------ cookies */

// Over HTTPS the cookie takes the __Host- prefix: browsers then insist it's
// Secure, has no Domain and covers the whole site, so a subdomain can't plant
// or overwrite it. Local http://localhost gets a plain name.
const SECURE_NAME = '__Host-orora_session'
const PLAIN_NAME = 'orora_session'

/** HTTPS directly, or behind a proxy that says so (Render terminates TLS in front of the app). */
export function isHttps(request: Request) {
  return new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https'
}

function readCookie(request: Request): string | null {
  const header = request.headers.get('cookie')
  if (!header) return null
  const name = isHttps(request) ? SECURE_NAME : PLAIN_NAME
  for (const part of header.split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim())
  }
  return null
}

/**
 * HttpOnly: scripts on the page can't read it. SameSite=Strict: other sites
 * can't make the browser send it. Only /api/auth/* reads it.
 */
export function sessionCookie(request: Request, token: string, expiresAt: number) {
  const secure = isHttps(request)
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000))
  return [
    `${secure ? SECURE_NAME : PLAIN_NAME}=${token}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Strict',
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}

export function clearedCookie(request: Request) {
  const secure = isHttps(request)
  return [`${secure ? SECURE_NAME : PLAIN_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly', 'SameSite=Strict', ...(secure ? ['Secure'] : [])].join(
    '; ',
  )
}
