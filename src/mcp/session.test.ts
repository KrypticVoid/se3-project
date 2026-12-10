import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it, mock } from 'node:test'
import { toBase64 } from '~/lib/crypto/bytes'
import { importDataKey, open, seal } from '~/lib/crypto/envelope'
import { newDataKey, newSalt, passwordKeys, PBKDF2_ITERATIONS, wrapKey } from '~/lib/crypto/keys'
import { lock, vaultKey } from '~/lib/keyring'
import { z } from 'zod'
import { checkedOrigin, openSession, sessionCookieFrom, sessionFile, signIn, SignedOutError, signOut } from './session'

describe('where the MCP server may sign in', () => {
  it('takes HTTPS anywhere and HTTP only on this computer, keeping just the origin', () => {
    assert.equal(checkedOrigin('https://orora.example/some/path?x=1'), 'https://orora.example')
    assert.equal(checkedOrigin('http://localhost:3000'), 'http://localhost:3000')
    assert.equal(checkedOrigin('http://127.0.0.1:3000/'), 'http://127.0.0.1:3000')
    assert.throws(() => checkedOrigin('http://orora.example'))
    assert.throws(() => checkedOrigin('ftp://localhost'))
    assert.throws(() => checkedOrigin('orora.example'))
  })

  it('reads the session cookie, under either of its names, and nothing else', () => {
    assert.equal(sessionCookieFrom(['other=1; Path=/', 'orora_session=abc; Path=/; HttpOnly']), 'orora_session=abc')
    assert.equal(sessionCookieFrom(['__Host-orora_session=xyz; Path=/; Secure']), '__Host-orora_session=xyz')
    assert.equal(sessionCookieFrom(['orora_session=; Max-Age=0']), null)
    assert.equal(sessionCookieFrom([]), null)
  })

  it('keeps the session in the config folder', () => {
    assert.equal(sessionFile({ XDG_CONFIG_HOME: '/tmp/config' }), '/tmp/config/orora/mcp-session.json')
  })
})

describe('signing in, opening the session and signing out', () => {
  const origin = 'http://localhost:3999'
  const email = 'agent@example.com'
  const password = 'correct horse battery staple'
  const user = { id: 'user-mcp', name: 'Thandi', email, createdAt: '2026-01-01T00:00:00.000Z' }
  const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
  const deviceKey = toBase64(newDataKey())
  const dataKey = newDataKey()
  let authKey = ''
  let passwordKey: Awaited<ReturnType<typeof wrapKey>>
  let folder = ''
  let file = ''
  const live = new Set<string>()
  const requests: string[] = []

  const reply = (body: unknown, status = 200, cookie?: string) =>
    new Response(JSON.stringify(body), { status, headers: [['Content-Type', 'application/json'], ...(cookie ? [['Set-Cookie', cookie] as [string, string]] : [])] })
  const unauthorized = () => reply({ error: { code: 'unauthorized', message: 'Signed out' } }, 401)

  before(async () => {
    const keys = await passwordKeys(password, kdf)
    authKey = keys.authKey
    passwordKey = await wrapKey(dataKey, keys.wrapKey, 'password')
    folder = await mkdtemp(join(tmpdir(), 'orora-mcp-'))
    file = join(folder, 'orora', 'mcp-session.json')
    // The server's side, as far as these four routes go.
    mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
      const headers = new Headers(init.headers)
      requests.push(`${init.method} ${url.pathname} origin=${headers.get('origin')}`)
      const cookie = headers.get('cookie') ?? ''
      const body = init.body ? (JSON.parse(String(init.body)) as Record<string, string>) : {}
      switch (`${init.method} ${url.pathname}`) {
        case 'POST /api/auth/prelogin':
          return reply({ kdf })
        case 'POST /api/auth/login': {
          if (body.email !== email || body.authKey !== authKey) return reply({ error: { code: 'invalid_credentials', message: 'Wrong email or password' } }, 401)
          live.add('orora_session=token-1')
          return reply({ user, deviceKey, passwordKey }, 200, 'orora_session=token-1; Path=/; HttpOnly; SameSite=Strict')
        }
        case 'GET /api/auth/me':
          return live.has(cookie) ? reply({ user, deviceKey }) : unauthorized()
        case 'POST /api/auth/logout':
          live.delete(cookie)
          return new Response(null, { status: 204 })
        default:
          return reply({ error: { code: 'not_found', message: 'Not found' } }, 404)
      }
    })
  })

  after(async () => {
    mock.restoreAll()
    lock()
    await rm(folder, { recursive: true, force: true })
  })

  it('refuses a wrong password, saving nothing', async () => {
    await assert.rejects(signIn(origin, email, 'wrong password', file), { name: 'OroraRequestError', message: 'Wrong email or password' })
    await assert.rejects(stat(file))
  })

  it('saves only the cookie and the data key wrapped by the device key, readable by this user alone', async () => {
    assert.equal((await signIn(origin, email, password, file)).id, user.id)
    const saved = await readFile(file, 'utf8')
    assert.equal((await stat(file)).mode & 0o777, 0o600)
    assert.equal((await stat(join(folder, 'orora'))).mode & 0o777, 0o700)
    assert.ok(!saved.includes(password))
    assert.ok(!saved.includes(authKey))
    assert.ok(!saved.includes(toBase64(dataKey)))
    assert.deepEqual(Object.keys(JSON.parse(saved) as object).sort(), ['cookie', 'dataKey', 'origin', 'userId'])
    // Every request names ORORA itself as its origin.
    assert.ok(requests.every((line) => line.endsWith(`origin=${origin}`)))
  })

  it('opens the account with the same data key the browser uses', async () => {
    const session = await openSession(file)
    assert.equal(session.user.id, user.id)
    const sealed = await seal(vaultKey(user.id), user.id, 'setting:goals', ['a goal'])
    assert.deepEqual(await open(await importDataKey(dataKey), user.id, 'setting:goals', sealed, z.array(z.string())), ['a goal'])
  })

  it('ends the session on the server when signing out, so the saved key never opens again', async () => {
    assert.equal(await signOut(file), 'ended')
    assert.equal(live.size, 0)
    await assert.rejects(stat(file))
    assert.throws(() => vaultKey(user.id))
    await assert.rejects(openSession(file), SignedOutError)
    assert.equal(await signOut(file), 'none')
  })

  it('treats a session the server ended as signed out', async () => {
    await signIn(origin, email, password, file)
    live.clear()
    await assert.rejects(openSession(file), SignedOutError)
  })
})
