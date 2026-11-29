import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { newDataKey, newRecoveryCode, newSalt, passwordKeys, PBKDF2_ITERATIONS, recoveryKeys, unwrapKey, wrapKey } from '~/lib/crypto/keys'
import { DEMO_CREDENTIALS } from '~/lib/demo'
import { handleAuth, store } from './auth-api.server'

// The whole sign-in flow against a throwaway SQLite database, the way a browser
// drives it: keys derived here, only keys and wrapped keys sent.
const dir = mkdtempSync(join(tmpdir(), 'orora-auth-'))
process.env.ORORA_DATA_DIR = dir
process.env.ORORA_VAULT_SECRET = 'test-secret-0123456789abcdef-0123456789abcdef'
after(async () => {
  await (await store()).close()
  rmSync(dir, { recursive: true, force: true })
})

type Reply = { status: number; body: any; cookie: string | null }

let address = 0
/** Each test uses its own address, so per-address limits don't spill between tests. */
const newAddress = () => `203.0.113.${++address}`

async function call(ip: string, method: string, path: string, body?: unknown, cookie?: string, https = false): Promise<Reply> {
  const headers = new Headers({ 'cf-connecting-ip': ip })
  if (body !== undefined) headers.set('content-type', 'application/json')
  if (cookie) headers.set('cookie', cookie.split(';')[0]!)
  if (https) headers.set('x-forwarded-proto', 'https')
  const response = await handleAuth(
    new Request(`http://localhost/api/auth/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    path,
  )
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: response.headers.get('set-cookie') }
}

async function newAccount(ip: string, email: string, password: string) {
  const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
  const keys = await passwordKeys(password, kdf)
  const code = newRecoveryCode()
  const recovery = await recoveryKeys(code)
  const raw = newDataKey()
  const reply = await call(ip, 'POST', 'register', {
    name: 'Thandi Test',
    email,
    kdf,
    authKey: keys.authKey,
    passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
    recoveryAuthKey: recovery.authKey,
    recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
  })
  return { reply, raw, code, kdf, keys }
}

describe('auth API', () => {
  it('registers, signs in with keys only, and unlocks the same data key', async () => {
    const ip = newAddress()
    const { reply, raw } = await newAccount(ip, 'Thandi@Example.test', 'correct horse battery')
    assert.equal(reply.status, 201)
    assert.equal(reply.body.user.email, 'thandi@example.test')
    assert.match(reply.cookie!, /^orora_session=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Strict$/)

    assert.equal((await newAccount(ip, 'thandi@example.test', 'other password')).reply.status, 409)

    const me = await call(ip, 'GET', 'me', undefined, reply.cookie!)
    assert.equal(me.status, 200)
    assert.equal(me.body.deviceKey, reply.body.deviceKey)
    assert.equal((await call(ip, 'GET', 'me')).status, 401)

    const { kdf } = (await call(ip, 'POST', 'prelogin', { email: 'thandi@example.test' })).body
    const keys = await passwordKeys('correct horse battery', kdf)
    const login = await call(ip, 'POST', 'login', { email: 'thandi@example.test', authKey: keys.authKey })
    assert.equal(login.status, 200)
    assert.deepEqual(await unwrapKey(login.body.passwordKey, keys.wrapKey, 'password'), raw)
    assert.notEqual(login.body.deviceKey, reply.body.deviceKey, 'each session has its own device key')

    const wrong = await passwordKeys('correct horse battery!', kdf)
    assert.equal((await call(ip, 'POST', 'login', { email: 'thandi@example.test', authKey: wrong.authKey })).status, 401)
  })

  it('answers prelogin for unknown emails with stable made-up settings', async () => {
    const ip = newAddress()
    const a = await call(ip, 'POST', 'prelogin', { email: 'nobody@example.test' })
    const b = await call(ip, 'POST', 'prelogin', { email: 'nobody@example.test' })
    assert.equal(a.status, 200)
    assert.deepEqual(a.body, b.body)
    assert.equal(a.body.kdf.iterations, PBKDF2_ITERATIONS)
    assert.equal((await call(ip, 'POST', 'prelogin', { email: 'other@example.test' })).body.kdf.salt === a.body.kdf.salt, false)
  })

  it('changes the password and signs every other device out', async () => {
    const ip = newAddress()
    const first = await newAccount(ip, 'pass@example.test', 'first password')
    const login = await call(ip, 'POST', 'login', { email: 'pass@example.test', authKey: first.keys.authKey })
    const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
    const next = await passwordKeys('second password', kdf)
    const change = {
      currentAuthKey: first.keys.authKey,
      kdf,
      authKey: next.authKey,
      passwordKey: await wrapKey(first.raw, next.wrapKey, 'password'),
    }
    const refused = await call(ip, 'POST', 'password', { ...change, currentAuthKey: next.authKey }, login.cookie!)
    assert.equal(refused.status, 400)
    assert.ok(refused.body.error.fields.currentPassword)

    const changed = await call(ip, 'POST', 'password', change, login.cookie!)
    assert.deepEqual(changed.body, { ended: 1 })
    assert.equal((await call(ip, 'GET', 'me', undefined, first.reply.cookie!)).status, 401, 'the other device is signed out')
    assert.equal((await call(ip, 'GET', 'me', undefined, login.cookie!)).status, 200, 'this one stays')
    assert.equal((await call(ip, 'POST', 'login', { email: 'pass@example.test', authKey: first.keys.authKey })).status, 401)
    assert.equal((await call(ip, 'POST', 'login', { email: 'pass@example.test', authKey: next.authKey })).status, 200)
  })

  it('resets a forgotten password with the recovery code, which then stops working', async () => {
    const ip = newAddress()
    const { reply, raw, code } = await newAccount(ip, 'forgot@example.test', 'lost password')
    const recovery = await recoveryKeys(code)
    const other = await recoveryKeys(newRecoveryCode())
    assert.equal((await call(ip, 'POST', 'recovery/start', { email: 'forgot@example.test', recoveryAuthKey: other.authKey })).status, 400)

    const start = await call(ip, 'POST', 'recovery/start', { email: 'forgot@example.test', recoveryAuthKey: recovery.authKey })
    assert.equal(start.status, 200)
    const unlocked = await unwrapKey(start.body.recoveryKey, recovery.wrapKey, 'recovery')
    assert.deepEqual(unlocked, raw)

    const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
    const keys = await passwordKeys('found password', kdf)
    const nextCode = await recoveryKeys(newRecoveryCode())
    const finish = await call(ip, 'POST', 'recovery/finish', {
      email: 'forgot@example.test',
      recoveryAuthKey: recovery.authKey,
      kdf,
      authKey: keys.authKey,
      passwordKey: await wrapKey(unlocked, keys.wrapKey, 'password'),
      newRecoveryAuthKey: nextCode.authKey,
      newRecoveryKey: await wrapKey(unlocked, nextCode.wrapKey, 'recovery'),
    })
    assert.equal(finish.status, 200)
    assert.equal((await call(ip, 'GET', 'me', undefined, reply.cookie!)).status, 401, 'old sessions are gone')
    assert.equal((await call(ip, 'POST', 'recovery/start', { email: 'forgot@example.test', recoveryAuthKey: recovery.authKey })).status, 400)
    const login = await call(ip, 'POST', 'login', { email: 'forgot@example.test', authKey: keys.authKey })
    assert.deepEqual(await unwrapKey(login.body.passwordKey, keys.wrapKey, 'password'), raw, 'same data key, so the data survives')
  })

  it('stops guessing at one account after ten wrong tries, from any address', async () => {
    const { keys } = await newAccount(newAddress(), 'target@example.test', 'right password')
    const wrong = Buffer.alloc(32, 1).toString('base64')
    for (let i = 0; i < 10; i++) {
      assert.equal((await call(newAddress(), 'POST', 'login', { email: 'target@example.test', authKey: wrong })).status, 401)
    }
    const blocked = await call(newAddress(), 'POST', 'login', { email: 'target@example.test', authKey: keys.authKey })
    assert.equal(blocked.status, 429)
    assert.equal(blocked.body.error.code, 'rate_limited')
  })

  it('keeps the demo account from being changed or closed', async () => {
    const ip = newAddress()
    const { kdf } = (await call(ip, 'POST', 'prelogin', { email: DEMO_CREDENTIALS.email })).body
    const keys = await passwordKeys(DEMO_CREDENTIALS.password, kdf)
    const login = await call(ip, 'POST', 'login', { email: DEMO_CREDENTIALS.email, authKey: keys.authKey })
    assert.equal(login.status, 200)
    assert.equal(login.body.user.demo, true)
    assert.equal((await call(ip, 'PATCH', 'me', { name: 'Mallory', email: 'm@example.test' }, login.cookie!)).body.error.code, 'demo_locked')
    assert.equal((await call(ip, 'DELETE', 'me', { authKey: keys.authKey }, login.cookie!)).status, 403)
    assert.equal((await call(ip, 'POST', 'sessions/revoke-others', undefined, login.cookie!)).status, 403)
  })

  it('closes an account only with the password, and signs out cleanly', async () => {
    const ip = newAddress()
    const { reply, keys } = await newAccount(ip, 'leaving@example.test', 'goodbye password')
    const wrong = await call(ip, 'DELETE', 'me', { authKey: Buffer.alloc(32, 2).toString('base64') }, reply.cookie!)
    assert.equal(wrong.status, 400)
    assert.ok(wrong.body.error.fields.password)
    const closed = await call(ip, 'DELETE', 'me', { authKey: keys.authKey }, reply.cookie!)
    assert.equal(closed.status, 204)
    assert.match(closed.cookie!, /Max-Age=0/)
    assert.equal((await call(ip, 'POST', 'login', { email: 'leaving@example.test', authKey: keys.authKey })).status, 401)

    const again = await newAccount(ip, 'leaving@example.test', 'back again')
    const out = await call(ip, 'POST', 'logout', undefined, again.reply.cookie!)
    assert.equal(out.status, 204)
    assert.equal((await call(ip, 'GET', 'me', undefined, again.reply.cookie!)).status, 401)
  })

  it('uses a __Host- Secure cookie over HTTPS', async () => {
    const ip = newAddress()
    const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
    const keys = await passwordKeys('secure password', kdf)
    const raw = newDataKey()
    const recovery = await recoveryKeys(newRecoveryCode())
    const body = {
      name: 'Sipho Secure',
      email: 'secure@example.test',
      kdf,
      authKey: keys.authKey,
      passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
      recoveryAuthKey: recovery.authKey,
      recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
    }
    const reply = await call(ip, 'POST', 'register', body, undefined, true)
    assert.match(reply.cookie!, /^__Host-orora_session=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Strict; Secure$/)
    assert.equal((await call(ip, 'GET', 'me', undefined, reply.cookie!.replace('__Host-', ''), true)).status, 401, 'the plain name isn’t read over HTTPS')
    assert.equal((await call(ip, 'GET', 'me', undefined, reply.cookie!, true)).status, 200)
  })

  it('refuses weak key settings and malformed keys', async () => {
    const ip = newAddress()
    const weak = await call(ip, 'POST', 'register', {
      name: 'Weak',
      email: 'weak@example.test',
      kdf: { salt: newSalt(), iterations: 1_000 },
      authKey: 'not-a-key',
      passwordKey: { iv: 'x', ct: 'y' },
      recoveryAuthKey: 'nope',
      recoveryKey: { iv: 'x', ct: 'y' },
    })
    assert.equal(weak.status, 400)
  })
})
