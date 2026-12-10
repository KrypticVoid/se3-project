import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { newDataKey, newRecoveryCode, newSalt, passwordKeys, PBKDF2_ITERATIONS, recoveryKeys, unwrapKey, wrapKey } from '~/lib/crypto/keys'
import { DEMO_CREDENTIALS } from '~/lib/demo'
import { handleAuth, store } from './auth-api.server'
import { closeAllStreams } from './session-events.server'
import { readStream } from './session-stream.testing'

const dir = mkdtempSync(join(tmpdir(), 'orora-auth-'))
process.env.ORORA_DATA_DIR = dir
process.env.ORORA_TRUST_PROXY = 'true'
process.env.ORORA_VAULT_SECRET = 'test-secret-0123456789abcdef-0123456789abcdef'
after(async () => {
  // Open streams would keep the process (and node --test) running.
  closeAllStreams()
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

/** The browser's session stream, as /api/auth/events answers it. */
async function openEvents(ip: string, cookie?: string) {
  const headers = new Headers({ 'cf-connecting-ip': ip, accept: 'text/event-stream' })
  if (cookie) headers.set('cookie', cookie.split(';')[0]!)
  const response = await handleAuth(new Request('http://localhost/api/auth/events', { headers }), 'events')
  return { response, stream: response.status === 200 ? readStream(response) : null }
}

/** A stream that must be open: it has said 'ready'. */
async function listening(ip: string, cookie: string) {
  const { response, stream } = await openEvents(ip, cookie)
  assert.equal(response.status, 200)
  assert.equal((await stream!.next()).event, 'ready')
  return stream!
}

const ended = (reason: string) => ({ event: 'ended', data: JSON.stringify({ reason }) })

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
    assert.match(reply.cookie!, /^orora_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict$/, 'a session cookie: closing the browser ends it')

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
    const first = await call(ip, 'POST', 'prelogin', { email: 'nobody@example.test' })
    const second = await call(ip, 'POST', 'prelogin', { email: 'nobody@example.test' })
    assert.equal(first.status, 200)
    assert.deepEqual(first.body, second.body)
    assert.equal(first.body.kdf.iterations, PBKDF2_ITERATIONS)
    assert.equal((await call(ip, 'POST', 'prelogin', { email: 'other@example.test' })).body.kdf.salt === first.body.kdf.salt, false)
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

    const other = await listening(ip, first.reply.cookie!)
    try {
      const changed = await call(ip, 'POST', 'password', change, login.cookie!)
      assert.deepEqual(changed.body, { ended: 1 })
      assert.deepEqual(await other.next(), ended('password_changed'), 'the other device hears it at once')
      assert.ok(await other.closes())
    } finally {
      await other.cancel()
    }
    const gone = await call(ip, 'GET', 'me', undefined, first.reply.cookie!)
    assert.equal(gone.status, 401, 'the other device is signed out')
    assert.equal(gone.body.error.reason, 'password_changed')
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
    const old = await listening(ip, reply.cookie!)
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
    try {
      assert.deepEqual(await old.next(), ended('password_reset'), 'every old session hears it')
    } finally {
      await old.cancel()
    }
    const fresh = await listening(ip, finish.cookie!)
    try {
      assert.ok(await fresh.quiet(100), 'the session the reset started stays')
    } finally {
      await fresh.cancel()
    }
    assert.equal((await call(ip, 'GET', 'me', undefined, reply.cookie!)).status, 401, 'old sessions are gone')
    assert.equal((await call(ip, 'POST', 'recovery/start', { email: 'forgot@example.test', recoveryAuthKey: recovery.authKey })).status, 400)
    const login = await call(ip, 'POST', 'login', { email: 'forgot@example.test', authKey: keys.authKey })
    assert.deepEqual(await unwrapKey(login.body.passwordKey, keys.wrapKey, 'password'), raw, 'same data key, so the data survives')
  })

  it('stops one address guessing at an account, without locking the owner out elsewhere', async () => {
    const { keys } = await newAccount(newAddress(), 'target@example.test', 'right password')
    const wrong = Buffer.alloc(32, 1).toString('base64')
    const attacker = newAddress()
    for (let i = 0; i < 10; i++) {
      assert.equal((await call(attacker, 'POST', 'login', { email: 'target@example.test', authKey: wrong })).status, 401)
    }
    const blocked = await call(attacker, 'POST', 'login', { email: 'target@example.test', authKey: keys.authKey })
    assert.equal(blocked.status, 429)
    assert.equal(blocked.body.error.code, 'rate_limited')
    assert.equal((await call(newAddress(), 'POST', 'login', { email: 'target@example.test', authKey: keys.authKey })).status, 200, 'the owner still signs in')
  })

  it('stops guessing at one account spread over many addresses', async () => {
    const { keys } = await newAccount(newAddress(), 'spread@example.test', 'right password')
    const wrong = Buffer.alloc(32, 2).toString('base64')
    for (let i = 0; i < 100; i++) {
      assert.equal((await call(newAddress(), 'POST', 'login', { email: 'spread@example.test', authKey: wrong })).status, 401)
    }
    assert.equal((await call(newAddress(), 'POST', 'login', { email: 'spread@example.test', authKey: keys.authKey })).status, 429)
  })

  it('answers an email without an account the same way, limits included', async () => {
    const wrong = Buffer.alloc(32, 3).toString('base64')
    const ip = newAddress()
    for (let i = 0; i < 10; i++) {
      const reply = await call(ip, 'POST', 'login', { email: 'nobody@example.test', authKey: wrong })
      assert.equal(reply.status, 401)
      assert.equal(reply.body.error.code, 'invalid_credentials')
    }
    assert.equal((await call(ip, 'POST', 'login', { email: 'nobody@example.test', authKey: wrong })).status, 429)
  })

  it('never locks the shared demo account, whose password is public', async () => {
    const ip = newAddress()
    const { kdf } = (await call(ip, 'POST', 'prelogin', { email: DEMO_CREDENTIALS.email })).body
    const keys = await passwordKeys(DEMO_CREDENTIALS.password, kdf)
    const wrong = Buffer.alloc(32, 4).toString('base64')
    for (let i = 0; i < 12; i++) await call(ip, 'POST', 'login', { email: DEMO_CREDENTIALS.email, authKey: wrong })
    assert.equal((await call(ip, 'POST', 'login', { email: DEMO_CREDENTIALS.email, authKey: keys.authKey })).status, 200)
  })

  it('reads no more than its limit of a body sent without a length', async () => {
    let sent = 0
    const chunk = new Uint8Array(4096).fill(0x20)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += chunk.byteLength
        // Endless unless the server stops reading.
        if (sent > 1024 * 1024) controller.close()
        else controller.enqueue(chunk)
      },
    })
    const headers = new Headers({ 'cf-connecting-ip': newAddress(), 'content-type': 'application/json' })
    const request = new Request('http://localhost/api/auth/login', { method: 'POST', headers, body, duplex: 'half' } as RequestInit)
    assert.equal(request.headers.get('content-length'), null)
    const response = await handleAuth(request, 'login')
    assert.equal(response.status, 413)
    assert.ok(sent < 64 * 1024, `stopped reading early (read ${sent} bytes)`)
  })

  it('only takes JSON, which a form on another site can’t send', async () => {
    const headers = new Headers({ 'cf-connecting-ip': newAddress(), 'content-type': 'text/plain' })
    const body = JSON.stringify({ email: 'target@example.test', authKey: Buffer.alloc(32).toString('base64') })
    const response = await handleAuth(new Request('http://localhost/api/auth/login', { method: 'POST', headers, body }), 'login')
    assert.equal(response.status, 415)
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
    // Nothing can sign the demo account out from elsewhere, so it needs no stream.
    const events = await openEvents(ip, login.cookie!)
    assert.equal(events.response.status, 204)
    assert.equal(events.response.body, null)
  })

  it('closes an account only with the password, and signs out cleanly', async () => {
    const ip = newAddress()
    const { reply, keys } = await newAccount(ip, 'leaving@example.test', 'goodbye password')
    const phone = await call(ip, 'POST', 'login', { email: 'leaving@example.test', authKey: keys.authKey })
    const wrong = await call(ip, 'DELETE', 'me', { authKey: Buffer.alloc(32, 2).toString('base64') }, reply.cookie!)
    assert.equal(wrong.status, 400)
    assert.ok(wrong.body.error.fields.password)
    const elsewhere = await listening(ip, phone.cookie!)
    const here = await listening(ip, reply.cookie!)
    try {
      const closed = await call(ip, 'DELETE', 'me', { authKey: keys.authKey }, reply.cookie!)
      assert.equal(closed.status, 204)
      assert.match(closed.cookie!, /Max-Age=0/)
      assert.deepEqual(await elsewhere.next(), ended('account_closed'), 'the other device clears itself at once')
      assert.ok(await here.quiet(100), 'the closing device handles itself, so it isn’t told it was closed elsewhere')
    } finally {
      await elsewhere.cancel()
      await here.cancel()
    }
    assert.equal((await call(ip, 'GET', 'me', undefined, phone.cookie!)).body.error.reason, 'account_closed')
    assert.equal((await call(ip, 'POST', 'login', { email: 'leaving@example.test', authKey: keys.authKey })).status, 401)

    const again = await newAccount(ip, 'leaving@example.test', 'back again')
    const otherTab = await listening(ip, again.reply.cookie!)
    try {
      const out = await call(ip, 'POST', 'logout', undefined, again.reply.cookie!)
      assert.equal(out.status, 204)
      assert.deepEqual(await otherTab.next(), ended('signed_out'), 'the tab holding the stream follows the sign-out')
    } finally {
      await otherTab.cancel()
    }
    assert.equal((await call(ip, 'GET', 'me', undefined, again.reply.cookie!)).status, 401)
  })

  it('signs the other devices out at once, and says why on their next request', async () => {
    const ip = newAddress()
    const { reply: laptop, keys } = await newAccount(ip, 'two@example.test', 'two devices')
    const phone = await call(ip, 'POST', 'login', { email: 'two@example.test', authKey: keys.authKey })

    const { response, stream } = await openEvents(ip, phone.cookie!)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8')
    assert.match(response.headers.get('cache-control')!, /no-store/)
    assert.match(response.headers.get('cache-control')!, /no-transform/)
    assert.equal(response.headers.get('x-accel-buffering'), 'no')
    const mine = await listening(ip, laptop.cookie!)
    try {
      assert.deepEqual(await stream!.next(), { event: 'ready', data: '{}' })
      assert.deepEqual((await call(ip, 'GET', 'session', undefined, phone.cookie!)).body, { ok: true })

      const revoked = await call(ip, 'POST', 'sessions/revoke-others', undefined, laptop.cookie!)
      assert.deepEqual(revoked.body, { ended: 1 })
      assert.deepEqual(await stream!.next(), ended('signed_out_elsewhere'))
      assert.ok(await stream!.closes(), 'then the server closes it')
      assert.ok(await mine.quiet(200), 'the device that asked stays signed in, and isn’t told anything')
    } finally {
      await stream!.cancel()
      await mine.cancel()
    }

    for (const path of ['me', 'session', 'events']) {
      const after = await call(ip, 'GET', path, undefined, phone.cookie!)
      assert.equal(after.status, 401, path)
      assert.equal(after.body.error.code, 'unauthorized')
      assert.equal(after.body.error.reason, 'signed_out_elsewhere', `${path} says why`)
      assert.match(after.body.error.message, /another device/)
    }
    assert.equal((await call(ip, 'GET', 'session', undefined, laptop.cookie!)).status, 200)
  })

  it('keeps a session in use, and says when one ended for want of activity', async () => {
    const ip = newAddress()
    const account = await newAccount(ip, 'quiet@example.test', 'a quiet reader')
    const cookie = account.reply.cookie!
    assert.equal((await call(ip, 'POST', 'activity', undefined, cookie)).status, 204)

    const otherTab = await listening(ip, cookie)
    try {
      const out = await handleAuth(
        new Request('http://localhost/api/auth/logout?reason=inactive', {
          method: 'POST',
          headers: { 'cf-connecting-ip': ip, cookie: cookie.split(';')[0]! },
        }),
        'logout',
      )
      assert.equal(out.status, 204)
      assert.deepEqual(await otherTab.next(), ended('inactive'))
    } finally {
      await otherTab.cancel()
    }
    const after = await call(ip, 'GET', 'me', undefined, cookie)
    assert.equal(after.body.error.reason, 'inactive')
    assert.match(after.body.error.message, /without activity/)
    assert.equal((await call(ip, 'POST', 'activity', undefined, cookie)).status, 401)
  })

  it('lets go of a dead cookie without ending a session that just started', async () => {
    const ip = newAddress()
    const account = await newAccount(ip, 'cookie@example.test', 'a calm cookie')
    const cookie = account.reply.cookie!.split(';')[0]!
    const letGo = (cookieHeader: string) =>
      handleAuth(
        new Request('http://localhost/api/auth/logout?ended=1', { method: 'POST', headers: { 'cf-connecting-ip': ip, cookie: cookieHeader } }),
        'logout',
      )
    // The cookie belongs to a live session (say another tab just signed in): leave it be.
    const live = await letGo(cookie)
    assert.equal(live.status, 204)
    assert.equal(live.headers.get('set-cookie'), null)
    assert.equal((await call(ip, 'GET', 'me', undefined, cookie)).status, 200)
    // A cookie whose session is gone is cleared.
    const dead = await letGo('orora_session=' + 'x'.repeat(43))
    assert.equal(dead.status, 204)
    assert.match(dead.headers.get('set-cookie') ?? '', /Max-Age=0|Expires=/i)
  })

  it('answers the stream and the check with a plain 401 without a session it knows', async () => {
    const ip = newAddress()
    for (const cookie of [undefined, `orora_session=${Buffer.alloc(32, 9).toString('base64url')}`]) {
      for (const path of ['session', 'events']) {
        const reply = await call(ip, 'GET', path, undefined, cookie)
        assert.equal(reply.status, 401)
        assert.equal(reply.body.error.code, 'unauthorized')
        assert.equal(reply.body.error.reason, undefined, 'no reason for a session this server never ended')
      }
    }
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
    assert.match(reply.cookie!, /^__Host-orora_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Secure$/)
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

  it('keeps a new account’s setup on the server: the recovery code first, then the welcome', async () => {
    const ip = newAddress()
    const { reply, code, keys } = await newAccount(ip, 'setup@example.test', 'setting up slowly')
    assert.deepEqual(reply.body.user.setup, { recoverySaved: false, started: false })
    assert.deepEqual((await call(ip, 'GET', 'me', undefined, reply.cookie!)).body.user.setup, { recoverySaved: false, started: false })

    const early = await call(ip, 'POST', 'setup', { step: 'started' }, reply.cookie!)
    assert.equal(early.status, 409)
    assert.equal(early.body.error.code, 'recovery_unsaved', 'the welcome can’t end before the code is kept')

    // A code replaced elsewhere is refused, and isn't counted as a guess.
    const stale = await recoveryKeys(newRecoveryCode())
    for (let i = 0; i < 11; i++) {
      const refused = await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: stale.authKey }, reply.cookie!)
      assert.equal(refused.status, 409)
      assert.equal(refused.body.error.code, 'recovery_replaced')
    }
    assert.equal((await call(ip, 'POST', 'login', { email: 'setup@example.test', authKey: keys.authKey })).status, 200, 'no lockout')

    const saved = await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: (await recoveryKeys(code)).authKey }, reply.cookie!)
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.body.user.setup, { recoverySaved: true, started: false })
    const started = await call(ip, 'POST', 'setup', { step: 'started' }, reply.cookie!)
    assert.deepEqual(started.body.user.setup, { recoverySaved: true, started: true })
    assert.deepEqual((await call(ip, 'GET', 'me', undefined, reply.cookie!)).body.user.setup, { recoverySaved: true, started: true })
    assert.equal((await call(ip, 'POST', 'setup', { step: 'started' }, reply.cookie!)).status, 200, 'saying it twice is fine')

    assert.equal((await call(ip, 'POST', 'setup', { step: 'started' })).status, 401, 'needs a session')
    assert.equal((await call(ip, 'POST', 'setup', { step: 'finished' }, reply.cookie!)).status, 400)
    assert.equal((await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: 'nope' }, reply.cookie!)).status, 400)
  })

  it('asks again for a new recovery code, after a rotation or a reset, but never sends anyone back through the welcome', async () => {
    const ip = newAddress()
    const { reply, raw, code, keys } = await newAccount(ip, 'renew@example.test', 'renewing codes')
    await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: (await recoveryKeys(code)).authKey }, reply.cookie!)
    await call(ip, 'POST', 'setup', { step: 'started' }, reply.cookie!)

    const next = newRecoveryCode()
    const nextKeys = await recoveryKeys(next)
    const rotated = await call(
      ip,
      'POST',
      'recovery/rotate',
      { authKey: keys.authKey, recoveryAuthKey: nextKeys.authKey, recoveryKey: await wrapKey(raw, nextKeys.wrapKey, 'recovery') },
      reply.cookie!,
    )
    assert.equal(rotated.status, 200)
    assert.deepEqual(rotated.body.user.setup, { recoverySaved: false, started: true })
    const old = await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: (await recoveryKeys(code)).authKey }, reply.cookie!)
    assert.equal(old.body.error.code, 'recovery_replaced', 'the old code no longer counts')
    const confirmed = await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: nextKeys.authKey }, reply.cookie!)
    assert.deepEqual(confirmed.body.user.setup, { recoverySaved: true, started: true })

    const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
    const fresh = await passwordKeys('found it again', kdf)
    const after = await recoveryKeys(newRecoveryCode())
    const reset = await call(ip, 'POST', 'recovery/finish', {
      email: 'renew@example.test',
      recoveryAuthKey: nextKeys.authKey,
      kdf,
      authKey: fresh.authKey,
      passwordKey: await wrapKey(raw, fresh.wrapKey, 'password'),
      newRecoveryAuthKey: after.authKey,
      newRecoveryKey: await wrapKey(raw, after.wrapKey, 'recovery'),
    })
    assert.equal(reset.status, 200)
    assert.deepEqual(reset.body.user.setup, { recoverySaved: false, started: true })
    const login = await call(ip, 'POST', 'login', { email: 'renew@example.test', authKey: fresh.authKey })
    assert.deepEqual(login.body.user.setup, { recoverySaved: false, started: true }, 'sign-in tells the device, so it can renew the code')
  })

  it('treats the demo account as set up, whatever it’s asked', async () => {
    const ip = newAddress()
    const { kdf } = (await call(ip, 'POST', 'prelogin', { email: DEMO_CREDENTIALS.email })).body
    const keys = await passwordKeys(DEMO_CREDENTIALS.password, kdf)
    const login = await call(ip, 'POST', 'login', { email: DEMO_CREDENTIALS.email, authKey: keys.authKey })
    assert.deepEqual(login.body.user.setup, { recoverySaved: true, started: true })
    const asked = await call(ip, 'POST', 'setup', { step: 'recovery-saved', recoveryAuthKey: (await recoveryKeys(newRecoveryCode())).authKey }, login.cookie!)
    assert.equal(asked.status, 200)
    assert.deepEqual(asked.body.user.setup, { recoverySaved: true, started: true })
  })
})
