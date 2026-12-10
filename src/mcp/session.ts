import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { apiErrorSchema, loginResponseSchema, preloginResponseSchema, sessionResponseSchema, wrappedKeySchema, type User } from '~/lib/auth'
import { importDeviceKey, passwordKeys, unwrapKey, wrapKey } from '~/lib/crypto/keys'
import { lock, unlock } from '~/lib/keyring'
import * as messages from '~/paraglide/messages.js'

// Like a browser tab: the data key is kept only wrapped by the device key the server holds for this session,
// so it opens while the session lives (17 idle minutes, 12 hours at most) and never after a sign-out.

const savedSessionSchema = z.object({
  origin: z.url(),
  userId: z.string().min(1),
  /** The session cookie, `name=value`. */
  cookie: z.string().min(1),
  dataKey: wrappedKeySchema,
})
type SavedSession = z.infer<typeof savedSessionSchema>

export type OpenSession = { origin: string; cookie: string; user: User }

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const REQUEST_TIMEOUT_MS = 20_000

export class OroraRequestError extends Error {
  readonly code: string
  readonly status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'OroraRequestError'
    this.code = code
    this.status = status
  }
}

/** Not signed in, or the server ended the session. */
export class SignedOutError extends Error {
  constructor() {
    super(messages.mcp_signed_out())
    this.name = 'SignedOutError'
  }
}

export function sessionFile(env: NodeJS.ProcessEnv = process.env) {
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'orora', 'mcp-session.json')
}

/** HTTPS only, except on this machine; just the origin, so a path can't redirect the requests. */
export function checkedOrigin(address: string): string {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    throw new Error(messages.mcp_address_invalid())
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) throw new Error(messages.mcp_address_insecure())
  return url.origin
}

/** The cookie the server set, as `name=value`. */
export function sessionCookieFrom(setCookies: string[]): string | null {
  for (const header of setCookies) {
    const pair = header.split(';')[0]?.trim() ?? ''
    const name = pair.slice(0, pair.indexOf('='))
    if ((name === 'orora_session' || name === '__Host-orora_session') && pair.length > name.length + 1) return pair
  }
  return null
}

type RequestOptions = { method?: 'GET' | 'POST'; body?: unknown; cookie?: string }

/** Same-origin JSON only; redirects are refused so the cookie never goes anywhere else. */
export async function ororaRequest(origin: string, path: string, { method = 'GET', body, cookie }: RequestOptions = {}) {
  const response = await fetch(new URL(path, origin), {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      // ORORA refuses changes from other sites; this is the site itself.
      Origin: origin,
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(cookie && { Cookie: cookie }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const parsed: unknown = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(parsed)
    if (!error.success) throw new OroraRequestError(messages.error_generic(), 'unknown_error', response.status)
    // A wrong password is a 401 too, with its own code and message.
    if (response.status === 401 && error.data.error.code === 'unauthorized') throw new SignedOutError()
    throw new OroraRequestError(error.data.error.message, error.data.error.code, response.status)
  }
  return { body: parsed, setCookies: response.headers.getSetCookie() }
}

async function save(saved: SavedSession, file: string) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(file, JSON.stringify(saved), { mode: 0o600 })
  // writeFile's mode only applies to a new file.
  await chmod(file, 0o600)
}

async function load(file: string): Promise<SavedSession | null> {
  try {
    return savedSessionSchema.parse(JSON.parse(await readFile(file, 'utf8')))
  } catch {
    return null
  }
}

/** The password is used here and dropped; only the wrapped data key is written down. */
export async function signIn(address: string, email: string, password: string, file = sessionFile()): Promise<User> {
  const origin = checkedOrigin(address)
  const { kdf } = preloginResponseSchema.parse((await ororaRequest(origin, '/api/auth/prelogin', { method: 'POST', body: { email } })).body)
  const keys = await passwordKeys(password, kdf)
  const answer = await ororaRequest(origin, '/api/auth/login', { method: 'POST', body: { email, authKey: keys.authKey } })
  const { user, deviceKey, passwordKey } = loginResponseSchema.parse(answer.body)
  const cookie = sessionCookieFrom(answer.setCookies)
  if (!cookie) throw new OroraRequestError(messages.error_generic(), 'no_session', 500)

  let raw: Uint8Array<ArrayBuffer>
  try {
    raw = await unwrapKey(passwordKey, keys.wrapKey, 'password')
  } catch {
    await ororaRequest(origin, '/api/auth/logout', { method: 'POST', cookie }).catch(() => undefined)
    throw new Error(messages.error_key_unlock_failed())
  }
  try {
    const dataKey = await wrapKey(raw, await importDeviceKey(deviceKey), 'device')
    await save({ origin, userId: user.id, cookie, dataKey }, file)
  } finally {
    raw.fill(0)
  }
  return user
}

/** Unlocks the keyring for the saved session's account; throws SignedOutError when there's none. */
export async function openSession(file = sessionFile()): Promise<OpenSession> {
  const saved = await load(file)
  if (!saved) throw new SignedOutError()
  const { user, deviceKey } = sessionResponseSchema.parse((await ororaRequest(saved.origin, '/api/auth/me', { cookie: saved.cookie })).body)
  if (user.id !== saved.userId) throw new SignedOutError()
  let raw: Uint8Array<ArrayBuffer>
  try {
    raw = await unwrapKey(saved.dataKey, await importDeviceKey(deviceKey), 'device')
  } catch {
    // A device key from another session: this copy will never open again.
    await rm(file, { force: true })
    throw new SignedOutError()
  }
  await unlock(user.id, raw)
  raw.fill(0) // unlock kept its own copy
  return { origin: saved.origin, cookie: saved.cookie, user }
}

export type SignOutResult = 'ended' | 'unreachable' | 'none'

/** Ends the session on the server too, so the wrapped key can't be opened again. */
export async function signOut(file = sessionFile()): Promise<SignOutResult> {
  lock()
  const saved = await load(file)
  await rm(file, { force: true })
  if (!saved) return 'none'
  try {
    await ororaRequest(saved.origin, '/api/auth/logout', { method: 'POST', cookie: saved.cookie })
    return 'ended'
  } catch (error) {
    // Already over on the server is still over.
    return error instanceof SignedOutError ? 'ended' : 'unreachable'
  }
}
